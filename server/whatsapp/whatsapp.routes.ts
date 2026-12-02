import { createClient } from '@supabase/supabase-js';
import express from 'express';
import { getWhatsAppManager, sendWhatsAppMessage } from '../services/whatsapp';
import {
  ADMIN_WHATSAPP_SESSION_ID,
  checkAdminWhatsappSendLimit,
  getAdminWhatsappContactJid,
  isAdminWhatsappSession,
  listAdminWhatsappContacts,
} from '../services/whatsapp/adminWhatsapp';

const router = express.Router();
const REMINDER_OPTIONS_MINUTES = new Set([10, 30, 60, 180, 300, 720]);
// Mensagem de apresentação (resposta automática com o link de agendamento)
const PRESENTATION_LINK_OPTIONS = new Set(['completa', 'af', 'chat']);
const AUTOMATION_SETTINGS_COLUMNS =
  'user_id,reminder_enabled,reminder_offset_minutes,reminder_template,greeting_enabled,greeting_template,presentation_enabled,presentation_link';
// + saudação quando o próprio estabelecimento agenda (migration 20261016); banco sem ela cai no conjunto acima
const AUTOMATION_SETTINGS_COLUMNS_FULL = `${AUTOMATION_SETTINGS_COLUMNS},greeting_internal_enabled`;
// Lembrete de retorno (cliente sumido) — migration 20261022_lembrete_retorno_cliente.sql
const AUTOMATION_SETTINGS_COLUMNS_FULL2 =
  `${AUTOMATION_SETTINGS_COLUMNS_FULL},return_reminder_enabled,return_reminder_days,return_reminder_template`;
// Mensagem de aniversário — migration 20261125_mensagem_aniversario.sql
const AUTOMATION_SETTINGS_COLUMNS_FULL3 = `${AUTOMATION_SETTINGS_COLUMNS_FULL2},birthday_enabled,birthday_template`;
const REQUIRED_BIRTHDAY_TOKENS = ['cliente_nome'];
const DEFAULT_BIRTHDAY_TEMPLATE =
  'Parabéns, {{cliente_nome}}! 🎉\n' +
  'Hoje é o seu dia! Nós da {{barbearia_nome}} desejamos muita saúde e felicidade. 🥳\n\n' +
  'Quando quiser dar um trato no visual, é só agendar aqui: {{link_agendamento}}';
const RETURN_REMINDER_DAYS_OPTIONS = new Set([15, 20, 30]);
const REQUIRED_RETURN_REMINDER_TOKENS = ['cliente_nome'];
const DEFAULT_RETURN_REMINDER_TEMPLATE =
  'Opa, {{cliente_nome}}! 👋\n' +
  'Já faz {{dias_sem_vir}} dias desde seu último corte na {{barbearia_nome}}. Bora dar um trato no visual? 💈\n\n' +
  'É só agendar aqui: {{link_agendamento}}';
// Banco ainda sem a migration da apresentação: lê/grava só as colunas antigas
const AUTOMATION_SETTINGS_COLUMNS_LEGACY =
  'user_id,reminder_enabled,reminder_offset_minutes,reminder_template,greeting_enabled,greeting_template';
const isMissingColumnError = (error: any) => {
  const code = String(error?.code || '').trim();
  const msg = String(error?.message || '').toLowerCase();
  return code === '42703' || (msg.includes('column') && msg.includes('does not exist')) || msg.includes('schema cache');
};
const REQUIRED_REMINDER_TOKENS = [
  'cliente_nome',
  'barbearia_nome',
  'tempo_lembrete',
  'data',
  'horario',
  'profissional_nome',
];
const REQUIRED_GREETING_TOKENS = [
  'cliente_nome',
  'barbearia_nome',
  'data',
  'horario',
  'profissional_nome',
];
const DEFAULT_REMINDER_TEMPLATE =
  'Olá, {{cliente_nome}}! 👋✨\n' +
  'Passando para lembrar seu horário na {{barbearia_nome}}.\n' +
  '⏰ Falta {{tempo_lembrete}} para seu atendimento de hoje às {{horario}}.\n' +
  '📅 Data: {{data}}\n' +
  '💈 Profissional: {{profissional_nome}}\n\n' +
  'Te aguardamos! 🤝';
const DEFAULT_GREETING_TEMPLATE =
  'Opa, {{cliente_nome}}! 👋\n' +
  'Obrigado por agendar na {{barbearia_nome}}. Ficamos muito felizes! 🙏\n\n' +
  '📅 Data: {{data}}\n' +
  '⏰ Horário: {{horario}}\n' +
  '💈 Profissional: {{profissional_nome}}\n\n' +
  'Qualquer dúvida, estamos por aqui no WhatsApp 💬';

const SUPABASE_URL = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const SUPPORT_ADMIN_EMAILS = String(process.env.SUPPORT_ADMIN_EMAILS || 'suporteagendeifacil@gmail.com')
  .split(',')
  .map((email) => String(email || '').trim().toLowerCase())
  .filter(Boolean);

let supabaseAdminCache: any = null;
const getSupabaseAdmin = () => {
  if (supabaseAdminCache) return supabaseAdminCache;
  const supabaseUrl = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || SUPABASE_URL || '').trim();
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !serviceRoleKey) return null;
  supabaseAdminCache = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return supabaseAdminCache;
};

const resolveRequestAuthUser = async (req: express.Request) => {
  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) throw new Error('Supabase admin não configurado.');
  const authHeader = String(req.headers.authorization || '').trim();
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) throw new Error('Token ausente.');

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user?.id) throw new Error('Token inválido.');

  return {
    id: String(data.user.id),
    email: String(data.user.email || '').toLowerCase().trim(),
  };
};

const resolveTargetUserId = async (req: express.Request): Promise<string> => {
  const requestedUserId = String(req.body?.user_id || req.query?.user_id || req.params?.userId || '').trim();
  const isUuid = (value: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || '').trim());

  // WhatsApp do Agendei (número da empresa): só a conta de suporte logada chega nele, por
  // qualquer rota. Fica antes do "fallback legado" de propósito.
  if (isAdminWhatsappSession(requestedUserId)) {
    await ensureSupportAdmin(req);
    return requestedUserId;
  }

  try {
    const authUser = await resolveRequestAuthUser(req);
    if (!requestedUserId) return authUser.id;

    if (requestedUserId === authUser.id) return requestedUserId;
    if (SUPPORT_ADMIN_EMAILS.includes(authUser.email)) return requestedUserId;
    throw new Error('Você não pode acessar sessão WhatsApp de outro usuário.');
  } catch (error: any) {
    const message = String(error?.message || error || '').trim();
    const canUseLegacyFallback =
      requestedUserId &&
      isUuid(requestedUserId) &&
      (message === 'Token ausente.' || message === 'Token inválido.');

    // Compatibilidade: alguns ambientes ainda autenticam por fluxo legado e não geram
    // um JWT válido do Supabase para estas rotas. Nesse caso, aceitamos user_id explícito.
    if (canUseLegacyFallback) {
      console.warn('[whatsapp/auth] fallback legado por user_id aplicado', {
        requestedUserId,
        reason: message,
      });
      return requestedUserId;
    }

    throw error;
  }
};

const ensureSupportAdmin = async (req: express.Request) => {
  const authUser = await resolveRequestAuthUser(req);
  if (!SUPPORT_ADMIN_EMAILS.includes(authUser.email)) {
    throw new Error('Acesso admin não autorizado.');
  }
  return authUser;
};

const normalizeAutomationSettings = (row: any, userId: string) => ({
  user_id: userId,
  reminder_enabled: row?.reminder_enabled !== false,
  reminder_offset_minutes: REMINDER_OPTIONS_MINUTES.has(Number(row?.reminder_offset_minutes))
    ? Number(row?.reminder_offset_minutes)
    : 60,
  reminder_template: String(row?.reminder_template || '').trim() || DEFAULT_REMINDER_TEMPLATE,
  greeting_enabled: row?.greeting_enabled !== false,
  greeting_template: String(row?.greeting_template || '').trim() || DEFAULT_GREETING_TEMPLATE,
  greeting_internal_enabled: row?.greeting_internal_enabled === true,
  return_reminder_enabled: row?.return_reminder_enabled === true,
  return_reminder_days: RETURN_REMINDER_DAYS_OPTIONS.has(Number(row?.return_reminder_days))
    ? Number(row?.return_reminder_days)
    : 20,
  return_reminder_template: String(row?.return_reminder_template || '').trim() || DEFAULT_RETURN_REMINDER_TEMPLATE,
  birthday_enabled: row?.birthday_enabled === true,
  birthday_template: String(row?.birthday_template || '').trim() || DEFAULT_BIRTHDAY_TEMPLATE,
  presentation_enabled: row?.presentation_enabled !== false,
  presentation_link: PRESENTATION_LINK_OPTIONS.has(String(row?.presentation_link || '').trim().toLowerCase())
    ? String(row.presentation_link).trim().toLowerCase()
    : 'chat',
});

const isMissingAutomationSettingsTable = (error: any) => {
  const code = String(error?.code || '').trim().toUpperCase();
  const msg = String(error?.message || '').toLowerCase();
  return code === '42P01' || (msg.includes('whatsapp_automation_settings') && msg.includes('does not exist'));
};

const isTransientSupabaseError = (error: any) => {
  const msg = String(error?.message || error || '').toLowerCase();
  if (!msg) return false;
  return (
    msg.includes('fetch failed') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('enotfound') ||
    msg.includes('socket')
  );
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const normalizeTemplateWithRequiredTokens = (
  template: string,
  tokens: string[],
  _contextLabel: 'lembrete' | 'saudação' | 'retorno'
) => {
  let text = String(template || '');
  for (const token of tokens) {
    // Canonicaliza qualquer variação (ex.: {token}, {{token}}, {{{token}}})
    // para o formato único {{token}}, evitando acúmulo progressivo de chaves.
    const anyBraceRegex = new RegExp(`\\{+\\s*${token}\\s*\\}+`, 'gi');
    text = text.replace(anyBraceRegex, `{{${token}}}`);
  }
  const missing = tokens.filter((token) => !text.includes(`{{${token}}}`));
  if (missing.length > 0) {
    const suffix = missing.map((token) => `{{${token}}}`).join(' ');
    text = `${text}\n${suffix}`.trim();
  }
  return text;
};

const ensureNoConnectedWhatsAppSession = async (userId: string) => {
  const manager = getWhatsAppManager();
  if (manager.isConnected(userId)) {
    throw new Error('Já existe um WhatsApp conectado. Desconecte o atual antes de conectar outro número.');
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) return;
  const { data, error } = await supabaseAdmin
    .from('whatsapp_sessions')
    .select('status,phone')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    console.warn('[whatsapp/session-check] falha ao verificar sessão conectada', {
      userId,
      code: error?.code,
      message: error?.message,
    });
    return;
  }
  if (String(data?.status || '').toLowerCase() !== 'connected') return;

  // ⚠️ REGISTRO FANTASMA — corrigido em 28/08/2026.
  //
  // Até aqui, o banco dizendo "connected" barrava a reconexão. Só que o banco é
  // um espelho: ele só é atualizado quando o status MUDA. Se a sessão morre de
  // forma anormal (o processo reinicia, trava, ou o disco enche como aconteceu
  // em 27/08), a memória some junto e o registro fica congelado em "connected"
  // para sempre.
  //
  // Resultado medido em produção: 21 barbearias marcadas como conectadas sem
  // dar sinal há horas. O barbeiro via "WhatsApp conectado" numa tela onde nada
  // funcionava e, ao tentar reconectar, levava "Já existe um WhatsApp conectado.
  // Desconecte antes" — sem ter o que desconectar. Ficava preso, e só destravava
  // quando alguém clicava em "Desconectar" (que corrige o registro).
  //
  // A memória deste processo é a fonte de verdade das sessões que ele mantém, e
  // acima já foi confirmado que ela NÃO tem esta sessão. Então o registro está
  // errado: corrige e deixa seguir.
  //
  // A exceção é escala com vários workers: aí a sessão pode estar viva em OUTRO
  // processo, e "não tenho na memória" não prova nada. Nesse caso a trava fica.
  if (!manager.ownsSession(userId)) {
    throw new Error(
      `Já existe um WhatsApp conectado${data?.phone ? ` (${data.phone})` : ''}. Desconecte antes de conectar outro número.`
    );
  }

  console.warn('[whatsapp/session-check] registro fantasma corrigido', { userId });
  await supabaseAdmin
    .from('whatsapp_sessions')
    .update({ status: 'disconnected', last_seen: new Date().toISOString() })
    .eq('user_id', userId);
};

router.post('/connect', async (req, res) => {
  try {
    const userId = await resolveTargetUserId(req);
    await ensureNoConnectedWhatsAppSession(userId);
    const manager = getWhatsAppManager();
    const result = await manager.connect(userId);
    return res.status(200).json({
      ok: true,
      user_id: userId,
      status: manager.isConnected(userId) ? 'connected' : 'needs_qr',
      qr: result.qr,
      session_path: result.sessionPath,
    });
  } catch (error: any) {
    console.warn('[whatsapp/pairing-code] falha ao gerar código', {
      message: error?.message,
      code: error?.code,
      stack: error?.stack,
    });
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.post('/pairing-code', async (req, res) => {
  try {
    const userId = await resolveTargetUserId(req);
    const phone = String(req.body?.phone || '').trim();
    if (!phone) {
      return res.status(400).json({ ok: false, error: 'Informe o número do WhatsApp com DDD.' });
    }
    await ensureNoConnectedWhatsAppSession(userId);
    const manager = getWhatsAppManager();
    const result = await manager.requestPairingCode(userId, phone);
    return res.status(200).json({
      ok: true,
      user_id: userId,
      status: manager.isConnected(userId) ? 'connected' : 'connecting',
      phone: result.phone,
      pairing_code: result.code,
      session_path: result.sessionPath,
    });
  } catch (error: any) {
    console.warn('[whatsapp/status] falha ao consultar status', {
      message: error?.message,
      code: error?.code,
      stack: error?.stack,
    });
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.get('/status', async (req, res) => {
  try {
    const userId = await resolveTargetUserId(req);
    const manager = getWhatsAppManager();
    const connected = manager.isConnected(userId);
    const qr = manager.getQr(userId);

    let dbSession: any = null;
    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      const { data } = await supabaseAdmin
        .from('whatsapp_sessions')
        .select('status,phone,connected_at,last_seen,session_path')
        .eq('user_id', userId)
        .maybeSingle();
      dbSession = data;
    }

    const persistedStatus = String(dbSession?.status || '').toLowerCase();
    const everConnected =
      Boolean(dbSession?.connected_at) ||
      Boolean(dbSession?.phone) ||
      ['connected', 'disconnected', 'reconnecting', 'error'].includes(persistedStatus);

    return res.status(200).json({
      ok: true,
      user_id: userId,
      connected,
      qr,
      status: connected ? 'connected' : String(dbSession?.status || (qr ? 'needs_qr' : 'disconnected')),
      phone: dbSession?.phone || null,
      connected_at: dbSession?.connected_at || null,
      last_seen: dbSession?.last_seen || null,
      has_session_record: Boolean(dbSession),
      ever_connected: everConnected,
      session_path: manager.getSessionPath(userId),
    });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.get('/qr', async (req, res) => {
  try {
    const userId = await resolveTargetUserId(req);
    const qr = getWhatsAppManager().getQr(userId);
    return res.status(200).json({ ok: true, user_id: userId, qr });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.post('/disconnect', async (req, res) => {
  try {
    const userId = await resolveTargetUserId(req);
    const clearSession = Boolean(req.body?.clear_session);
    await getWhatsAppManager().disconnect(userId, clearSession);
    return res.status(200).json({ ok: true, user_id: userId });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.post('/send', async (req, res) => {
  try {
    const userId = await resolveTargetUserId(req);
    const phone = String(req.body?.phone || '').trim();
    const message = String(req.body?.message || '').trim();
    if (!phone || !message) {
      return res.status(400).json({ ok: false, error: 'phone e message são obrigatórios.' });
    }
    console.info('[whatsapp/send] request', {
      userId,
      phone,
      messageLength: message.length,
    });
    const result = await sendWhatsAppMessage(userId, phone, message);
    if (!result.ok) {
      console.warn('[whatsapp/send] failed', {
        userId,
        phone,
        error: result.error || 'unknown_error',
      });
    } else {
      console.info('[whatsapp/send] success', {
        userId,
        phone,
        messageId: result.messageId || null,
        deliveryMode: result.deliveryMode || 'direct',
      });
    }
    return res.status(result.ok ? 200 : 400).json({ ok: result.ok, result });
  } catch (error: any) {
    console.error('[whatsapp/send] exception', {
      error: String(error?.message || error),
    });
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.get('/automation-settings', async (req, res) => {
  try {
    const userId = await resolveTargetUserId(req);
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) throw new Error('Supabase admin não configurado.');

    let data: any = null;
    let error: any = null;
    let columns = AUTOMATION_SETTINGS_COLUMNS_FULL3;
    for (let attempt = 1; attempt <= 5; attempt++) {
      const response = await supabaseAdmin
        .from('whatsapp_automation_settings')
        .select(columns)
        .eq('user_id', userId)
        .maybeSingle();
      data = response.data;
      error = response.error;
      if (!error) break;
      if (isMissingColumnError(error) && columns === AUTOMATION_SETTINGS_COLUMNS_FULL3) {
        columns = AUTOMATION_SETTINGS_COLUMNS_FULL2; // SQL da mensagem de aniversário ainda não aplicado
        continue;
      }
      if (isMissingColumnError(error) && columns === AUTOMATION_SETTINGS_COLUMNS_FULL2) {
        columns = AUTOMATION_SETTINGS_COLUMNS_FULL; // migration do lembrete de retorno ainda não aplicada
        continue;
      }
      if (isMissingColumnError(error) && columns === AUTOMATION_SETTINGS_COLUMNS_FULL) {
        columns = AUTOMATION_SETTINGS_COLUMNS; // migration da saudação interna ainda não aplicada
        continue;
      }
      if (isMissingColumnError(error) && columns !== AUTOMATION_SETTINGS_COLUMNS_LEGACY) {
        columns = AUTOMATION_SETTINGS_COLUMNS_LEGACY; // migration da apresentação ainda não aplicada
        continue;
      }
      if (!isTransientSupabaseError(error) || attempt === 3) break;
      await sleep(attempt * 250);
    }
    if (error) {
      if (isMissingAutomationSettingsTable(error) || isTransientSupabaseError(error)) {
        return res.status(200).json({
          ok: true,
          settings: normalizeAutomationSettings(null, userId),
        });
      }
      throw error;
    }

    return res.status(200).json({
      ok: true,
      settings: normalizeAutomationSettings(data, userId),
    });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.post('/automation-settings', async (req, res) => {
  try {
    const userId = await resolveTargetUserId(req);
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) throw new Error('Supabase admin não configurado.');

    const reminderEnabled = req.body?.reminder_enabled !== false;
    const reminderOffsetMinutes = Number(req.body?.reminder_offset_minutes ?? 60);
    const reminderTemplate = String(req.body?.reminder_template || '').trim();
    const greetingEnabled = req.body?.greeting_enabled !== false;
    const greetingTemplate = String(req.body?.greeting_template || '').trim();
    const presentationEnabled = req.body?.presentation_enabled !== false;
    const presentationLink = String(req.body?.presentation_link || 'chat').trim().toLowerCase();
    if (!PRESENTATION_LINK_OPTIONS.has(presentationLink)) {
      throw new Error('Link da mensagem de apresentação inválido. Use completa, af ou chat.');
    }

    if (!REMINDER_OPTIONS_MINUTES.has(reminderOffsetMinutes)) {
      throw new Error('Tempo de lembrete inválido. Use 10, 30, 60, 180, 300 ou 720 minutos.');
    }

    const normalizedReminderTemplate = normalizeTemplateWithRequiredTokens(
      reminderTemplate || DEFAULT_REMINDER_TEMPLATE,
      REQUIRED_REMINDER_TOKENS,
      'lembrete'
    );
    const normalizedGreetingTemplate = normalizeTemplateWithRequiredTokens(
      greetingTemplate || DEFAULT_GREETING_TEMPLATE,
      REQUIRED_GREETING_TOKENS,
      'saudação'
    );
    // Lembrete de retorno: só entra no payload se a tela mandou (clientes antigos não zeram nada).
    const hasReturnReminder = typeof req.body?.return_reminder_enabled === 'boolean';
    const returnReminderDays = Number(req.body?.return_reminder_days ?? 20);
    if (hasReturnReminder && !RETURN_REMINDER_DAYS_OPTIONS.has(returnReminderDays)) {
      throw new Error('Dias do lembrete de retorno inválidos. Use 15, 20 ou 30.');
    }
    const normalizedReturnReminderTemplate = hasReturnReminder
      ? normalizeTemplateWithRequiredTokens(
          String(req.body?.return_reminder_template || '').trim() || DEFAULT_RETURN_REMINDER_TEMPLATE,
          REQUIRED_RETURN_REMINDER_TOKENS,
          'retorno'
        )
      : '';
    // Mensagem de aniversário: só entra no payload se a tela mandou (telas antigas não zeram nada).
    const hasBirthday = typeof req.body?.birthday_enabled === 'boolean';
    const normalizedBirthdayTemplate = hasBirthday
      ? normalizeTemplateWithRequiredTokens(
          String(req.body?.birthday_template || '').trim() || DEFAULT_BIRTHDAY_TEMPLATE,
          REQUIRED_BIRTHDAY_TOKENS,
          'aniversário'
        )
      : '';

    const payload = {
      user_id: userId,
      reminder_enabled: Boolean(reminderEnabled),
      reminder_offset_minutes: reminderOffsetMinutes,
      reminder_template: normalizedReminderTemplate,
      greeting_enabled: Boolean(greetingEnabled),
      greeting_template: normalizedGreetingTemplate,
      presentation_enabled: Boolean(presentationEnabled),
      presentation_link: presentationLink,
      ...(typeof req.body?.greeting_internal_enabled === 'boolean'
        ? { greeting_internal_enabled: req.body.greeting_internal_enabled }
        : {}),
      ...(hasReturnReminder
        ? {
            return_reminder_enabled: req.body.return_reminder_enabled === true,
            return_reminder_days: returnReminderDays,
            return_reminder_template: normalizedReturnReminderTemplate,
          }
        : {}),
      ...(hasBirthday
        ? {
            birthday_enabled: req.body.birthday_enabled === true,
            birthday_template: normalizedBirthdayTemplate,
          }
        : {}),
      updated_at: new Date().toISOString(),
    };

    let data: any = null;
    let error: any = null;
    let columns = AUTOMATION_SETTINGS_COLUMNS_FULL3;
    let payloadToSave: Record<string, any> = payload;
    for (let attempt = 1; attempt <= 5; attempt++) {
      const response = await supabaseAdmin
        .from('whatsapp_automation_settings')
        .upsert(payloadToSave, { onConflict: 'user_id' })
        .select(columns)
        .maybeSingle();
      data = response.data;
      error = response.error;
      if (!error) break;
      if (isMissingColumnError(error) && columns === AUTOMATION_SETTINGS_COLUMNS_FULL3) {
        // SQL da mensagem de aniversário ainda não aplicado: salva sem esses campos
        columns = AUTOMATION_SETTINGS_COLUMNS_FULL2;
        const { birthday_enabled: _be, birthday_template: _bt, ...withoutBirthday } = payloadToSave as Record<string, any>;
        payloadToSave = withoutBirthday;
        continue;
      }
      if (isMissingColumnError(error) && columns === AUTOMATION_SETTINGS_COLUMNS_FULL2) {
        // migration do lembrete de retorno ainda não aplicada: salva sem esses campos
        columns = AUTOMATION_SETTINGS_COLUMNS_FULL;
        const {
          return_reminder_enabled: _rre,
          return_reminder_days: _rrd,
          return_reminder_template: _rrt,
          ...withoutReturn
        } = payloadToSave as Record<string, any>;
        payloadToSave = withoutReturn;
        continue;
      }
      if (isMissingColumnError(error) && columns === AUTOMATION_SETTINGS_COLUMNS_FULL) {
        // migration da saudação interna ainda não aplicada: salva sem o campo novo
        columns = AUTOMATION_SETTINGS_COLUMNS;
        const { greeting_internal_enabled: _gi, ...withoutInternal } = payloadToSave as Record<string, any>;
        payloadToSave = withoutInternal;
        continue;
      }
      if (isMissingColumnError(error) && columns !== AUTOMATION_SETTINGS_COLUMNS_LEGACY) {
        // migration da apresentação ainda não aplicada: salva só o que existe
        columns = AUTOMATION_SETTINGS_COLUMNS_LEGACY;
        const {
          presentation_enabled: _pe,
          presentation_link: _pl,
          greeting_internal_enabled: _gi2,
          return_reminder_enabled: _rre2,
          return_reminder_days: _rrd2,
          return_reminder_template: _rrt2,
          birthday_enabled: _be2,
          birthday_template: _bt2,
          ...legacyPayload
        } = payload as Record<string, any>;
        payloadToSave = legacyPayload;
        continue;
      }
      if (!isTransientSupabaseError(error) || attempt === 3) break;
      await sleep(attempt * 250);
    }
    if (error) {
      console.error('[whatsapp/automation-settings/POST] supabase upsert error', {
        code: error?.code,
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
        userId,
      });
      if (isMissingAutomationSettingsTable(error)) {
        throw new Error(
          'Tabela whatsapp_automation_settings não encontrada. Aplique a migration de automação do WhatsApp no Supabase.'
        );
      }
      if (isTransientSupabaseError(error)) {
        throw new Error(`Falha de rede ao salvar automação: ${String(error?.message || error)}`);
      }
      throw new Error(String(error?.message || error?.code || JSON.stringify(error)));
    }

    return res.status(200).json({
      ok: true,
      settings: normalizeAutomationSettings(data, userId),
    });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.get('/message-logs', async (req, res) => {
  try {
    const userId = await resolveTargetUserId(req);
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) throw new Error('Supabase admin não configurado.');

    const rawLimit = Number(req.query?.limit ?? 50);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 50;

    const { data, error } = await supabaseAdmin
      .from('whatsapp_message_logs')
      .select('id,appointment_id,message_type,status,recipient_phone,error,sent_at,created_at,provider')
      .eq('sender_user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;

    return res.status(200).json({
      ok: true,
      logs: data || [],
    });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.get('/admin/connected-sessions', async (req, res) => {
  try {
    await ensureSupportAdmin(req);
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) throw new Error('Supabase admin não configurado.');

    const { data, error } = await supabaseAdmin
      .from('whatsapp_sessions')
      .select('user_id,status,phone,connected_at,last_seen')
      .eq('status', 'connected');
    if (error) throw error;

    return res.status(200).json({
      ok: true,
      sessions: (data || []).map((row: any) => ({
        user_id: String(row?.user_id || '').trim(),
        status: String(row?.status || '').trim(),
        phone: row?.phone || null,
        connected_at: row?.connected_at || null,
        last_seen: row?.last_seen || null,
      })),
    });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

// ════════════════════════════════════════════════════════════════════════════════════
// WHATSAPP DO AGENDEI (painel admin) — número da própria empresa.
// Tudo aqui exige a conta de suporte logada (token válido). A sessão usa uma chave própria
// (ver services/whatsapp/adminWhatsapp.ts) e o robô nunca manda nada sozinho por ela.
// ════════════════════════════════════════════════════════════════════════════════════
const ADMIN_AUDIO_TABLE = 'admin_whatsapp_audios';
const ADMIN_AUDIO_MAX_BYTES = 2 * 1024 * 1024;
const ADMIN_AUDIO_MAX_COUNT = 40;
const ADMIN_AUDIO_SQL_HINT =
  'Falta criar a tabela dos áudios no banco. Rode o SQL supabase/migrations/20261202_admin_whatsapp_audios.sql no Supabase.';
const isUuidValue = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || '').trim());
const isMissingTableError = (error: any) => {
  const code = String(error?.code || '').trim();
  const msg = String(error?.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find the table');
};
const adminAudioErrorText = (error: any) => (isMissingTableError(error) ? ADMIN_AUDIO_SQL_HINT : String(error?.message || error));

router.get('/admin/agendei/status', async (req, res) => {
  try {
    await ensureSupportAdmin(req);
    const manager = getWhatsAppManager();
    const account = manager.getConnectedAccount(ADMIN_WHATSAPP_SESSION_ID);
    return res.status(200).json({
      ok: true,
      connected: Boolean(account),
      phone: account?.phone || null,
      name: account?.name || null,
      qr: account ? null : manager.getQr(ADMIN_WHATSAPP_SESSION_ID),
    });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.post('/admin/agendei/connect', async (req, res) => {
  try {
    await ensureSupportAdmin(req);
    const manager = getWhatsAppManager();
    const result = await manager.connect(ADMIN_WHATSAPP_SESSION_ID);
    return res.status(200).json({
      ok: true,
      connected: manager.isConnected(ADMIN_WHATSAPP_SESSION_ID),
      qr: result.qr,
    });
  } catch (error: any) {
    console.warn('[whatsapp/admin] falha ao conectar', String(error?.message || error));
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.post('/admin/agendei/disconnect', async (req, res) => {
  try {
    const admin = await ensureSupportAdmin(req);
    // Apaga a sessão guardada: para conectar de novo (este ou outro número) é preciso ler o QR Code.
    await getWhatsAppManager().disconnect(ADMIN_WHATSAPP_SESSION_ID, true);
    console.info('[whatsapp/admin] número desconectado pelo painel', { by: admin.email });
    return res.status(200).json({ ok: true });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.get('/admin/agendei/contacts', async (req, res) => {
  try {
    await ensureSupportAdmin(req);
    return res.status(200).json({ ok: true, contacts: listAdminWhatsappContacts(80), now: Date.now() });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.get('/admin/agendei/audios', async (req, res) => {
  try {
    await ensureSupportAdmin(req);
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) throw new Error('Supabase admin não configurado.');
    const { data, error } = await supabaseAdmin
      .from(ADMIN_AUDIO_TABLE)
      .select('id,name,seconds,size_bytes,created_at')
      .order('created_at', { ascending: true });
    if (error) {
      return res.status(200).json({ ok: false, needs_sql: isMissingTableError(error), error: adminAudioErrorText(error), audios: [] });
    }
    return res.status(200).json({ ok: true, audios: data || [] });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

// O áudio chega como arquivo puro (não JSON): o servidor só aceita JSON pequeno por padrão.
router.post(
  '/admin/agendei/audios',
  express.raw({ type: ['application/octet-stream', 'audio/ogg'], limit: '3mb' }),
  async (req, res) => {
    try {
      const admin = await ensureSupportAdmin(req);
      const supabaseAdmin = getSupabaseAdmin();
      if (!supabaseAdmin) throw new Error('Supabase admin não configurado.');

      const name = String(req.query?.name || '').trim().slice(0, 60);
      if (!name) return res.status(400).json({ ok: false, error: 'Dê um nome para o áudio.' });

      const body: Buffer | null = Buffer.isBuffer(req.body) ? req.body : null;
      if (!body || body.length < 200) return res.status(400).json({ ok: false, error: 'O áudio chegou vazio.' });
      if (body.length > ADMIN_AUDIO_MAX_BYTES) {
        return res.status(400).json({ ok: false, error: 'Áudio grande demais (máximo 2 MB, cerca de 8 minutos).' });
      }
      // Áudio de voz do WhatsApp é OGG: todo arquivo OGG começa com "OggS".
      if (body.subarray(0, 4).toString('latin1') !== 'OggS') {
        return res.status(400).json({ ok: false, error: 'Formato de áudio inválido (esperado OGG/Opus).' });
      }

      const secondsRaw = Math.round(Number(req.query?.seconds || 0));
      const seconds = Number.isFinite(secondsRaw) && secondsRaw > 0 ? Math.min(secondsRaw, 3600) : null;
      let waveformBase64: string | null = null;
      const waveformRaw = String(req.headers['x-audio-waveform'] || '').trim();
      if (waveformRaw) {
        const wave = Buffer.from(waveformRaw, 'base64');
        if (wave.length === 64) waveformBase64 = wave.toString('base64');
      }

      const { count, error: countError } = await supabaseAdmin
        .from(ADMIN_AUDIO_TABLE)
        .select('id', { count: 'exact', head: true });
      if (countError) return res.status(400).json({ ok: false, needs_sql: isMissingTableError(countError), error: adminAudioErrorText(countError) });
      if (Number(count || 0) >= ADMIN_AUDIO_MAX_COUNT) {
        return res.status(400).json({ ok: false, error: `Limite de ${ADMIN_AUDIO_MAX_COUNT} áudios. Apague algum antes de salvar outro.` });
      }

      const { data, error } = await supabaseAdmin
        .from(ADMIN_AUDIO_TABLE)
        .insert({
          name,
          audio_base64: body.toString('base64'),
          seconds,
          waveform_base64: waveformBase64,
          size_bytes: body.length,
          created_by: admin.email,
        })
        .select('id,name,seconds,size_bytes,created_at')
        .single();
      if (error) return res.status(400).json({ ok: false, needs_sql: isMissingTableError(error), error: adminAudioErrorText(error) });
      return res.status(200).json({ ok: true, audio: data });
    } catch (error: any) {
      return res.status(400).json({ ok: false, error: String(error?.message || error) });
    }
  }
);

router.get('/admin/agendei/audios/:id/file', async (req, res) => {
  try {
    await ensureSupportAdmin(req);
    const id = String(req.params?.id || '').trim();
    if (!isUuidValue(id)) return res.status(400).json({ ok: false, error: 'Áudio inválido.' });
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) throw new Error('Supabase admin não configurado.');
    const { data, error } = await supabaseAdmin.from(ADMIN_AUDIO_TABLE).select('audio_base64').eq('id', id).maybeSingle();
    if (error) return res.status(400).json({ ok: false, error: adminAudioErrorText(error) });
    if (!data?.audio_base64) return res.status(404).json({ ok: false, error: 'Áudio não encontrado.' });
    const buffer = Buffer.from(String(data.audio_base64), 'base64');
    res.setHeader('Content-Type', 'audio/ogg');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).send(buffer);
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.delete('/admin/agendei/audios/:id', async (req, res) => {
  try {
    await ensureSupportAdmin(req);
    const id = String(req.params?.id || '').trim();
    if (!isUuidValue(id)) return res.status(400).json({ ok: false, error: 'Áudio inválido.' });
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) throw new Error('Supabase admin não configurado.');
    const { error } = await supabaseAdmin.from(ADMIN_AUDIO_TABLE).delete().eq('id', id);
    if (error) return res.status(400).json({ ok: false, error: adminAudioErrorText(error) });
    return res.status(200).json({ ok: true });
  } catch (error: any) {
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

router.post('/admin/agendei/send-audio', async (req, res) => {
  try {
    const admin = await ensureSupportAdmin(req);
    const audioId = String(req.body?.audio_id || '').trim();
    const contactKey = String(req.body?.contact_key || '').trim();
    const phone = String(req.body?.phone || '').replace(/\D/g, '');
    if (!isUuidValue(audioId)) return res.status(400).json({ ok: false, error: 'Escolha um áudio.' });

    const manager = getWhatsAppManager();
    if (!manager.isConnected(ADMIN_WHATSAPP_SESSION_ID)) {
      return res.status(400).json({ ok: false, error: 'WhatsApp do Agendei não está conectado. Conecte pelo QR Code.' });
    }

    const contactJid = contactKey ? getAdminWhatsappContactJid(contactKey) : null;
    if (contactKey && !contactJid) {
      return res.status(400).json({ ok: false, error: 'Essa conversa saiu da lista. Atualize a lista ou digite o número.' });
    }
    if (!contactJid && phone.length < 10) {
      return res.status(400).json({ ok: false, error: 'Escolha uma conversa ou informe o número com DDD.' });
    }

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) throw new Error('Supabase admin não configurado.');
    const { data: audio, error } = await supabaseAdmin
      .from(ADMIN_AUDIO_TABLE)
      .select('id,name,audio_base64,seconds,waveform_base64')
      .eq('id', audioId)
      .maybeSingle();
    if (error) return res.status(400).json({ ok: false, error: adminAudioErrorText(error) });
    if (!audio?.audio_base64) return res.status(404).json({ ok: false, error: 'Áudio não encontrado (foi apagado?).' });

    const limitReason = checkAdminWhatsappSendLimit(contactKey || phone, audioId);
    if (limitReason) return res.status(429).json({ ok: false, error: limitReason });

    const waveformBuffer = audio.waveform_base64 ? Buffer.from(String(audio.waveform_base64), 'base64') : null;
    const result = await manager.sendVoiceNote({
      userId: ADMIN_WHATSAPP_SESSION_ID,
      jid: contactJid,
      phone: contactJid ? null : phone,
      audio: Buffer.from(String(audio.audio_base64), 'base64'),
      seconds: Number(audio.seconds || 0) || null,
      waveform: waveformBuffer && waveformBuffer.length === 64 ? new Uint8Array(waveformBuffer) : null,
    });
    console.info('[whatsapp/admin] envio de áudio', {
      by: admin.email,
      audio: String(audio.name || ''),
      ok: result.ok,
      error: result.ok ? null : result.error || null,
    });
    return res.status(result.ok ? 200 : 400).json({ ok: result.ok, error: result.ok ? null : result.error || 'Falha ao enviar.', result });
  } catch (error: any) {
    console.error('[whatsapp/admin] exceção no envio de áudio', String(error?.message || error));
    return res.status(400).json({ ok: false, error: String(error?.message || error) });
  }
});

export default router;
