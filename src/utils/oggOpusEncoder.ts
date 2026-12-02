/**
 * Transforma qualquer áudio (gravação do microfone, mp3, m4a, ogg...) no formato do
 * ÁUDIO DE VOZ do WhatsApp: OGG com codec Opus, mono, 48 kHz.
 *
 * Por que aqui, no navegador: o áudio é preparado UMA vez, na hora de salvar no painel
 * admin. O servidor do WhatsApp só guarda e envia o arquivo pronto — não precisa de
 * programa de conversão nem gasta memória com isso.
 *
 * Como funciona:
 *   1. o navegador decodifica o arquivo (AudioContext);
 *   2. passa para mono 48 kHz (OfflineAudioContext);
 *   3. o codificador do próprio navegador gera os pacotes Opus (WebCodecs AudioEncoder);
 *   4. este arquivo embala os pacotes no formato OGG (páginas "OggS" com conferência CRC).
 *
 * Precisa de Chrome/Edge (computador ou Android). Em navegador sem o codificador, avisa
 * com um erro claro em vez de salvar um áudio que o WhatsApp não tocaria como voz.
 */

export type OggOpusResult = {
  /** Arquivo OGG/Opus pronto para o WhatsApp. */
  blob: Blob;
  /** Duração em segundos (arredondada, mínimo 1). */
  seconds: number;
  /** 64 valores de 0 a 100: o desenho das "ondinhas" do áudio de voz. */
  waveform: Uint8Array;
};

const SAMPLE_RATE = 48000;
const BITRATE = 32000;
const MAX_SECONDS = 8 * 60;
const MIN_SECONDS = 0.4;
const PACKETS_PER_PAGE = 50; // ~1 segundo por página
const DEFAULT_PRE_SKIP = 312;

export const podeCodificarAudioDeVoz = (): boolean =>
  typeof window !== 'undefined' &&
  typeof (window as any).AudioEncoder === 'function' &&
  typeof (window as any).AudioData === 'function' &&
  typeof (window as any).OfflineAudioContext === 'function';

// ── CRC do OGG (polinômio 0x04C11DB7, sem inversão) ──────────────────────────────────
let crcTable: Uint32Array | null = null;
function oggCrc(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let r = i << 24;
      for (let j = 0; j < 8; j += 1) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
      crcTable[i] = r >>> 0;
    }
  }
  let crc = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = ((crc << 8) ^ crcTable[((crc >>> 24) ^ bytes[i]) & 0xff]) >>> 0;
  }
  return crc >>> 0;
}

/** Uma página OGG com pacotes inteiros (cada pacote Opus de voz cabe folgado numa página). */
function oggPage(packets: Uint8Array[], opts: { serial: number; sequence: number; granule: number; first?: boolean; last?: boolean }): Uint8Array {
  const lacing: number[] = [];
  let bodySize = 0;
  for (const packet of packets) {
    let n = packet.length;
    bodySize += n;
    while (n >= 255) {
      lacing.push(255);
      n -= 255;
    }
    lacing.push(n);
  }
  if (lacing.length > 255) throw new Error('Página OGG com pacotes demais.');

  const page = new Uint8Array(27 + lacing.length + bodySize);
  const view = new DataView(page.buffer);
  page.set([0x4f, 0x67, 0x67, 0x53], 0); // "OggS"
  page[4] = 0; // versão
  page[5] = (opts.first ? 0x02 : 0) | (opts.last ? 0x04 : 0);
  // posição (64 bits, do menor para o maior byte)
  view.setUint32(6, opts.granule >>> 0, true);
  view.setUint32(10, Math.floor(opts.granule / 0x100000000) >>> 0, true);
  view.setUint32(14, opts.serial >>> 0, true);
  view.setUint32(18, opts.sequence >>> 0, true);
  view.setUint32(22, 0, true); // CRC entra depois
  page[26] = lacing.length;
  page.set(lacing, 27);
  let offset = 27 + lacing.length;
  for (const packet of packets) {
    page.set(packet, offset);
    offset += packet.length;
  }
  view.setUint32(22, oggCrc(page), true);
  return page;
}

function opusHead(preSkip: number): Uint8Array {
  const head = new Uint8Array(19);
  const view = new DataView(head.buffer);
  head.set([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64], 0); // "OpusHead"
  head[8] = 1; // versão
  head[9] = 1; // canais (mono)
  view.setUint16(10, preSkip, true);
  view.setUint32(12, SAMPLE_RATE, true);
  view.setInt16(16, 0, true); // ganho
  head[18] = 0; // mapeamento simples
  return head;
}

function opusTags(): Uint8Array {
  const vendor = new TextEncoder().encode('AgendeiFacil');
  const tags = new Uint8Array(8 + 4 + vendor.length + 4);
  const view = new DataView(tags.buffer);
  tags.set([0x4f, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73], 0); // "OpusTags"
  view.setUint32(8, vendor.length, true);
  tags.set(vendor, 12);
  view.setUint32(12 + vendor.length, 0, true); // nenhum comentário
  return tags;
}

/** Quantas amostras (a 48 kHz) um pacote Opus carrega, lendo o primeiro byte dele. */
function opusPacketSamples(packet: Uint8Array): number {
  if (!packet.length) return 0;
  const toc = packet[0];
  const config = toc >> 3;
  let frame: number;
  if (config < 12) frame = [480, 960, 1920, 2880][config & 3];
  else if (config < 16) frame = [480, 960][config & 1];
  else frame = [120, 240, 480, 960][config & 3];
  const code = toc & 3;
  const frames = code === 0 ? 1 : code === 3 ? (packet.length > 1 ? packet[1] & 0x3f : 1) : 2;
  return frame * frames;
}

function waveformOf(pcm: Float32Array): Uint8Array {
  const points = 64;
  const block = Math.max(1, Math.floor(pcm.length / points));
  const values: number[] = [];
  for (let i = 0; i < points; i += 1) {
    const start = block * i;
    let sum = 0;
    let count = 0;
    for (let j = start; j < start + block && j < pcm.length; j += 1) {
      sum += Math.abs(pcm[j]);
      count += 1;
    }
    values.push(count ? sum / count : 0);
  }
  const max = Math.max(...values, 1e-6);
  return Uint8Array.from(values.map((v) => Math.max(0, Math.min(100, Math.floor((v / max) * 100)))));
}

async function decodeToMono48k(input: Blob | ArrayBuffer): Promise<Float32Array> {
  const bytes = input instanceof Blob ? await input.arrayBuffer() : input;
  const Ctx: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) throw new Error('Este navegador não consegue ler áudio. Use o Chrome.');
  const ctx = new Ctx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(bytes.slice(0));
  } catch {
    throw new Error('Não consegui ler este áudio. Tente outro arquivo (mp3, m4a, ogg ou wav) ou grave de novo.');
  } finally {
    void ctx.close().catch(() => {});
  }
  if (!decoded.duration || decoded.duration < MIN_SECONDS) throw new Error('Áudio curto demais.');
  if (decoded.duration > MAX_SECONDS) throw new Error('Áudio comprido demais (máximo 8 minutos).');

  const frames = Math.max(1, Math.ceil(decoded.duration * SAMPLE_RATE));
  const offline = new OfflineAudioContext(1, frames, SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0).slice();
}

async function encodeOpusPackets(pcm: Float32Array): Promise<{ packets: Uint8Array[]; samples: number[]; preSkip: number }> {
  const AudioEncoderCtor = (window as any).AudioEncoder;
  const AudioDataCtor = (window as any).AudioData;
  const packets: Uint8Array[] = [];
  const samples: number[] = [];
  let preSkip = DEFAULT_PRE_SKIP;
  let failure: unknown = null;

  const encoder = new AudioEncoderCtor({
    output: (chunk: any, meta: any) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push(data);
      const fromDuration = chunk.duration ? Math.round((Number(chunk.duration) * SAMPLE_RATE) / 1_000_000) : 0;
      samples.push(fromDuration > 0 ? fromDuration : opusPacketSamples(data));
      // O navegador informa o cabeçalho Opus dele (com o "pre-skip" certo) junto do primeiro pacote.
      const description = meta?.decoderConfig?.description;
      if (description) {
        const head = new Uint8Array(description instanceof ArrayBuffer ? description : description.buffer);
        if (head.length >= 12 && String.fromCharCode(...head.subarray(0, 8)) === 'OpusHead') {
          preSkip = head[10] | (head[11] << 8);
        }
      }
    },
    error: (error: unknown) => {
      failure = error;
    },
  });

  const base = { codec: 'opus', sampleRate: SAMPLE_RATE, numberOfChannels: 1, bitrate: BITRATE };
  try {
    encoder.configure({ ...base, opus: { application: 'voip' } });
  } catch {
    encoder.configure(base);
  }

  const step = SAMPLE_RATE; // 1 segundo por vez
  for (let offset = 0; offset < pcm.length; offset += step) {
    if (failure) break;
    const slice = pcm.subarray(offset, Math.min(pcm.length, offset + step));
    const frame = new AudioDataCtor({
      format: 'f32-planar',
      sampleRate: SAMPLE_RATE,
      numberOfFrames: slice.length,
      numberOfChannels: 1,
      timestamp: Math.round((offset / SAMPLE_RATE) * 1_000_000),
      data: slice,
    });
    encoder.encode(frame);
    frame.close();
  }
  await encoder.flush();
  try {
    encoder.close();
  } catch {
    // já fechado
  }
  if (failure) throw new Error('O navegador não conseguiu preparar o áudio. Tente de novo.');
  if (!packets.length) throw new Error('O áudio saiu vazio. Tente de novo.');
  return { packets, samples, preSkip };
}

/** Converte um áudio qualquer em áudio de voz do WhatsApp (OGG/Opus). */
export async function encodeToOggOpus(input: Blob | ArrayBuffer): Promise<OggOpusResult> {
  if (!podeCodificarAudioDeVoz()) {
    throw new Error('Este navegador não prepara áudio de voz. Use o Google Chrome (computador ou Android).');
  }
  const pcm = await decodeToMono48k(input);
  const { packets, samples, preSkip } = await encodeOpusPackets(pcm);

  const serial = Math.floor(Math.random() * 0xffffffff) >>> 0;
  const pages: Uint8Array[] = [];
  let sequence = 0;
  pages.push(oggPage([opusHead(preSkip)], { serial, sequence: sequence++, granule: 0, first: true }));
  pages.push(oggPage([opusTags()], { serial, sequence: sequence++, granule: 0 }));

  // A posição final desconta o enchimento do último pacote: o áudio termina onde a gravação termina.
  const endGranule = preSkip + pcm.length;
  let granule = 0;
  for (let i = 0; i < packets.length; i += PACKETS_PER_PAGE) {
    const group = packets.slice(i, i + PACKETS_PER_PAGE);
    for (let j = i; j < i + group.length; j += 1) granule += samples[j];
    const last = i + PACKETS_PER_PAGE >= packets.length;
    const pageGranule = last ? Math.max(Math.min(granule, endGranule), granule - samples[i + group.length - 1] + 1) : granule;
    pages.push(oggPage(group, { serial, sequence: sequence++, granule: pageGranule, last }));
  }

  return {
    blob: new Blob(pages, { type: 'audio/ogg; codecs=opus' }),
    seconds: Math.max(1, Math.round(pcm.length / SAMPLE_RATE)),
    waveform: waveformOf(pcm),
  };
}
