/**
 * WHATSAPP DO AGENDEI (painel admin)
 * ----------------------------------
 * O número da própria empresa (comercial/suporte) conectado pelo painel admin, para
 * disparar áudios prontos como se tivessem sido gravados na hora.
 *
 * Esta sessão é SEPARADA das sessões das barbearias de propósito:
 *   - a chave dela NÃO é um usuário do sistema (não é uuid). Assim:
 *       • nenhuma barbearia, lembrete, saudação ou "mensagem de apresentação" casa com ela
 *         — o robô NUNCA manda nada sozinho por este número;
 *       • as rotas antigas que aceitam `user_id` solto (compatibilidade legada) não
 *         conseguem apontar para ela, porque só aceitam uuid;
 *   - o estado dela não é gravado em `whatsapp_sessions` (a coluna é uuid com vínculo a
 *     auth.users). O que mantém o número conectado é a pasta de sessão no disco, igual
 *     às outras, e ela volta sozinha depois de um deploy.
 *
 * Este arquivo não importa o Baileys (para poder ser testado sozinho) e NUNCA lança erro
 * para fora: roda dentro do evento de mensagens recebidas, e um erro solto ali derrubaria
 * o processo e o WhatsApp de todas as barbearias.
 */

export const ADMIN_WHATSAPP_SESSION_ID = 'agendei_admin_whatsapp';

export const isAdminWhatsappSession = (userId: unknown): boolean =>
  String(userId || '').trim() === ADMIN_WHATSAPP_SESSION_ID;

// ── Conversas recentes (só na memória; some quando o servidor reinicia) ──────────────
// Guarda quem falou com o número nas últimas horas para o painel listar "conversas de
// agora". Não vai para o banco: é só um atalho de tela, e o histórico de verdade continua
// no WhatsApp do celular.

export type AdminWhatsappContact = {
  /** Identificador estável do contato (número só com dígitos; se não houver, o endereço do WhatsApp). */
  key: string;
  /** Número com DDI, só dígitos. Vazio quando o WhatsApp só entregou o identificador interno. */
  phone: string;
  name: string;
  lastAt: number;
  lastText: string;
  /** true = a última mensagem foi enviada pelo próprio número (você respondendo). */
  lastFromMe: boolean;
};

type StoredContact = AdminWhatsappContact & { jid: string };

const KEEP_MS = 48 * 60 * 60 * 1000;
const MAX_CONTACTS = 300;
const SNIPPET_MAX = 70;
const SEEN_IDS_CAP = 3000;

const contacts = new Map<string, StoredContact>();
const seenIds = new Set<string>();
const seenOrder: string[] = [];

const onlyDigits = (value: unknown) => String(value || '').replace(/\D/g, '');

const isPersonJid = (jid: string) => jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid');

function alreadySeen(messageId: string): boolean {
  if (!messageId) return false;
  if (seenIds.has(messageId)) return true;
  seenIds.add(messageId);
  seenOrder.push(messageId);
  if (seenOrder.length > SEEN_IDS_CAP) {
    const oldest = seenOrder.shift();
    if (oldest) seenIds.delete(oldest);
  }
  return false;
}

function messageTimestampMs(msg: any): number {
  const raw = msg?.messageTimestamp;
  let seconds = 0;
  if (typeof raw === 'number') seconds = raw;
  else if (raw && typeof raw.toNumber === 'function') seconds = Number(raw.toNumber());
  else if (raw && typeof raw.low === 'number') seconds = Number(raw.low);
  else seconds = Number(raw || 0);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
}

/** Resumo curto do que chegou, só para reconhecer a conversa na lista. */
function snippetOf(message: any): string {
  if (!message || typeof message !== 'object') return '';
  // Mensagens "embrulhadas" (temporárias, visualização única, editadas)
  const inner =
    message.ephemeralMessage?.message ||
    message.viewOnceMessage?.message ||
    message.viewOnceMessageV2?.message ||
    message.documentWithCaptionMessage?.message ||
    null;
  if (inner) return snippetOf(inner);

  const text = String(message.conversation || message.extendedTextMessage?.text || '').trim();
  if (text) return text.length > SNIPPET_MAX ? `${text.slice(0, SNIPPET_MAX - 1)}…` : text;
  if (message.audioMessage) return message.audioMessage.ptt ? '🎤 Áudio' : '🎵 Áudio';
  if (message.imageMessage) return '📷 Foto';
  if (message.videoMessage) return '🎬 Vídeo';
  if (message.stickerMessage) return 'Figurinha';
  if (message.documentMessage) return '📄 Arquivo';
  if (message.contactMessage || message.contactsArrayMessage) return '👤 Contato';
  if (message.locationMessage || message.liveLocationMessage) return '📍 Localização';
  return '';
}

/** Tipos que chegam pelo mesmo evento mas não são conversa (reação, edição, chaves...). */
const NOT_A_CONVERSATION = ['protocolMessage', 'reactionMessage', 'senderKeyDistributionMessage', 'pollUpdateMessage', 'keepInChatMessage', 'pinInChatMessage', 'encReactionMessage'];
function isConversationMessage(message: any): boolean {
  if (!message || typeof message !== 'object') return false;
  const keys = Object.keys(message).filter((k) => k !== 'messageContextInfo');
  if (keys.length === 0) return false;
  return !keys.every((k) => NOT_A_CONVERSATION.includes(k));
}

/** @lid -> número, quando o WhatsApp já informou a ligação entre os dois. */
async function phoneOf(socket: any, jid: string): Promise<string> {
  if (jid.endsWith('@s.whatsapp.net')) return onlyDigits(jid.split('@')[0].split(':')[0]);
  try {
    const pn = await socket?.signalRepository?.lidMapping?.getPNForLID?.(jid);
    if (pn) return onlyDigits(String(pn).split('@')[0].split(':')[0]);
  } catch {
    // sem mapa ainda: fica sem número, mas a conversa aparece e dá para responder nela
  }
  return '';
}

function prune(now: number) {
  for (const [key, c] of contacts) {
    if (now - c.lastAt > KEEP_MS) contacts.delete(key);
  }
  if (contacts.size <= MAX_CONTACTS) return;
  const oldestFirst = Array.from(contacts.values()).sort((a, b) => a.lastAt - b.lastAt);
  for (const c of oldestFirst.slice(0, contacts.size - MAX_CONTACTS)) contacts.delete(c.key);
}

async function noteOne(socket: any, msg: any): Promise<void> {
  const jid = String(msg?.key?.remoteJid || '').trim();
  if (!jid || !isPersonJid(jid)) return; // grupo, status, canal: fora
  if (!isConversationMessage(msg?.message)) return;
  if (alreadySeen(String(msg?.key?.id || '').trim())) return;

  const now = Date.now();
  const at = messageTimestampMs(msg) || now;
  if (now - at > KEEP_MS) return;

  const fromMe = Boolean(msg?.key?.fromMe);
  const phone = await phoneOf(socket, jid);
  const key = phone || jid;
  const previous = contacts.get(key);
  // O nome que a pessoa usa no WhatsApp só vem nas mensagens DELA.
  const pushName = fromMe ? '' : String(msg?.pushName || '').trim();

  if (previous && previous.lastAt > at) {
    // Mensagem mais antiga chegando atrasada: só aproveita o nome/número que faltava.
    if (!previous.name && pushName) previous.name = pushName;
    if (!previous.phone && phone) previous.phone = phone;
    return;
  }

  contacts.set(key, {
    key,
    jid, // responde sempre no mesmo endereço em que a conversa chegou
    phone: phone || previous?.phone || '',
    name: pushName || previous?.name || '',
    lastAt: at,
    lastText: snippetOf(msg.message),
    lastFromMe: fromMe,
  });
  prune(now);
}

/** Ponto de entrada: recebe o evento `messages.upsert` da sessão do admin. Nunca lança. */
export async function handleAdminWhatsappInbound(socket: any, upsert: any): Promise<void> {
  try {
    // 'append' é histórico antigo sendo sincronizado: não é "conversa de agora".
    if (!upsert || upsert.type !== 'notify') return;
    const messages = Array.isArray(upsert.messages) ? upsert.messages : [];
    for (const msg of messages) {
      try {
        await noteOne(socket, msg);
      } catch (error: any) {
        console.warn('[whatsapp/admin] mensagem ignorada:', String(error?.message || error));
      }
    }
  } catch (error: any) {
    console.warn('[whatsapp/admin] handler falhou:', String(error?.message || error));
  }
}

/** Conversas recentes, da mais nova para a mais antiga (sem o endereço interno do WhatsApp). */
export function listAdminWhatsappContacts(limit = 60): AdminWhatsappContact[] {
  prune(Date.now());
  return Array.from(contacts.values())
    .sort((a, b) => b.lastAt - a.lastAt)
    .slice(0, Math.max(1, Math.min(200, limit)))
    .map(({ key, phone, name, lastAt, lastText, lastFromMe }) => ({ key, phone, name, lastAt, lastText, lastFromMe }));
}

/** Endereço do WhatsApp de uma conversa da lista (para responder nela). */
export function getAdminWhatsappContactJid(key: unknown): string | null {
  const found = contacts.get(String(key || '').trim());
  return found ? found.jid : null;
}

/** Só para teste: zera a memória. */
export function resetAdminWhatsappContactsForTests() {
  contacts.clear();
  seenIds.clear();
  seenOrder.length = 0;
}

// ── Trava de volume ──────────────────────────────────────────────────────────────────
// Disparo é manual (um toque por áudio). Volume acima disto não é atendimento, é laço ou
// abuso — e é o tipo de coisa que faz o WhatsApp bloquear o número.
const SEND_WINDOW_MS = 10 * 60 * 1000;
const MAX_SENDS_PER_WINDOW = 40;
const SAME_TARGET_COOLDOWN_MS = 8_000;
const sendTimes: number[] = [];
const lastSendByTarget = new Map<string, number>();

/** Devolve o motivo (texto pronto para a tela) quando NÃO pode enviar agora; null quando pode. */
export function checkAdminWhatsappSendLimit(targetKey: string, audioId: string, now = Date.now()): string | null {
  while (sendTimes.length && now - sendTimes[0] > SEND_WINDOW_MS) sendTimes.shift();
  if (sendTimes.length >= MAX_SENDS_PER_WINDOW) {
    return `Muitos envios em pouco tempo (${MAX_SENDS_PER_WINDOW} em 10 minutos). Espere alguns minutos: isso protege o número de bloqueio.`;
  }
  const dedupeKey = `${targetKey}|${audioId}`;
  const last = lastSendByTarget.get(dedupeKey) || 0;
  if (now - last < SAME_TARGET_COOLDOWN_MS) {
    return 'Este áudio acabou de ser enviado para este contato. Espere alguns segundos para mandar de novo.';
  }
  sendTimes.push(now);
  lastSendByTarget.set(dedupeKey, now);
  if (lastSendByTarget.size > 500) {
    for (const [k, t] of lastSendByTarget) {
      if (now - t > SAME_TARGET_COOLDOWN_MS) lastSendByTarget.delete(k);
    }
  }
  return null;
}
