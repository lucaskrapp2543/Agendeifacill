/**
 * Admin → "WhatsApp do Agendei": o número da própria empresa conectado ao sistema para
 * disparar ÁUDIOS PRONTOS como se tivessem sido gravados na hora (o contato vê
 * "gravando áudio..." e recebe um áudio de voz normal).
 *
 * Três partes:
 *   1. Conexão  — ler o QR Code com o celular do número da empresa;
 *   2. Meus áudios — gravar ou enviar um arquivo UMA vez e dar um nome;
 *   3. Enviar — escolher a conversa (quem falou nas últimas horas) ou digitar o número, e
 *      tocar no áudio. Sempre pede confirmação antes de mandar.
 *
 * Tudo passa pelo servidor do WhatsApp (/api/whatsapp/admin/agendei/...), que só aceita a
 * conta de suporte logada. Nada aqui manda mensagem sozinho.
 */
import { CheckCircle, Loader2, Mic, Pause, Play, RefreshCw, Send, Smartphone, Square, Trash2, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { encodeToOggOpus, podeCodificarAudioDeVoz } from '../utils/oggOpusEncoder';

interface AdminWhatsappAgendeiPanelProps {
  onClose: () => void;
}

type Status = { connected: boolean; phone: string | null; name: string | null; qr: string | null };
type AudioRow = { id: string; name: string; seconds: number | null; size_bytes: number | null; created_at: string };
type Contact = { key: string; phone: string; name: string; lastAt: number; lastText: string; lastFromMe: boolean };
type Draft = { blob: Blob; seconds: number; waveform: Uint8Array; url: string };

const API = '/api/whatsapp/admin/agendei';

const onlyDigits = (value: string) => String(value || '').replace(/\D/g, '');

/** 5548991265320 → (48) 99126-5320 */
const formatPhone = (raw: string): string => {
  let d = onlyDigits(raw);
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d ? `+${onlyDigits(raw)}` : '';
};

const formatSeconds = (seconds: number | null | undefined): string => {
  const s = Math.max(0, Math.round(Number(seconds || 0)));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const timeAgo = (at: number, now: number): string => {
  const diff = Math.max(0, now - at);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} d`;
};

const toBase64 = (bytes: Uint8Array): string => {
  let text = '';
  bytes.forEach((b) => {
    text += String.fromCharCode(b);
  });
  return btoa(text);
};

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = String(data?.session?.access_token || '').trim();
  if (!token) throw new Error('Sessão expirada. Entre de novo no painel.');
  return { Authorization: `Bearer ${token}` };
}

async function apiJson<T = any>(path: string, init?: RequestInit): Promise<T> {
  const headers = { ...(await authHeaders()), ...((init?.headers as Record<string, string>) || {}) };
  const response = await fetch(`${API}${path}`, { ...init, headers });
  let payload: any = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!payload) throw new Error(`O servidor do WhatsApp não respondeu (${response.status}). Ele pode estar reiniciando: tente em 1 minuto.`);
  if (!response.ok || payload.ok === false) throw new Error(String(payload.error || 'Não deu certo. Tente de novo.'));
  return payload as T;
}

export function AdminWhatsappAgendeiPanel({ onClose }: AdminWhatsappAgendeiPanelProps) {
  const [status, setStatus] = useState<Status | null>(null);
  const [statusError, setStatusError] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [waitingQr, setWaitingQr] = useState(false);

  const [audios, setAudios] = useState<AudioRow[]>([]);
  const [audiosError, setAudiosError] = useState('');
  const [needsSql, setNeedsSql] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [preparing, setPreparing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftName, setDraftName] = useState('');
  const [saving, setSaving] = useState(false);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [serverNow, setServerNow] = useState(() => Date.now());
  const [selectedKey, setSelectedKey] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [pending, setPending] = useState<AudioRow | null>(null);
  const [sending, setSending] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const playerRef = useRef<HTMLAudioElement | null>(null);
  const playerUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const aliveRef = useRef(true);
  const confirmRef = useRef<HTMLDivElement | null>(null);

  const canEncode = useMemo(() => podeCodificarAudioDeVoz(), []);
  const connected = Boolean(status?.connected);

  // ── Conexão ─────────────────────────────────────────────────────────────────────────
  const loadStatus = useCallback(async () => {
    try {
      const data = await apiJson<Status & { ok: boolean }>('/status');
      if (!aliveRef.current) return;
      setStatus({ connected: Boolean(data.connected), phone: data.phone || null, name: data.name || null, qr: data.qr || null });
      setStatusError('');
      if (data.connected) setWaitingQr(false);
    } catch (error: any) {
      if (!aliveRef.current) return;
      setStatusError(String(error?.message || error));
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    void loadStatus();
    return () => {
      aliveRef.current = false;
    };
  }, [loadStatus]);

  // Esperando o QR ser lido: confere de 2,5 em 2,5 s. Conectado: de 20 em 20 s.
  useEffect(() => {
    const every = waitingQr ? 2500 : 20000;
    const id = window.setInterval(() => void loadStatus(), every);
    return () => window.clearInterval(id);
  }, [waitingQr, loadStatus]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      await apiJson('/connect', { method: 'POST' });
      setWaitingQr(true);
      await loadStatus();
    } catch (error: any) {
      toast.error(String(error?.message || error));
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm('Desconectar o WhatsApp do Agendei deste sistema?\n\nO WhatsApp do celular continua funcionando normal. Para usar os áudios de novo será preciso ler o QR Code outra vez.')) return;
    try {
      await apiJson('/disconnect', { method: 'POST' });
      setWaitingQr(false);
      setContacts([]);
      setSelectedKey('');
      toast.success('Número desconectado deste sistema.');
      await loadStatus();
    } catch (error: any) {
      toast.error(String(error?.message || error));
    }
  };

  // ── Áudios ──────────────────────────────────────────────────────────────────────────
  const loadAudios = useCallback(async () => {
    try {
      const headers = await authHeaders();
      const response = await fetch(`${API}/audios`, { headers });
      const data = await response.json().catch(() => null);
      if (!aliveRef.current) return;
      if (!data) throw new Error('O servidor do WhatsApp não respondeu. Tente em 1 minuto.');
      setNeedsSql(Boolean(data.needs_sql));
      setAudios(Array.isArray(data.audios) ? data.audios : []);
      setAudiosError(data.ok === false ? String(data.error || 'Não consegui carregar os áudios.') : '');
    } catch (error: any) {
      if (!aliveRef.current) return;
      setAudiosError(String(error?.message || error));
    }
  }, []);

  useEffect(() => {
    void loadAudios();
  }, [loadAudios]);

  const stopPlayer = () => {
    try {
      playerRef.current?.pause();
    } catch {
      // ignore
    }
    if (playerUrlRef.current) {
      URL.revokeObjectURL(playerUrlRef.current);
      playerUrlRef.current = null;
    }
    playerRef.current = null;
    setPlayingId(null);
  };

  const playUrl = (url: string, id: string, revokeAfter: boolean) => {
    stopPlayer();
    const audio = new Audio(url);
    playerRef.current = audio;
    if (revokeAfter) playerUrlRef.current = url;
    setPlayingId(id);
    audio.onended = () => stopPlayer();
    audio.onerror = () => {
      stopPlayer();
      toast.error('Não consegui tocar este áudio.');
    };
    void audio.play().catch(() => stopPlayer());
  };

  const handlePlaySaved = async (row: AudioRow) => {
    if (playingId === row.id) {
      stopPlayer();
      return;
    }
    try {
      const response = await fetch(`${API}/audios/${row.id}/file`, { headers: await authHeaders() });
      if (!response.ok) throw new Error('Não consegui baixar o áudio.');
      playUrl(URL.createObjectURL(await response.blob()), row.id, true);
    } catch (error: any) {
      toast.error(String(error?.message || error));
    }
  };

  const handleDelete = async (row: AudioRow) => {
    if (!window.confirm(`Apagar o áudio "${row.name}"?`)) return;
    try {
      await apiJson(`/audios/${row.id}`, { method: 'DELETE' });
      if (pending?.id === row.id) setPending(null);
      toast.success('Áudio apagado.');
      await loadAudios();
    } catch (error: any) {
      toast.error(String(error?.message || error));
    }
  };

  const discardDraft = () => {
    if (draft) URL.revokeObjectURL(draft.url);
    setDraft(null);
    setDraftName('');
  };

  const prepareDraft = async (input: Blob) => {
    setPreparing(true);
    try {
      const result = await encodeToOggOpus(input);
      if (draft) URL.revokeObjectURL(draft.url);
      setDraft({ blob: result.blob, seconds: result.seconds, waveform: result.waveform, url: URL.createObjectURL(result.blob) });
    } catch (error: any) {
      toast.error(String(error?.message || error));
    } finally {
      setPreparing(false);
    }
  };

  const stopTimer = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
  };

  const releaseMic = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  const handleStartRecording = async () => {
    if (recording || preparing) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        releaseMic();
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        chunksRef.current = [];
        if (aliveRef.current && blob.size > 0) void prepareDraft(blob);
      };
      recorder.start();
      setRecordSeconds(0);
      setRecording(true);
      stopTimer();
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      releaseMic();
      toast.error('Não consegui usar o microfone. Libere o microfone no navegador e tente de novo.');
    }
  };

  const handleStopRecording = () => {
    stopTimer();
    setRecording(false);
    try {
      recorderRef.current?.stop();
    } catch {
      releaseMic();
    }
    recorderRef.current = null;
  };

  const handleSaveDraft = async () => {
    if (!draft) return;
    const name = draftName.trim();
    if (!name) {
      toast.error('Dê um nome para o áudio (ex.: Apresentação).');
      return;
    }
    setSaving(true);
    try {
      const params = new URLSearchParams({ name, seconds: String(draft.seconds) });
      await apiJson(`/audios?${params.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'x-audio-waveform': toBase64(draft.waveform) },
        body: draft.blob,
      });
      toast.success('Áudio salvo.');
      discardDraft();
      await loadAudios();
    } catch (error: any) {
      toast.error(String(error?.message || error));
    } finally {
      setSaving(false);
    }
  };

  // Fechou a tela: para microfone, cronômetro e som.
  useEffect(
    () => () => {
      stopTimer();
      try {
        recorderRef.current?.stop();
      } catch {
        // ignore
      }
      releaseMic();
      try {
        playerRef.current?.pause();
      } catch {
        // ignore
      }
      if (playerUrlRef.current) URL.revokeObjectURL(playerUrlRef.current);
    },
    []
  );

  // ── Conversas ───────────────────────────────────────────────────────────────────────
  const loadContacts = useCallback(async () => {
    try {
      const data = await apiJson<{ contacts: Contact[]; now: number }>('/contacts');
      if (!aliveRef.current) return;
      setContacts(Array.isArray(data.contacts) ? data.contacts : []);
      setServerNow(Number(data.now) || Date.now());
    } catch {
      // lista é ajuda de tela: falha aqui não trava o resto
    }
  }, []);

  useEffect(() => {
    if (!connected) return undefined;
    void loadContacts();
    const id = window.setInterval(() => void loadContacts(), 5000);
    return () => window.clearInterval(id);
  }, [connected, loadContacts]);

  const selectedContact = contacts.find((c) => c.key === selectedKey) || null;
  const manualDigits = onlyDigits(manualPhone);
  const hasTarget = Boolean(selectedContact) || manualDigits.length >= 10;
  const targetLabel = selectedContact
    ? `${selectedContact.name || 'Sem nome'}${selectedContact.phone ? ` · ${formatPhone(selectedContact.phone)}` : ''}`
    : manualDigits.length >= 10
      ? formatPhone(manualDigits)
      : '';

  const handleSend = async () => {
    if (!pending || !hasTarget || sending) return;
    setSending(true);
    try {
      await apiJson('/send-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(selectedContact ? { audio_id: pending.id, contact_key: selectedContact.key } : { audio_id: pending.id, phone: manualDigits }),
      });
      toast.success(`Áudio "${pending.name}" enviado para ${targetLabel}.`);
      setPending(null);
      void loadContacts();
    } catch (error: any) {
      toast.error(String(error?.message || error), { duration: 7000 });
    } finally {
      setSending(false);
    }
  };

  // min-w-0: sem isso, um texto comprido empurra o cartão para fora da tela no celular
  // A confirmação aparece no fim da coluna: rola até ela para o botão "Enviar agora" nunca ficar escondido.
  useEffect(() => {
    if (pending) confirmRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [pending]);

  const card = 'min-w-0 rounded-xl border border-gray-200 bg-white p-3 sm:p-4';
  const cardTitle = 'text-sm font-bold text-gray-900';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-2 py-3" role="dialog" aria-modal="true" aria-label="WhatsApp do Agendei">
      <div className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-gray-50 text-gray-900 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold leading-tight text-gray-900 sm:text-lg">WhatsApp do Agendei</h2>
            <p className="hidden text-xs text-gray-600 sm:block">Envie seus áudios prontos como se tivessem sido gravados na hora.</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${connected ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'}`}
            >
              <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-gray-400'}`} />
              {connected ? 'Conectado' : 'Desconectado'}
            </span>
            <button type="button" onClick={onClose} className="rounded-lg p-2 text-gray-600 hover:bg-gray-100" title="Fechar" aria-label="Fechar">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* ── COLUNA 1: conexão + áudios ── */}
            <div className="min-w-0 space-y-4">
              <section className={card}>
                <h3 className={cardTitle}>1. Conexão</h3>
                {statusError ? (
                  <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{statusError}</p>
                ) : null}
                {!status && !statusError ? (
                  <p className="mt-2 flex items-center gap-2 text-sm text-gray-600">
                    <Loader2 className="h-4 w-4 animate-spin" /> Conferindo a conexão...
                  </p>
                ) : null}

                {connected ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm text-gray-800">
                      <CheckCircle className="h-5 w-5 shrink-0 text-emerald-600" />
                      <div>
                        <div className="font-bold text-gray-900">{formatPhone(status?.phone || '') || 'Número conectado'}</div>
                        {status?.name ? <div className="text-xs text-gray-600">{status.name}</div> : null}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
                    >
                      Desconectar
                    </button>
                  </div>
                ) : null}

                {status && !connected ? (
                  <div className="mt-2 space-y-3">
                    {status.qr ? (
                      <div className="flex flex-col items-center gap-2 rounded-lg border border-gray-200 bg-white p-3">
                        <img src={status.qr} alt="QR Code para conectar o WhatsApp" className="h-56 w-56" />
                        <p className="text-center text-xs text-gray-700">
                          No celular do número da empresa: <strong className="text-gray-900">WhatsApp → Configurações → Dispositivos conectados → Conectar dispositivo</strong> e aponte para este código.
                        </p>
                      </div>
                    ) : waitingQr ? (
                      <p className="flex items-center gap-2 text-sm text-gray-700">
                        <Loader2 className="h-4 w-4 animate-spin" /> Gerando o QR Code...
                      </p>
                    ) : (
                      <p className="text-sm text-gray-700">Conecte o WhatsApp da empresa para poder enviar os áudios.</p>
                    )}
                    <button
                      type="button"
                      onClick={handleConnect}
                      disabled={connecting}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
                      {status.qr ? 'Gerar outro QR Code' : 'Conectar pelo QR Code'}
                    </button>
                  </div>
                ) : null}
              </section>

              <section className={card}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className={cardTitle}>2. Meus áudios</h3>
                  <button type="button" onClick={() => void loadAudios()} className="rounded-lg p-1.5 text-gray-600 hover:bg-gray-100" title="Atualizar lista">
                    <RefreshCw className="h-4 w-4" />
                  </button>
                </div>

                {needsSql ? (
                  <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    Falta criar a tabela dos áudios no banco. Rode no Supabase o SQL <strong>20261202_admin_whatsapp_audios.sql</strong> e atualize esta tela.
                  </p>
                ) : audiosError ? (
                  <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{audiosError}</p>
                ) : null}

                {audios.length === 0 && !audiosError && !needsSql ? (
                  <p className="mt-2 text-sm text-gray-600">Nenhum áudio salvo ainda. Grave ou envie o primeiro aqui embaixo.</p>
                ) : null}

                <ul className="mt-2 space-y-2">
                  {audios.map((row) => (
                    <li key={row.id} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2 py-2">
                      <button
                        type="button"
                        onClick={() => void handlePlaySaved(row)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white hover:bg-emerald-700"
                        title={playingId === row.id ? 'Parar' : 'Ouvir'}
                        aria-label={playingId === row.id ? `Parar ${row.name}` : `Ouvir ${row.name}`}
                      >
                        {playingId === row.id ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="break-words text-sm font-bold text-gray-900">{row.name}</div>
                        <div className="text-xs text-gray-600">{formatSeconds(row.seconds)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDelete(row)}
                        className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                        title="Apagar áudio"
                        aria-label={`Apagar ${row.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 rounded-lg border border-dashed border-gray-300 bg-white p-3">
                  <div className="text-xs font-bold uppercase tracking-wide text-gray-700">Novo áudio</div>
                  {!canEncode ? (
                    <p className="mt-2 text-sm text-amber-800">Para gravar ou enviar áudio, abra o painel no Google Chrome (computador ou Android).</p>
                  ) : draft ? (
                    <div className="mt-2 space-y-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => (playingId === 'rascunho' ? stopPlayer() : playUrl(draft.url, 'rascunho', false))}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-800 text-white hover:bg-gray-900"
                          title="Ouvir antes de salvar"
                        >
                          {playingId === 'rascunho' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        </button>
                        <span className="text-sm text-gray-800">
                          Pronto: <strong className="text-gray-900">{formatSeconds(draft.seconds)}</strong>. Ouça antes de salvar.
                        </span>
                      </div>
                      <input
                        type="text"
                        value={draftName}
                        onChange={(event) => setDraftName(event.target.value.slice(0, 60))}
                        placeholder="Nome do áudio (ex.: Apresentação)"
                        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveDraft()}
                          disabled={saving}
                          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />} Salvar áudio
                        </button>
                        <button type="button" onClick={discardDraft} disabled={saving} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-800 hover:bg-gray-50">
                          Descartar
                        </button>
                      </div>
                    </div>
                  ) : preparing ? (
                    <p className="mt-2 flex items-center gap-2 text-sm text-gray-700">
                      <Loader2 className="h-4 w-4 animate-spin" /> Preparando o áudio...
                    </p>
                  ) : recording ? (
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-red-700">
                        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" /> Gravando {formatSeconds(recordSeconds)}
                      </span>
                      <button type="button" onClick={handleStopRecording} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700">
                        <Square className="h-4 w-4" /> Parar
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" onClick={() => void handleStartRecording()} className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-bold text-white hover:bg-black">
                        <Mic className="h-4 w-4" /> Gravar agora
                      </button>
                      <button type="button" onClick={() => fileInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-800 hover:bg-gray-50">
                        <Upload className="h-4 w-4" /> Enviar arquivo
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="audio/*,.ogg,.opus,.mp3,.m4a,.wav,.webm"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = '';
                          if (file) void prepareDraft(file);
                        }}
                      />
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* ── COLUNA 2: enviar ── */}
            <section className={`${card} flex flex-col`}>
              <h3 className={cardTitle}>3. Enviar áudio</h3>
              {!connected ? (
                <p className="mt-2 text-sm text-gray-600">Conecte o WhatsApp primeiro (passo 1).</p>
              ) : (
                <>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-gray-700">Conversas de agora</span>
                    <button type="button" onClick={() => void loadContacts()} className="rounded-lg p-1.5 text-gray-600 hover:bg-gray-100" title="Atualizar conversas">
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  </div>
                  {contacts.length === 0 ? (
                    <p className="mt-1 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600">
                      Ainda não chegou mensagem desde que o sistema ligou. Quando alguém chamar, aparece aqui. Você também pode digitar o número abaixo.
                    </p>
                  ) : (
                    <ul className="mt-1 max-h-60 space-y-1 overflow-y-auto overscroll-contain pr-1">
                      {contacts.map((contact) => {
                        const active = contact.key === selectedKey;
                        return (
                          <li key={contact.key}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedKey(active ? '' : contact.key);
                                setManualPhone('');
                              }}
                              className={`flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left ${active ? 'border-emerald-500 bg-emerald-50' : 'border-gray-200 bg-white hover:bg-gray-50'}`}
                            >
                              <span className={`mt-1 h-3 w-3 shrink-0 rounded-full border-2 ${active ? 'border-emerald-600 bg-emerald-600' : 'border-gray-400 bg-white'}`} />
                              <span className="min-w-0 flex-1">
                                <span className="flex items-baseline justify-between gap-2">
                                  <span className="truncate text-sm font-bold text-gray-900">{contact.name || formatPhone(contact.phone) || 'Sem nome'}</span>
                                  <span className="shrink-0 text-[11px] text-gray-500">{timeAgo(contact.lastAt, serverNow)}</span>
                                </span>
                                {contact.name && contact.phone ? <span className="block text-xs text-gray-600">{formatPhone(contact.phone)}</span> : null}
                                {contact.lastText ? (
                                  <span className="block truncate text-xs text-gray-600">
                                    {contact.lastFromMe ? 'Você: ' : ''}
                                    {contact.lastText}
                                  </span>
                                ) : null}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <label className="mt-3 block text-xs font-bold uppercase tracking-wide text-gray-700" htmlFor="afw-numero">
                    Ou digite o número (com DDD)
                  </label>
                  <input
                    id="afw-numero"
                    type="tel"
                    inputMode="numeric"
                    value={manualPhone}
                    onChange={(event) => {
                      setManualPhone(event.target.value.slice(0, 20));
                      if (event.target.value) setSelectedKey('');
                    }}
                    placeholder="(48) 99999-9999"
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400"
                  />

                  <div className="mt-3 text-xs font-bold uppercase tracking-wide text-gray-700">Qual áudio?</div>
                  {audios.length === 0 ? (
                    <p className="mt-1 text-sm text-gray-600">Salve um áudio no passo 2.</p>
                  ) : (
                    <div className="mt-1 flex flex-wrap gap-2">
                      {audios.map((row) => (
                        <button
                          key={row.id}
                          type="button"
                          disabled={!hasTarget || sending}
                          onClick={() => setPending(row)}
                          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50 ${pending?.id === row.id ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-gray-300 bg-white text-gray-900 hover:bg-gray-50'}`}
                          title={hasTarget ? `Enviar "${row.name}"` : 'Escolha uma conversa ou digite o número primeiro'}
                        >
                          <Mic className="h-4 w-4" /> {row.name}
                          <span className={`text-xs font-semibold ${pending?.id === row.id ? 'text-emerald-100' : 'text-gray-500'}`}>{formatSeconds(row.seconds)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {!hasTarget && audios.length > 0 ? <p className="mt-1 text-xs text-gray-600">Escolha uma conversa ou digite o número para liberar os áudios.</p> : null}

                  {pending && hasTarget ? (
                    <div ref={confirmRef} className="mt-3 rounded-xl border-2 border-emerald-500 bg-emerald-50 p-3">
                      <p className="text-sm text-gray-900">
                        Enviar <strong>"{pending.name}"</strong> para <strong>{targetLabel}</strong>?
                      </p>
                      <p className="mt-0.5 text-xs text-gray-700">O contato vê "gravando áudio..." por alguns segundos e recebe como áudio de voz.</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSend()}
                          disabled={sending}
                          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-70"
                        >
                          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                          {sending ? 'Enviando (gravando áudio...)' : 'Enviar agora'}
                        </button>
                        <button type="button" onClick={() => setPending(null)} disabled={sending} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-800 hover:bg-gray-50">
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
