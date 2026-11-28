import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { ModuloOfertaFaixa, ModuloOfertaModal } from './ModuloOfertaModal';

type Props = {
  userId: string | null | undefined;
  isPlanPrataActive?: boolean;
  /** Plano novo: o adicional "Lembretes automáticos no WhatsApp" não está ativo nesta barbearia. */
  moduloWhatsappDesligado?: boolean;
};

type StatusResponse = {
  ok: boolean;
  connected: boolean;
  status: string;
  phone?: string | null;
  qr?: string | null;
  last_seen?: string | null;
  connected_at?: string | null;
};

type SendResponsePayload = {
  ok: boolean;
  result?: {
    ok: boolean;
    provider?: string;
    deliveryMode?: 'queued' | 'direct';
    ackConfirmed?: boolean;
    messageId?: string | null;
    error?: string | null;
  };
  error?: string;
};

type PresentationLink = 'completa' | 'af' | 'chat';

type AutomationSettings = {
  user_id: string;
  reminder_enabled: boolean;
  reminder_offset_minutes: number;
  reminder_template: string;
  greeting_enabled: boolean;
  greeting_template: string;
  /** Saudação também quando o próprio estabelecimento agenda (Reservar Cliente). Padrão: desligado. */
  greeting_internal_enabled?: boolean;
  /** Mensagem de apresentação: responde sozinho com o link quando o cliente manda mensagem */
  presentation_enabled: boolean;
  presentation_link: PresentationLink;
  /** Lembrete de retorno (cliente sumido): manda sozinho X dias depois do último atendimento. Padrão: desligado. */
  return_reminder_enabled?: boolean;
  return_reminder_days?: number;
  return_reminder_template?: string;
  /** Mensagem de aniversário: manda sozinho no dia do aniversário do cliente (uma por ano). Padrão: desligado. */
  birthday_enabled?: boolean;
  birthday_template?: string;
};

type AutomationSettingsResponse = {
  ok: boolean;
  settings?: AutomationSettings;
  error?: string;
};

type MessageLogRow = {
  id: string;
  appointment_id?: string | null;
  message_type?: string | null;
  status?: string | null;
  recipient_phone?: string | null;
  error?: string | null;
  sent_at?: string | null;
  created_at?: string | null;
  provider?: string | null;
};

type MessageLogsResponse = {
  ok: boolean;
  logs?: MessageLogRow[];
  error?: string;
};

type PairingCodeResponse = {
  ok: boolean;
  status?: string;
  phone?: string | null;
  pairing_code?: string | null;
  error?: string;
};

const REMINDER_OPTIONS = [
  { label: '10 minutos', value: 10 },
  { label: '30 minutos', value: 30 },
  { label: '1 hora', value: 60 },
  { label: '3 horas', value: 180 },
  { label: '5 horas', value: 300 },
  { label: '12 horas', value: 720 },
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
const RETURN_REMINDER_DAYS_OPTIONS = [
  { label: '15 dias', value: 15 },
  { label: '20 dias', value: 20 },
  { label: '30 dias', value: 30 },
];
const DEFAULT_RETURN_REMINDER_TEMPLATE =
  'Opa, {{cliente_nome}}! 👋\n' +
  'Já faz {{dias_sem_vir}} dias desde seu último corte na {{barbearia_nome}}. Bora dar um trato no visual? 💈\n\n' +
  'É só agendar aqui: {{link_agendamento}}';
const REQUIRED_RETURN_REMINDER_TOKENS = ['cliente_nome'];
const DEFAULT_BIRTHDAY_TEMPLATE =
  'Parabéns, {{cliente_nome}}! 🎉\n' +
  'Hoje é o seu dia! Nós da {{barbearia_nome}} desejamos muita saúde e felicidade. 🥳\n\n' +
  'Quando quiser dar um trato no visual, é só agendar aqui: {{link_agendamento}}';
const REQUIRED_BIRTHDAY_TOKENS = ['cliente_nome'];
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

async function buildAuthHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = String(data?.session?.access_token || '').trim();
  if (!token) return null;
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

// ── Prévia "como o cliente vai ver no WhatsApp" ────────────────────────────────
// Troca as variáveis conhecidas por valores de exemplo; variável desconhecida fica como
// está, para o barbeiro perceber que digitou errado.
const fillPreviewTemplate = (template: string, vars: Record<string, string>): string =>
  String(template || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match
  );

function WhatsAppPreview({
  establishmentName,
  text,
  note,
}: {
  establishmentName: string;
  text: string;
  note: string;
}) {
  return (
    <div className="mt-4">
      <p className="mb-2 text-xs font-semibold text-gray-300">
        👀 Como o cliente vai ver no WhatsApp (exemplo com um cliente chamado João)
      </p>
      <div className="rounded-xl border border-white/10 p-3" style={{ background: '#0b141a' }}>
        <div className="flex items-center gap-2 border-b border-white/10 pb-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
            {establishmentName.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{establishmentName}</p>
            <p className="text-[11px] text-gray-400">online</p>
          </div>
        </div>
        <div className="mt-3 flex justify-start">
          <div
            className="max-w-[85%] rounded-lg rounded-tl-none px-3 py-2 text-sm text-gray-100 shadow"
            style={{ background: '#202c33' }}
          >
            <p className="whitespace-pre-wrap break-words">{text || '(mensagem vazia)'}</p>
            <p className="mt-1 text-right text-[10px] text-gray-400">10:32</p>
          </div>
        </div>
      </div>
      <p className="mt-1 text-[11px] text-gray-500">{note}</p>
    </div>
  );
}

export function BaileysWhatsAppSettings({ userId, isPlanPrataActive = false, moduloWhatsappDesligado = false }: Props) {
  // Plano novo: tentou conectar sem ter o adicional? Abre a oferta (em vez de um aviso de erro).
  const [ofertaWhatsappAberta, setOfertaWhatsappAberta] = useState(false);
  const configuredApiBase = String((import.meta as any)?.env?.VITE_WHATSAPP_API_BASE_URL || '')
    .trim()
    .replace(/\/$/, '');
  const isLocalhostRuntime =
    typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
  const isAgendeiFacilHost =
    typeof window !== 'undefined' && /(^|\.)agendeifacil\.com$/i.test(window.location.hostname);
  // Em produção no domínio oficial, prioriza sempre same-origin (/api/whatsapp)
  // para evitar problemas de CORS em chamadas diretas ao Render.
  const whatsappApiBase = isAgendeiFacilHost ? '' : configuredApiBase;
  const buildWhatsAppApiUrl = (suffix: string) => {
    const normalized = String(suffix || '').replace(/^\/+/, '');
    return whatsappApiBase
      ? `${whatsappApiBase}/api/whatsapp/${normalized}`
      : `/api/whatsapp/${normalized}`;
  };

  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [manualPhone, setManualPhone] = useState('');
  const [manualMessage, setManualMessage] = useState('');
  const [pairingPhone, setPairingPhone] = useState('');
  const [pairingCode, setPairingCode] = useState('');
  const [generatingPairingCode, setGeneratingPairingCode] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settings, setSettings] = useState<AutomationSettings>({
    user_id: '',
    reminder_enabled: true,
    reminder_offset_minutes: 60,
    reminder_template: DEFAULT_REMINDER_TEMPLATE,
    greeting_enabled: true,
    greeting_template: DEFAULT_GREETING_TEMPLATE,
    greeting_internal_enabled: false,
    presentation_enabled: true,
    presentation_link: 'chat',
    return_reminder_enabled: false,
    return_reminder_days: 20,
    return_reminder_template: DEFAULT_RETURN_REMINDER_TEMPLATE,
    birthday_enabled: false,
    birthday_template: DEFAULT_BIRTHDAY_TEMPLATE,
  });
  // Código e páginas ativas do estabelecimento (para mostrar os links da apresentação)
  const [presentationEstablishment, setPresentationEstablishment] = useState<{
    code: string;
    name: string;
    chatEnabled: boolean;
    simpleEnabled: boolean;
  } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase
          .from('establishments')
          .select('code,name,booking_chat_enabled,booking_simple_page_enabled,created_at')
          .eq('owner_id', userId)
          .or('is_deleted.is.null,is_deleted.eq.false')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (cancelled || !data) return;
        setPresentationEstablishment({
          code: String((data as any).code || ''),
          name: String((data as any).name || '').trim(),
          chatEnabled: (data as any).booking_chat_enabled !== false,
          simpleEnabled: (data as any).booking_simple_page_enabled === true,
        });
      } catch {
        // sem código: mostra os links de forma genérica
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);
  const [showLogs, setShowLogs] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [messageLogs, setMessageLogs] = useState<MessageLogRow[]>([]);
  const [apiUnavailable, setApiUnavailable] = useState(false);
  const [apiUnavailableMessage, setApiUnavailableMessage] = useState('');

  const statusLabel = useMemo(() => {
    const current = String(status?.status || '').toLowerCase();
    if (!status) return 'Não conectado';
    // ⚠️ A TELA MENTIA — corrigido em 28/08/2026.
    // O texto abaixo vinha do REGISTRO no banco, que só é atualizado quando o
    // status muda. Se a sessão caiu de forma anormal, o registro fica congelado
    // em "connected" e o barbeiro via "✅ Conectado" numa tela onde nada
    // funcionava. Quem sabe a verdade é `status.connected`, que vem da conexão
    // viva no servidor. Sem essa confirmação, nunca dizer que está conectado.
    if (current === 'connected' && !status.connected) return '⚠️ Sem conexão ativa';
    if (current === 'connected') return '✅ Conectado';
    if (current === 'needs_qr') return '📷 Aguardando QR';
    if (current === 'reconnecting') return '🔄 Reconectando';
    if (current === 'connecting') return '🟡 Conectando';
    if (current === 'error') return '❌ Erro';
    return current || 'Desconectado';
  }, [status]);

  // Exemplo para as prévias "como o cliente vai ver" (nada disso é enviado; só ilustra).
  const previewEstablishmentName = presentationEstablishment?.name || 'Sua Barbearia';
  const previewVars: Record<string, string> = {
    cliente_nome: 'João',
    barbearia_nome: previewEstablishmentName,
    data: new Date().toLocaleDateString('pt-BR'),
    horario: '14:30',
    profissional_nome: 'Raul',
    tempo_lembrete:
      REMINDER_OPTIONS.find((opt) => opt.value === settings.reminder_offset_minutes)?.label || '1 hora',
    dias_sem_vir: String(settings.return_reminder_days || 20),
    link_agendamento: `https://agendeifacil.com/booking/${presentationEstablishment?.code || 'SEU-CÓDIGO'}`,
  };

  const findMissingTokens = (template: string, requiredTokens: string[]) =>
    requiredTokens.filter((token) => !String(template || '').includes(`{{${token}}}`));

  const parseApiResponse = async <T,>(response: Response): Promise<T> => {
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      const body = await response.text();
      const bodyPreview = String(body || '').slice(0, 80).trim();
      throw new Error(
        `API de WhatsApp indisponível neste ambiente (resposta não-JSON). ${bodyPreview ? `Resposta: ${bodyPreview}` : ''}`
      );
    }
    return (await response.json()) as T;
  };

  const markApiUnavailable = (error: any) => {
    const msg = String(error?.message || error || '').trim();
    setApiUnavailable(true);
    setApiUnavailableMessage(msg || 'API de WhatsApp indisponível neste ambiente.');
  };

  const isTransientNetworkError = (error: any) => {
    const msg = String(error?.message || error || '').toLowerCase().trim();
    if (!msg) return false;
    return (
      msg.includes('failed to fetch') ||
      msg.includes('fetch failed') ||
      msg.includes('network timeout') ||
      msg.includes('networkerror') ||
      msg.includes('load failed')
    );
  };

  const handleBackgroundLoadError = (error: any, context: 'status' | 'automation-settings') => {
    if (isTransientNetworkError(error)) {
      // Falhas transitórias de rede no polling não devem derrubar a UI nem exibir erro falso.
      console.warn(`[whatsapp/${context}] falha transitória de rede:`, String(error?.message || error));
      return;
    }
    markApiUnavailable(error);
    console.error(error);
  };

  const loadStatus = async () => {
    if (!userId) return;
    const headers = await buildAuthHeaders();
    if (!headers) return;
    try {
      const response = await fetch(`${buildWhatsAppApiUrl('status')}?user_id=${encodeURIComponent(userId)}`, {
        method: 'GET',
        headers,
      });
      const data = await parseApiResponse<StatusResponse>(response);
      if (!response.ok || !data?.ok) {
        throw new Error((data as any)?.error || 'Falha ao carregar status do WhatsApp.');
      }
      setApiUnavailable(false);
      setApiUnavailableMessage('');
      setStatus(data);
      setQrDataUrl(String(data?.qr || '').trim() || null);
    } catch (error: any) {
      handleBackgroundLoadError(error, 'status');
    }
  };

  const loadAutomationSettings = async () => {
    if (!userId) return;
    const headers = await buildAuthHeaders();
    if (!headers) return;
    try {
      const response = await fetch(`${buildWhatsAppApiUrl('automation-settings')}?user_id=${encodeURIComponent(userId)}`, {
        method: 'GET',
        headers,
      });
      const data = await parseApiResponse<AutomationSettingsResponse>(response);
      if (!response.ok || !data?.ok || !data?.settings) {
        throw new Error(String(data?.error || 'Falha ao carregar configurações do WhatsApp.'));
      }
      setApiUnavailable(false);
      setApiUnavailableMessage('');
      setSettings((prev) => ({ ...prev, ...data.settings }));
    } catch (error: any) {
      handleBackgroundLoadError(error, 'automation-settings');
    }
  };

  const loadMessageLogs = async () => {
    if (!userId) return;
    const headers = await buildAuthHeaders();
    if (!headers) return;
    setLoadingLogs(true);
    try {
      const response = await fetch(`${buildWhatsAppApiUrl('message-logs')}?user_id=${encodeURIComponent(userId)}&limit=80`, {
        method: 'GET',
        headers,
      });
      const data = await parseApiResponse<MessageLogsResponse>(response);
      if (!response.ok || !data?.ok) {
        throw new Error(String(data?.error || 'Falha ao carregar envios de WhatsApp.'));
      }
      setApiUnavailable(false);
      setApiUnavailableMessage('');
      setMessageLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch (error: any) {
      markApiUnavailable(error);
      toast.error(String(error?.message || 'Erro ao buscar envios de WhatsApp.'));
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    void loadStatus();
    void loadAutomationSettings();
    if (!userId) return;
    const timer = setInterval(() => {
      void loadStatus();
    }, 5000);
    return () => clearInterval(timer);
  }, [userId]);

  const ensureApiConfigured = () => {
    return true;
  };

  const showDiamanteRequiredMessage = () => {
    toast.error('WhatsApp conectado ao sistema é exclusivo do Plano Diamante. Suba para o Diamante para conectar por QR ou código.');
  };

  const showModuloRequiredMessage = () => setOfertaWhatsappAberta(true);

  const handleConnect = async () => {
    if (isPlanPrataActive) {
      showDiamanteRequiredMessage();
      return;
    }
    if (moduloWhatsappDesligado) {
      showModuloRequiredMessage();
      return;
    }
    if (!ensureApiConfigured()) return;
    if (!userId) {
      toast.error('Usuário não identificado para conectar WhatsApp.');
      return;
    }
    setLoading(true);
    try {
      const headers = await buildAuthHeaders();
      if (!headers) throw new Error('Sessão expirada. Faça login novamente.');
      const response = await fetch(buildWhatsAppApiUrl('connect'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ user_id: userId }),
      });
      const data = await parseApiResponse<any>(response);
      if (!response.ok || !data?.ok) {
        throw new Error(String(data?.error || 'Falha ao iniciar conexão WhatsApp.'));
      }
      setApiUnavailable(false);
      setApiUnavailableMessage('');
      setQrDataUrl(String(data?.qr || '').trim() || null);
      toast.success('Conexão iniciada. Escaneie o QR Code.');
      await loadStatus();
    } catch (error: any) {
      markApiUnavailable(error);
      toast.error(String(error?.message || 'Erro ao conectar WhatsApp.'));
    } finally {
      setLoading(false);
    }
  };

  const handleRequestPairingCode = async () => {
    if (isPlanPrataActive) {
      showDiamanteRequiredMessage();
      return;
    }
    if (moduloWhatsappDesligado) {
      showModuloRequiredMessage();
      return;
    }
    if (!ensureApiConfigured()) return;
    if (!userId) {
      toast.error('Usuário não identificado para conectar WhatsApp.');
      return;
    }
    const phone = String(pairingPhone || '').trim();
    if (!phone) {
      toast.error('Informe o número do WhatsApp com DDD.');
      return;
    }

    setGeneratingPairingCode(true);
    setPairingCode('');
    try {
      const headers = await buildAuthHeaders();
      if (!headers) throw new Error('Sessão expirada. Faça login novamente.');
      const response = await fetch(buildWhatsAppApiUrl('pairing-code'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ user_id: userId, phone }),
      });
      const data = await parseApiResponse<PairingCodeResponse>(response);
      if (!response.ok || !data?.ok || !data?.pairing_code) {
        throw new Error(String(data?.error || 'Falha ao gerar código do WhatsApp.'));
      }
      setApiUnavailable(false);
      setApiUnavailableMessage('');
      setPairingCode(String(data.pairing_code || '').trim());
      toast.success('Código gerado. Digite no WhatsApp em Aparelhos conectados.');
      await loadStatus();
    } catch (error: any) {
      markApiUnavailable(error);
      toast.error(String(error?.message || 'Erro ao gerar código do WhatsApp.'));
    } finally {
      setGeneratingPairingCode(false);
    }
  };

  const handleDisconnect = async () => {
    if (!ensureApiConfigured()) return;
    if (!userId) return;
    setLoading(true);
    try {
      const headers = await buildAuthHeaders();
      if (!headers) throw new Error('Sessão expirada. Faça login novamente.');
      const response = await fetch(buildWhatsAppApiUrl('disconnect'), {
        method: 'POST',
        headers,
        // Forca logout completo para exigir novo QR na proxima conexao.
        body: JSON.stringify({ user_id: userId, clear_session: true }),
      });
      const data = await parseApiResponse<any>(response);
      if (!response.ok || !data?.ok) {
        throw new Error(String(data?.error || 'Falha ao desconectar WhatsApp.'));
      }
      setApiUnavailable(false);
      setApiUnavailableMessage('');
      toast.success('WhatsApp desconectado.');
      setQrDataUrl(null);
      setPairingCode('');
      await loadStatus();
    } catch (error: any) {
      markApiUnavailable(error);
      toast.error(String(error?.message || 'Erro ao desconectar WhatsApp.'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * "Limpar conexão e começar do zero".
   *
   * Usa a MESMA rota do botão Desconectar (clear_session já apaga a sessão em
   * disco) — nada de rota nova. O que muda é o nome e o aviso: o barbeiro cujo
   * WhatsApp caiu não tem motivo para clicar em "Desconectar", e ficava preso
   * sem saber que era esse o caminho.
   *
   * Age SÓ neste estabelecimento. Não toca em ninguém mais.
   */
  const handleResetConnection = async () => {
    if (!ensureApiConfigured()) return;
    if (!userId) return;

    const confirmado = window.confirm(
      'Isso apaga a conexão atual do WhatsApp desta barbearia e começa do zero.\n\n' +
      'Você vai precisar ler o QR Code ou gerar um novo código para conectar de novo.\n\n' +
      'Nenhuma outra barbearia é afetada. Continuar?'
    );
    if (!confirmado) return;

    setLoading(true);
    try {
      const headers = await buildAuthHeaders();
      if (!headers) throw new Error('Sessão expirada. Faça login novamente.');
      const response = await fetch(buildWhatsAppApiUrl('disconnect'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ user_id: userId, clear_session: true }),
      });
      const data = await parseApiResponse<any>(response);
      if (!response.ok || !data?.ok) {
        throw new Error(String(data?.error || 'Falha ao limpar a conexão.'));
      }
      setApiUnavailable(false);
      setApiUnavailableMessage('');
      setQrDataUrl(null);
      setPairingCode('');
      toast.success('Conexão limpa. Agora clique em "Conectar por QR" ou gere um novo código.');
      await loadStatus();
    } catch (error: any) {
      markApiUnavailable(error);
      toast.error(String(error?.message || 'Erro ao limpar a conexão.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSendTest = async () => {
    if (!ensureApiConfigured()) return;
    if (!userId) return;
    const phone = String(manualPhone || '').trim();
    const message = String(manualMessage || '').trim();
    if (!phone || !message) {
      toast.error('Preencha telefone e mensagem para teste.');
      return;
    }

    setSendingTest(true);
    try {
      const headers = await buildAuthHeaders();
      if (!headers) throw new Error('Sessão expirada. Faça login novamente.');
      const response = await fetch(buildWhatsAppApiUrl('send'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: userId,
          phone,
          message,
        }),
      });
      const data = await parseApiResponse<SendResponsePayload>(response);
      if (!response.ok || !data?.ok) {
        throw new Error(String(data?.error || data?.result?.error || 'Falha ao enviar mensagem de teste.'));
      }
      setApiUnavailable(false);
      setApiUnavailableMessage('');
      const mode = String(data?.result?.deliveryMode || '').toLowerCase();
      if (mode === 'queued') {
        toast.success('Mensagem entrou na fila do WhatsApp. O worker vai enviar em seguida.');
      } else if (data?.result?.ackConfirmed === false) {
        toast.success('Mensagem aceita pelo WhatsApp. Confirmação pode demorar alguns segundos.');
      } else {
        toast.success('Mensagem enviada agora pelo WhatsApp.');
      }
    } catch (error: any) {
      markApiUnavailable(error);
      toast.error(String(error?.message || 'Erro ao enviar mensagem de teste.'));
    } finally {
      setSendingTest(false);
    }
  };

  const handleSaveAutomationSettings = async (
    overrides?: Partial<AutomationSettings>,
    options?: { silent?: boolean }
  ) => {
    if (!ensureApiConfigured()) return;
    if (!userId) return;
    setSavingSettings(true);
    try {
      const payloadSettings: AutomationSettings = {
        ...settings,
        ...(overrides || {}),
      };
      const missingReminderTokens = findMissingTokens(payloadSettings.reminder_template, REQUIRED_REMINDER_TOKENS);
      if (missingReminderTokens.length > 0) {
        throw new Error(
          `A mensagem de lembrete precisa manter: ${missingReminderTokens
            .map((token) => `{{${token}}}`)
            .join(', ')}`
        );
      }
      const missingGreetingTokens = findMissingTokens(payloadSettings.greeting_template, REQUIRED_GREETING_TOKENS);
      if (missingGreetingTokens.length > 0) {
        throw new Error(
          `A mensagem de saudação precisa manter: ${missingGreetingTokens
            .map((token) => `{{${token}}}`)
            .join(', ')}`
        );
      }
      const missingReturnTokens = findMissingTokens(
        String(payloadSettings.return_reminder_template || ''),
        REQUIRED_RETURN_REMINDER_TOKENS
      );
      if (missingReturnTokens.length > 0) {
        throw new Error(
          `A mensagem de retorno precisa manter: ${missingReturnTokens
            .map((token) => `{{${token}}}`)
            .join(', ')}`
        );
      }
      const missingBirthdayTokens = findMissingTokens(
        String(payloadSettings.birthday_template || ''),
        REQUIRED_BIRTHDAY_TOKENS
      );
      if (missingBirthdayTokens.length > 0) {
        throw new Error(
          `A mensagem de aniversário precisa manter: ${missingBirthdayTokens
            .map((token) => `{{${token}}}`)
            .join(', ')}`
        );
      }

      const headers = await buildAuthHeaders();
      if (!headers) throw new Error('Sessão expirada. Faça login novamente.');
      const response = await fetch(buildWhatsAppApiUrl('automation-settings'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: userId,
          reminder_enabled: payloadSettings.reminder_enabled,
          reminder_offset_minutes: payloadSettings.reminder_offset_minutes,
          reminder_template: payloadSettings.reminder_template,
          greeting_enabled: payloadSettings.greeting_enabled,
          greeting_template: payloadSettings.greeting_template,
          greeting_internal_enabled: payloadSettings.greeting_internal_enabled === true,
          presentation_enabled: payloadSettings.presentation_enabled,
          presentation_link: payloadSettings.presentation_link,
          return_reminder_enabled: payloadSettings.return_reminder_enabled === true,
          return_reminder_days: payloadSettings.return_reminder_days || 20,
          return_reminder_template: payloadSettings.return_reminder_template || DEFAULT_RETURN_REMINDER_TEMPLATE,
          birthday_enabled: payloadSettings.birthday_enabled === true,
          birthday_template: payloadSettings.birthday_template || DEFAULT_BIRTHDAY_TEMPLATE,
        }),
      });
      const data = await parseApiResponse<AutomationSettingsResponse>(response);
      if (!response.ok || !data?.ok || !data?.settings) {
        throw new Error(String(data?.error || 'Falha ao salvar configurações de automação.'));
      }
      setApiUnavailable(false);
      setApiUnavailableMessage('');
      // Servidor ainda sem a mensagem de aniversário (ou banco sem os campos): não finge que ligou.
      const aniversarioNaoGravou =
        payloadSettings.birthday_enabled === true && (data.settings as AutomationSettings).birthday_enabled !== true;
      setSettings((prev) => ({
        ...prev,
        ...data.settings,
        ...(aniversarioNaoGravou ? { birthday_enabled: false } : {}),
      }));
      if (aniversarioNaoGravou) {
        toast.error('A mensagem de aniversário ainda não foi liberada no sistema. O restante foi salvo.');
      } else if (!options?.silent) {
        toast.success('Configurações automáticas de WhatsApp salvas com sucesso.');
      }
    } catch (error: any) {
      markApiUnavailable(error);
      if (!options?.silent) {
        toast.error(String(error?.message || 'Erro ao salvar configurações do WhatsApp.'));
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleReminderOffsetChange = async (minutes: number) => {
    const normalizedMinutes = Number(minutes || 60);
    const nextSettings = {
      ...settings,
      reminder_offset_minutes: normalizedMinutes,
    };
    setSettings(nextSettings);
    if (!ensureApiConfigured() || !userId) return;
    setSavingSettings(true);
    try {
      const headers = await buildAuthHeaders();
      if (!headers) throw new Error('Sessão expirada. Faça login novamente.');
      const response = await fetch(buildWhatsAppApiUrl('automation-settings'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          user_id: userId,
          reminder_enabled: nextSettings.reminder_enabled,
          reminder_offset_minutes: normalizedMinutes,
          reminder_template: nextSettings.reminder_template,
          greeting_enabled: nextSettings.greeting_enabled,
          greeting_template: nextSettings.greeting_template,
          greeting_internal_enabled: nextSettings.greeting_internal_enabled === true,
          presentation_enabled: nextSettings.presentation_enabled,
          presentation_link: nextSettings.presentation_link,
          return_reminder_enabled: nextSettings.return_reminder_enabled === true,
          return_reminder_days: nextSettings.return_reminder_days || 20,
          return_reminder_template: nextSettings.return_reminder_template || DEFAULT_RETURN_REMINDER_TEMPLATE,
          birthday_enabled: nextSettings.birthday_enabled === true,
          birthday_template: nextSettings.birthday_template || DEFAULT_BIRTHDAY_TEMPLATE,
        }),
      });
      const data = await parseApiResponse<AutomationSettingsResponse>(response);
      if (!response.ok || !data?.ok) {
        throw new Error(String(data?.error || 'Falha ao salvar configurações.'));
      }
      setApiUnavailable(false);
      setApiUnavailableMessage('');
      if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
      toast.success(`Lembrete atualizado para ${REMINDER_OPTIONS.find((opt) => opt.value === normalizedMinutes)?.label || `${normalizedMinutes} min`}.`);
    } catch (error: any) {
      markApiUnavailable(error);
      toast.error(String(error?.message || 'Erro ao salvar lembrete.'));
    } finally {
      setSavingSettings(false);
    }
  };

  const toggleLogs = async () => {
    const next = !showLogs;
    setShowLogs(next);
    if (next) {
      await loadMessageLogs();
    }
  };

  const formatLogDateTime = (value?: string | null) => {
    const raw = String(value || '').trim();
    if (!raw) return '-';
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return raw;
    return dt.toLocaleString('pt-BR');
  };

  const formatLogStatus = (statusRaw?: string | null) => {
    const status = String(statusRaw || '').toLowerCase();
    if (status === 'queued') return 'na fila';
    if (status === 'sent') return 'enviado';
    if (status === 'accepted') return 'aceito (sem ACK)';
    if (status === 'failed') return 'falhou';
    return status || '-';
  };

  const formatPairingCode = (value: string) => {
    const raw = String(value || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (raw.length <= 4) return raw;
    return `${raw.slice(0, 4)}-${raw.slice(4)}`;
  };

  // Classes compartilhadas do layout (só visual).
  const cardClass = 'rounded-2xl border border-gray-700 bg-[#101112] p-4 sm:p-5';
  const editorSummaryClass =
    'list-none cursor-pointer flex items-center justify-between gap-2 rounded-lg border border-gray-700 bg-black/30 px-3 py-2 text-sm font-semibold text-white hover:bg-black/40';
  const textareaClass =
    'mt-2 w-full rounded-md border border-gray-700 bg-black/30 px-3 py-2 text-sm text-white disabled:opacity-50';
  const restoreButtonClass =
    'rounded-md border border-amber-400/50 px-3 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/10';

  return (
    <div className="space-y-4">
      {isPlanPrataActive ? (
        <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
          WhatsApp conectado ao sistema é exclusivo do <strong>Plano Diamante</strong>. Você pode ver esta área, mas para conectar por QR ou código precisa subir de plano.
        </div>
      ) : null}
      {!isPlanPrataActive && moduloWhatsappDesligado ? (
        <ModuloOfertaFaixa modulo="whatsapp" onAtivar={() => setOfertaWhatsappAberta(true)} />
      ) : null}
      <ModuloOfertaModal modulo={ofertaWhatsappAberta ? 'whatsapp' : null} onClose={() => setOfertaWhatsappAberta(false)} />
      {apiUnavailable ? (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          API de WhatsApp indisponível neste deploy. {apiUnavailableMessage || 'As rotas /api/whatsapp não responderam JSON.'}
        </div>
      ) : null}

      {/* ───────────────── PASSO 1: CONEXÃO ───────────────── */}
      <section className={cardClass}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Passo 1</p>
            <h3 className="text-lg font-bold text-white">📱 Conexão do WhatsApp</h3>
            <p className="mt-1 text-sm text-gray-300">
              Status: <span className="font-semibold text-white">{statusLabel}</span>
            </p>
            {status?.phone ? (
              <p className="mt-1 text-xs text-emerald-300">Número conectado: {status.phone}</p>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
            <button
              type="button"
              onClick={handleConnect}
              disabled={loading}
              className={`px-3 py-2 rounded-md text-white text-sm font-semibold disabled:opacity-60 ${isPlanPrataActive ? 'bg-gray-700 hover:bg-gray-600' : 'bg-emerald-600 hover:bg-emerald-500'}`}
            >
              Conectar por QR
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={loading}
              className="px-3 py-2 rounded-md bg-gray-700 text-white text-sm font-semibold hover:bg-gray-600 disabled:opacity-60"
            >
              Desconectar
            </button>
          </div>
        </div>

        {/* Saída para quem está preso: WhatsApp fora do ar e o sistema não deixa
            reconectar. Só aparece quando NÃO há conexão ativa, para ninguém
            derrubar sem querer um WhatsApp que está funcionando. */}
        {!status?.connected ? (
          <div className="mt-4 rounded-lg border border-orange-500/30 bg-orange-500/10 p-3">
            <p className="text-sm font-semibold text-orange-200">WhatsApp não conecta de jeito nenhum?</p>
            <p className="mt-1 text-xs text-orange-100/80">
              Se o QR não aparece ou o código não gera, a conexão anterior pode ter travado.
              Limpe e comece do zero — só esta barbearia é afetada.
            </p>
            <button
              type="button"
              onClick={handleResetConnection}
              disabled={loading}
              className="mt-2 w-full sm:w-auto px-3 py-2 rounded-md bg-orange-600 text-white text-sm font-semibold hover:bg-orange-500 disabled:opacity-60"
            >
              Limpar conexão e começar do zero
            </button>
          </div>
        ) : null}

        {qrDataUrl ? (
          <div className="mt-4 rounded-lg border border-amber-500/30 bg-black/30 p-3">
            <p className="text-sm text-amber-200 font-semibold mb-2">Escaneie o QR no WhatsApp:</p>
            <p className="text-xs text-gray-300 mb-3">
              WhatsApp {'>'} Aparelhos conectados {'>'} Conectar dispositivo
            </p>
            <img src={qrDataUrl} alt="QR Code WhatsApp Baileys" className="w-64 h-64 max-w-full bg-white rounded-md p-2" />
          </div>
        ) : null}

        {!status?.connected ? (
          <div className="mt-4 rounded-lg border border-cyan-500/30 bg-black/20 p-3">
            <p className="text-sm font-semibold text-cyan-200">Ou conectar com número (código)</p>
            <p className="mt-1 text-xs text-gray-300">
              No WhatsApp: Aparelhos conectados {'>'} Conectar aparelho {'>'} Conectar com número de telefone.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-[240px_auto]">
              <input
                type="text"
                value={pairingPhone}
                onChange={(e) => setPairingPhone(e.target.value)}
                placeholder="Número com DDD (ex: 11999999999)"
                className="rounded-md border border-gray-700 bg-black/30 px-3 py-2 text-sm text-white"
              />
              <button
                type="button"
                onClick={handleRequestPairingCode}
                disabled={generatingPairingCode || loading}
                className={`px-3 py-2 rounded-md text-white text-sm font-semibold disabled:opacity-60 ${isPlanPrataActive ? 'bg-gray-700 hover:bg-gray-600' : 'bg-cyan-700 hover:bg-cyan-600'}`}
              >
                {generatingPairingCode ? 'Gerando...' : 'Gerar código'}
              </button>
            </div>
            {pairingCode ? (
              <div className="mt-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2">
                <p className="text-xs text-emerald-200">Digite este código no WhatsApp:</p>
                <p className="mt-1 text-2xl font-extrabold tracking-[0.18em] text-white">{formatPairingCode(pairingCode)}</p>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Teste e histórico ficam recolhidos: são de uso eventual e poluíam a tela no celular. */}
        <details className="group mt-4">
          <summary className={editorSummaryClass}>
            <span>🧪 Testar envio e ver últimos envios</span>
            <span className="text-xs transition-transform group-open:rotate-180">▼</span>
          </summary>
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-[220px_1fr_auto]">
              <input
                type="text"
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                placeholder="Telefone teste (com DDD)"
                className="rounded-md border border-gray-700 bg-black/30 px-3 py-2 text-sm text-white"
              />
              <input
                type="text"
                value={manualMessage}
                onChange={(e) => setManualMessage(e.target.value)}
                placeholder="Mensagem de teste"
                className="rounded-md border border-gray-700 bg-black/30 px-3 py-2 text-sm text-white"
              />
              <button
                type="button"
                onClick={handleSendTest}
                disabled={sendingTest}
                className="px-3 py-2 rounded-md bg-cyan-700 text-white text-sm font-semibold hover:bg-cyan-600 disabled:opacity-60"
              >
                Enviar teste
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLogs}
                disabled={loadingLogs}
                className="rounded-md border border-cyan-400/50 px-3 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/10 disabled:opacity-60"
              >
                {showLogs ? 'Ocultar envios' : 'Ver envios'}
              </button>
              {showLogs ? (
                <button
                  type="button"
                  onClick={loadMessageLogs}
                  disabled={loadingLogs}
                  className="rounded-md border border-gray-600 px-3 py-2 text-xs font-semibold text-gray-200 hover:bg-gray-700/40 disabled:opacity-60"
                >
                  {loadingLogs ? 'Atualizando...' : 'Atualizar'}
                </button>
              ) : null}
            </div>

            {showLogs ? (
              <div className="rounded-lg border border-gray-700 bg-black/20 p-3">
                <p className="text-sm font-semibold text-white">Últimos envios (fila / enviado / aceito sem ACK / falhou)</p>
                {messageLogs.length === 0 ? (
                  <p className="mt-2 text-xs text-gray-300">Nenhum envio encontrado para este usuário.</p>
                ) : (
                  <div className="mt-2 max-h-72 overflow-auto">
                    <table className="w-full text-left text-xs text-gray-200">
                      <thead className="text-gray-400">
                        <tr>
                          <th className="px-2 py-1">Quando</th>
                          <th className="px-2 py-1">Tipo</th>
                          <th className="px-2 py-1">Status</th>
                          <th className="px-2 py-1">Telefone</th>
                          <th className="px-2 py-1">Erro</th>
                        </tr>
                      </thead>
                      <tbody>
                        {messageLogs.map((log) => (
                          <tr key={log.id} className="border-t border-gray-800">
                            <td className="px-2 py-1 whitespace-nowrap">
                              {formatLogDateTime(log.sent_at || log.created_at)}
                            </td>
                            <td className="px-2 py-1">{String(log.message_type || '-')}</td>
                            <td className="px-2 py-1">{formatLogStatus(log.status)}</td>
                            <td className="px-2 py-1">{String(log.recipient_phone || '-')}</td>
                            <td className="px-2 py-1">{String(log.error || '-')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </details>
      </section>

      {/* ───────────────── PASSO 2: AUTOMAÇÕES ───────────────── */}
      <div className="px-1 pt-1">
        <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Passo 2</p>
        <h3 className="text-lg font-bold text-white">🤖 Mensagens automáticas</h3>
        <p className="mt-1 text-xs text-gray-400">
          Cada bloco abaixo é uma automação. Ligue, veja a prévia de como o cliente recebe e, se quiser, abra
          "Editar mensagem". Apresentação salva na hora; lembrete, saudação, retorno e aniversário salvam no botão laranja no final.
        </p>
      </div>

      {/* Mensagem de apresentação: cliente manda mensagem -> recebe o link de agendamento */}
      <section className="rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-4 sm:p-5">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0"
            checked={settings.presentation_enabled}
            disabled={savingSettings}
            onChange={(e) => {
              const next = e.target.checked;
              setSettings((prev) => ({ ...prev, presentation_enabled: next }));
              void handleSaveAutomationSettings({ presentation_enabled: next }, { silent: true });
            }}
          />
          <span className="min-w-0">
            <span className="block text-base font-bold text-white">💬 Mensagem de apresentação</span>
            <span className="mt-1 block text-xs text-gray-300">
              Com essa opção ativada, a cada mensagem que você receber o WhatsApp envia sozinho uma mensagem para o
              cliente com seu link de agendamento. O mesmo cliente só recebe de novo depois de 12 horas, e o sistema
              nunca responde grupos, status nem você mesmo. Salva na hora.
            </span>
          </span>
        </label>

        {settings.presentation_enabled ? (
          <div className="mt-4">
            <p className="text-sm font-semibold text-white">Qual link vai na mensagem?</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {(
                [
                  // As três páginas estão sempre no ar (o /chat e o /af não dependem de nenhuma
                  // configuração), então as três opções ficam sempre liberadas.
                  { id: 'chat' as const, label: 'Chat', desc: 'Conversa igual ao WhatsApp', suffix: '/chat', available: true, badge: 'Recomendado' },
                  { id: 'completa' as const, label: 'Página completa', desc: 'Site completo do estabelecimento', suffix: '', available: true, badge: '' },
                  { id: 'af' as const, label: 'Página simples', desc: 'Passo a passo rápido', suffix: '/af', available: true, badge: '' },
                ] as const
              ).map((opt) => {
                const selected = settings.presentation_link === opt.id;
                const code = presentationEstablishment?.code || 'SEU-CÓDIGO';
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={savingSettings || !opt.available}
                    onClick={() => {
                      setSettings((prev) => ({ ...prev, presentation_link: opt.id }));
                      void handleSaveAutomationSettings({ presentation_link: opt.id }, { silent: true });
                    }}
                    className={`rounded-lg border p-3 text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${selected
                      ? 'border-emerald-400 bg-emerald-500/15'
                      : 'border-gray-700 bg-black/20 hover:border-gray-500'
                      }`}
                    title={!opt.available ? 'Esta página está desativada nas configurações do estabelecimento' : ''}
                  >
                    <span className={`block text-sm font-bold ${selected ? 'text-emerald-300' : 'text-white'}`}>
                      {selected ? '● ' : '○ '}{opt.label}
                      {opt.badge ? (
                        <span className="ml-2 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">{opt.badge}</span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-xs text-gray-400">{opt.desc}</span>
                    <span className="mt-1 block break-all text-[11px] text-gray-500">agendeifacil.com/booking/{code}{opt.suffix}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs font-semibold text-gray-300">Texto que o cliente recebe:</p>
            <div className="mt-1 rounded-md border border-gray-700 bg-black/30 p-3 text-xs text-gray-300 whitespace-pre-line">
              {`Olá! 👋 Bem-vindo(a) à *${'Nome do estabelecimento'}*!\nAgende seu horário pelo nosso link, é rápido: você escolhe o profissional, o serviço e o horário, e já fica confirmado:\nagendeifacil.com/booking/${presentationEstablishment?.code || 'SEU-CÓDIGO'}${settings.presentation_link === 'chat' ? '/chat' : settings.presentation_link === 'af' ? '/af' : ''}\nQualquer dúvida é só chamar por aqui. 😊`}
            </div>
          </div>
        ) : null}
      </section>

      {/* ⏰ Lembrete antes do horário */}
      <section className={cardClass}>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0"
            checked={settings.reminder_enabled}
            onChange={(e) =>
              setSettings((prev) => ({
                ...prev,
                reminder_enabled: e.target.checked,
              }))
            }
          />
          <span className="min-w-0">
            <span className="block text-base font-bold text-white">⏰ Lembrete antes do horário</span>
            <span className="mt-1 block text-xs text-gray-300">
              Defina em quanto tempo antes do agendamento o sistema envia o lembrete no WhatsApp.
            </span>
          </span>
        </label>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-white">
          <span>Enviar</span>
          <select
            value={settings.reminder_offset_minutes}
            onChange={(e) => {
              void handleReminderOffsetChange(Number(e.target.value));
            }}
            className="rounded-md border border-gray-700 bg-black/30 px-3 py-2 text-sm text-white"
          >
            {REMINDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span>antes do horário</span>
        </div>

        <WhatsAppPreview
          establishmentName={previewEstablishmentName}
          text={fillPreviewTemplate(settings.reminder_template, previewVars)}
          note="No cliente de verdade entram o nome dele, a data, o horário e o profissional do agendamento. A prévia muda enquanto você edita."
        />

        <details className="group mt-3">
          <summary className={editorSummaryClass}>
            <span>✏️ Editar mensagem do lembrete</span>
            <span className="text-xs transition-transform group-open:rotate-180">▼</span>
          </summary>
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-white">Mensagem de lembrete (editável)</label>
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    reminder_template: DEFAULT_REMINDER_TEMPLATE,
                  }))
                }
                className={restoreButtonClass}
              >
                Restaurar padrão
              </button>
            </div>
            <textarea
              value={settings.reminder_template}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  reminder_template: e.target.value,
                }))
              }
              rows={6}
              className={textareaClass}
            />
            <p className="mt-2 text-xs text-amber-300">
              Obrigatório manter: {'{{cliente_nome}}'}, {'{{barbearia_nome}}'}, {'{{tempo_lembrete}}'}, {'{{data}}'}, {'{{horario}}'}, {'{{profissional_nome}}'}.
            </p>
            <p className="mt-1 text-xs text-gray-400">
              Esses campos são preenchidos automaticamente pelo sistema: {'{{cliente_nome}}'} (nome do cliente), {'{{barbearia_nome}}'} (nome do estabelecimento), {'{{tempo_lembrete}}'} (antecedência escolhida), {'{{data}}'} e {'{{horario}}'} (dados do agendamento), {'{{profissional_nome}}'} (barbeiro/profissional).
            </p>
          </div>
        </details>
      </section>

      {/* 👋 Saudação pós-agendamento */}
      <section className={cardClass}>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0"
            checked={settings.greeting_enabled}
            onChange={(e) =>
              setSettings((prev) => ({
                ...prev,
                greeting_enabled: e.target.checked,
              }))
            }
          />
          <span className="min-w-0">
            <span className="block text-base font-bold text-white">👋 Saudação pós-agendamento</span>
            <span className="mt-1 block text-xs text-gray-300">
              Sempre que o cliente agenda, ele recebe esta confirmação no WhatsApp.
            </span>
          </span>
        </label>

        {/* Também quando o próprio estabelecimento agenda (Reservar Cliente). Desligado por padrão. */}
        <label className="mt-3 flex items-start gap-3 rounded-lg border border-gray-700 bg-black/20 p-3 text-sm text-white">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0"
            checked={settings.greeting_internal_enabled === true}
            disabled={savingSettings || !settings.greeting_enabled}
            onChange={(e) => {
              const checked = e.target.checked;
              setSettings((prev) => ({ ...prev, greeting_internal_enabled: checked }));
              void handleSaveAutomationSettings({ greeting_internal_enabled: checked });
            }}
          />
          <span className="min-w-0">
            Mandar também quando <strong>EU</strong> agendo o cliente (Reservar Cliente)
            <span className="block text-xs text-gray-400">
              O cliente recebe a mesma mensagem de saudação com o resumo do agendamento. Encaixe e venda avulsa não
              enviam. Na reserva recorrente do mês, vai uma mensagem só. Salva na hora.
            </span>
          </span>
        </label>

        <WhatsAppPreview
          establishmentName={previewEstablishmentName}
          text={fillPreviewTemplate(settings.greeting_template, previewVars)}
          note="No cliente de verdade entram o nome dele, a data, o horário e o profissional do agendamento. A prévia muda enquanto você edita."
        />

        <details className="group mt-3">
          <summary className={editorSummaryClass}>
            <span>✏️ Editar mensagem de saudação</span>
            <span className="text-xs transition-transform group-open:rotate-180">▼</span>
          </summary>
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-white">Mensagem de saudação (editável)</label>
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    greeting_template: DEFAULT_GREETING_TEMPLATE,
                  }))
                }
                className={restoreButtonClass}
              >
                Restaurar padrão
              </button>
            </div>
            <textarea
              value={settings.greeting_template}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  greeting_template: e.target.value,
                }))
              }
              rows={6}
              className={textareaClass}
            />
            <p className="mt-2 text-xs text-amber-300">
              Obrigatório manter: {'{{cliente_nome}}'}, {'{{barbearia_nome}}'}, {'{{data}}'}, {'{{horario}}'}, {'{{profissional_nome}}'}.
            </p>
            <p className="mt-1 text-xs text-gray-400">
              Sem esses campos o sistema não consegue montar a saudação com os dados corretos de cliente e agendamento.
            </p>
            <p className="mt-2 text-xs text-gray-400">
              Variáveis disponíveis: {'{{cliente_nome}}'}, {'{{barbearia_nome}}'}, {'{{data}}'}, {'{{horario}}'}, {'{{profissional_nome}}'}, {'{{tempo_lembrete}}'}.
            </p>
          </div>
        </details>
      </section>

      {/* 🔁 Lembrete de retorno (cliente sumido) — pedido 1637 */}
      <section className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 sm:p-5">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0"
            checked={settings.return_reminder_enabled === true}
            onChange={(e) =>
              setSettings((prev) => ({
                ...prev,
                return_reminder_enabled: e.target.checked,
              }))
            }
          />
          <span className="min-w-0">
            <span className="block text-base font-bold text-white">🔁 Lembrete de retorno (cliente sumido)</span>
            <span className="mt-1 block text-xs text-gray-300">
              O sistema manda sozinho uma mensagem pro cliente que fez o último atendimento há X dias e não marcou de
              novo. Uma mensagem por cliente, só entre 9h e 19h, no máximo 30 por dia. Quem já tem horário marcado não
              recebe.
            </span>
          </span>
        </label>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-white">
          <span>Mandar</span>
          <select
            value={settings.return_reminder_days || 20}
            disabled={settings.return_reminder_enabled !== true}
            onChange={(e) =>
              setSettings((prev) => ({
                ...prev,
                return_reminder_days: Number(e.target.value),
              }))
            }
            className="rounded-md border border-gray-700 bg-black/30 px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            {RETURN_REMINDER_DAYS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <span>depois do último atendimento</span>
        </div>

        <WhatsAppPreview
          establishmentName={previewEstablishmentName}
          text={fillPreviewTemplate(settings.return_reminder_template || '', previewVars)}
          note="No cliente de verdade entra o nome salvo dele; os dias e o link são os da sua barbearia. A prévia muda enquanto você edita a mensagem."
        />

        <details className="group mt-3">
          <summary className={editorSummaryClass}>
            <span>✏️ Editar mensagem de retorno</span>
            <span className="text-xs transition-transform group-open:rotate-180">▼</span>
          </summary>
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-white">Mensagem de retorno (editável)</label>
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    return_reminder_template: DEFAULT_RETURN_REMINDER_TEMPLATE,
                  }))
                }
                className={restoreButtonClass}
              >
                Restaurar padrão
              </button>
            </div>
            <textarea
              value={settings.return_reminder_template || ''}
              disabled={settings.return_reminder_enabled !== true}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  return_reminder_template: e.target.value,
                }))
              }
              rows={5}
              className={textareaClass}
            />
            <p className="mt-2 text-xs text-amber-300">
              Obrigatório manter: {'{{cliente_nome}}'} (é por ele que o sistema coloca o nome salvo do cliente).
            </p>
            <p className="mt-1 text-xs text-gray-400">
              Variáveis disponíveis: {'{{cliente_nome}}'}, {'{{barbearia_nome}}'}, {'{{dias_sem_vir}}'}, {'{{link_agendamento}}'}.
            </p>
          </div>
        </details>
      </section>

      {/* 🎂 Mensagem de aniversário — pedido 8916 */}
      <section className="rounded-2xl border border-pink-500/30 bg-pink-500/5 p-4 sm:p-5">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0"
            checked={settings.birthday_enabled === true}
            onChange={(e) =>
              setSettings((prev) => ({
                ...prev,
                birthday_enabled: e.target.checked,
              }))
            }
          />
          <span className="min-w-0">
            <span className="block text-base font-bold text-white">🎂 Mensagem de aniversário</span>
            <span className="mt-1 block text-xs text-gray-300">
              O sistema manda sozinho uma mensagem de parabéns no dia do aniversário do cliente. Uma mensagem por
              cliente por ano, só entre 9h e 19h, no máximo 30 por dia. Vale para os clientes com a data de
              aniversário cadastrada em &quot;Meus Clientes&quot;.
            </span>
          </span>
        </label>

        <WhatsAppPreview
          establishmentName={previewEstablishmentName}
          text={fillPreviewTemplate(settings.birthday_template || '', previewVars)}
          note="No cliente de verdade entra o nome salvo dele e o link da sua barbearia. A prévia muda enquanto você edita a mensagem."
        />

        <details className="group mt-3">
          <summary className={editorSummaryClass}>
            <span>✏️ Editar mensagem de aniversário</span>
            <span className="text-xs transition-transform group-open:rotate-180">▼</span>
          </summary>
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-white">Mensagem de aniversário (editável)</label>
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    birthday_template: DEFAULT_BIRTHDAY_TEMPLATE,
                  }))
                }
                className={restoreButtonClass}
              >
                Restaurar padrão
              </button>
            </div>
            <textarea
              value={settings.birthday_template || ''}
              disabled={settings.birthday_enabled !== true}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  birthday_template: e.target.value,
                }))
              }
              rows={5}
              className={textareaClass}
            />
            <p className="mt-2 text-xs text-amber-300">
              Obrigatório manter: {'{{cliente_nome}}'} (é por ele que o sistema coloca o nome salvo do cliente).
            </p>
            <p className="mt-1 text-xs text-gray-400">
              Variáveis disponíveis: {'{{cliente_nome}}'}, {'{{barbearia_nome}}'}, {'{{link_agendamento}}'}.
            </p>
          </div>
        </details>
      </section>

      {/* Salvar: fica grudado embaixo para não se perder na rolagem do celular. */}
      <div className="sticky bottom-2 z-10 rounded-xl border border-amber-500/40 bg-[#101112]/95 p-3 backdrop-blur">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-gray-300">
            Lembrete, saudação, retorno e aniversário só valem depois de salvar.
          </p>
          <button
            type="button"
            onClick={() => void handleSaveAutomationSettings()}
            disabled={savingSettings}
            className="w-full sm:w-auto rounded-md bg-amber-500 px-4 py-2.5 text-sm font-bold text-black hover:bg-amber-400 disabled:opacity-60"
          >
            {savingSettings ? 'Salvando...' : '💾 Salvar automações de WhatsApp'}
          </button>
        </div>
      </div>
    </div>
  );
}
