// Grava mini vídeos da barbearia de apresentação (versão offline, dados de mentira)
// usando o Chrome que já está no computador. Não instala nada e não toca no site de verdade.
// Uso: node gravar.mjs <agenda|cliente|whatsapp|simples> <pasta de saída> [--so-olhar]
// Para gravar da página de apresentação do site (em vez da versão do tablet), aponte o endereço:
//   AF_GRAVAR_BASE=http://localhost:4191/apresentacao node demo-offline/gravar-mini-videos.mjs simples <pasta>
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = String(process.env.AF_GRAVAR_BASE || 'http://localhost:4175').replace(/\/+$/, '');
const qual = process.argv[2];
const saida = path.resolve(process.argv[3]);
const SO_OLHAR = process.argv.includes('--so-olhar');
const PORTA = { agenda: 9333, cliente: 9334, whatsapp: 9335, simples: 9336 }[qual];
if (!PORTA) throw new Error('Use: agenda | cliente | whatsapp | simples');
const perfil = path.join(saida, `perfil-${qual}-${Date.now()}`);
const quadros = path.join(saida, `quadros-${qual}`);
fs.rmSync(quadros, { recursive: true, force: true });
fs.mkdirSync(quadros, { recursive: true });

const L = 390;
const A = 844;

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORTA}`,
    `--user-data-dir=${perfil}`,
    `--window-size=${L},${A}`,
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    'about:blank',
  ],
  { stdio: 'ignore' }
);

const dorme = (ms) => new Promise((r) => setTimeout(r, ms));

async function enderecoDaAba() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORTA}/json/list`);
      const lista = await r.json();
      const aba = lista.find((x) => x.type === 'page');
      if (aba) return aba.webSocketDebuggerUrl;
    } catch {
      // ainda abrindo
    }
    await dorme(200);
  }
  throw new Error('O Chrome não respondeu');
}

const ws = new WebSocket(await enderecoDaAba());
await new Promise((ok, erro) => {
  ws.onopen = ok;
  ws.onerror = erro;
});
let seq = 0;
const espera = new Map();
const ouvintes = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && espera.has(m.id)) {
    const { ok, erro } = espera.get(m.id);
    espera.delete(m.id);
    if (m.error) erro(new Error(m.error.message));
    else ok(m.result);
  } else if (m.method) ouvintes.forEach((f) => f(m));
};
const cdp = (method, params = {}) =>
  new Promise((ok, erro) => {
    const id = ++seq;
    espera.set(id, { ok, erro });
    ws.send(JSON.stringify({ id, method, params }));
  });
const js = async (expr) => {
  const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

// ── Gravação: o Chrome manda um quadro a cada mudança na tela ──
const lista = [];
let gravando = false;
let n = 0;
ouvintes.push((m) => {
  if (m.method !== 'Page.screencastFrame') return;
  cdp('Page.screencastFrameAck', { sessionId: m.params.sessionId }).catch(() => {});
  if (!gravando) return;
  n += 1;
  const nome = `q${String(n).padStart(5, '0')}.jpg`;
  fs.writeFileSync(path.join(quadros, nome), Buffer.from(m.params.data, 'base64'));
  lista.push({ nome, t: m.params.metadata.timestamp });
});

// ── O que entra em toda página: esconde a faixa "Apresentação" e desenha o toque do dedo ──
const INJETAR = `(() => {
  const css = '#af-demo-offline{display:none!important}' +
    '#__toque{position:fixed;z-index:2147483647;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;' +
    'background:rgba(255,255,255,.30);border:2px solid rgba(255,255,255,.9);box-shadow:0 2px 14px rgba(0,0,0,.45);' +
    'pointer-events:none;opacity:0;transform:scale(.55)}' +
    '@keyframes __toque{0%{opacity:0;transform:scale(.55)}22%{opacity:1;transform:scale(1)}68%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(1.18)}}';
  const poe = () => {
    if (!document.head || !document.documentElement) return;
    if (!document.getElementById('__css_grava')) {
      const s = document.createElement('style'); s.id = '__css_grava'; s.textContent = css; document.head.appendChild(s);
    }
    if (!document.getElementById('__toque')) {
      const d = document.createElement('div'); d.id = '__toque'; document.documentElement.appendChild(d);
    }
  };
  document.addEventListener('DOMContentLoaded', poe);
  poe();
  window.__toque = (x, y, on) => {
    poe();
    const d = document.getElementById('__toque');
    if (!d) return;
    d.style.left = x + 'px'; d.style.top = y + 'px';
    // O toque some sozinho (animação): não depende de outra ordem chegar a tempo.
    d.style.animation = 'none';
    if (on) { void d.offsetWidth; d.style.animation = '__toque .7s ease-out forwards'; }
  };
  window.__botao = (texto) => [...document.querySelectorAll('button')].find((e) => e.offsetParent && e.innerText.replace(/\\s+/g, ' ').trim() === texto);
  window.__botaoQue = (re) => [...document.querySelectorAll('button')].find((e) => e.offsetParent && re.test(e.innerText.replace(/\\s+/g, ' ').trim()));
  window.__campo = (re) => [...document.querySelectorAll('input')].find((e) => e.offsetParent && re.test(e.placeholder || ''));
  // Na conversa estilo WhatsApp as opções antigas continuam na tela (apagadas): vale sempre a última, ainda ativa.
  window.__ultimo = (re) => [...document.querySelectorAll('button')].filter((e) => e.offsetParent && !e.disabled && re.test(e.innerText.replace(/\\s+/g, ' ').trim())).pop();
  window.__enviar = () => [...document.querySelectorAll('button')].filter((e) => e.offsetParent && !e.disabled && (e.innerText.trim() === 'Enviar' || e.getAttribute('aria-label') === 'Enviar')).pop();
})()`;

await cdp('Page.enable');
await cdp('Runtime.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: L, height: A, deviceScaleFactor: 2, mobile: true });
await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
// Na agenda offline a comanda mostra o dia anterior no fuso do Brasil (defeito só da demonstração); em UTC sai o dia certo.
await cdp('Emulation.setTimezoneOverride', { timezoneId: qual === 'agenda' ? 'UTC' : 'America/Sao_Paulo' });
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: INJETAR });
if (qual === 'simples') {
  const RELOGIO_SIMPLES = `(() => {
    const D = Date;
    const desloc = new D(2027, 11, 17, 8, 30, 0).getTime() - D.now();
    class F extends D {
      constructor(...a) { if (a.length === 0) super(D.now() + desloc); else super(...a); }
      static now() { return D.now() + desloc; }
    }
    window.Date = F;
  })()`;
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: RELOGIO_SIMPLES });
}
if (qual === 'whatsapp') {
  // A barbearia de apresentação tem a agenda presa na sexta 17/12/2027. A conversa lista os próximos
  // dias a partir de "hoje"; com o relógio da gravação em 15/12/2027 a lista mostra a própria sexta 17/12.
  const RELOGIO = `(() => {
    const D = Date;
    const desloc = new D(2027, 11, 15, 10, 20, 0).getTime() - D.now();
    class F extends D {
      constructor(...a) { if (a.length === 0) super(D.now() + desloc); else super(...a); }
      static now() { return D.now() + desloc; }
    }
    window.Date = F;
  })()`;
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: RELOGIO });
}

async function abrir(caminho) {
  await cdp('Page.navigate', { url: BASE + caminho });
  await dorme(1500);
}
async function aguarda(expr, limite = 15000, oQue = expr) {
  const t0 = Date.now();
  while (Date.now() - t0 < limite) {
    if (await js(`Boolean(${expr})`)) return;
    await dorme(120);
  }
  throw new Error('Não apareceu: ' + oQue);
}
async function centro(exprEl) {
  return js(`(async () => {
    const el = ${exprEl};
    if (!el) return null;
    const r0 = el.getBoundingClientRect();
    if (r0.top < 110 || r0.bottom > innerHeight - 40) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await new Promise((r) => setTimeout(r, 700));
    }
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
}
async function tocar(exprEl, { antes = 260, depois = 500 } = {}) {
  let p = null;
  for (let i = 0; i < 60 && !p; i++) {
    p = await centro(exprEl);
    if (!p) await dorme(150);
  }
  if (!p) throw new Error('Não achei para tocar: ' + exprEl);
  await js(`window.__toque(${p.x}, ${p.y}, true)`);
  await dorme(antes);
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await dorme(150 + depois);
}
async function digitar(texto, ms = 65) {
  for (const c of texto) {
    await cdp('Input.insertText', { text: c });
    await dorme(ms);
  }
}
async function rolarAte(y, ms) {
  await js(`new Promise((fim) => {
    const de = scrollY, para = Math.max(0, ${y}), t0 = performance.now();
    const passo = (t) => {
      const k = Math.min(1, (t - t0) / ${ms});
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      window.scrollTo(0, de + (para - de) * e);
      if (k < 1) requestAnimationFrame(passo); else fim();
    };
    requestAnimationFrame(passo);
  })`);
}
const topoDe = (exprEl) => js(`(() => { const el = ${exprEl}; return el ? Math.round(el.getBoundingClientRect().top + scrollY) : null; })()`);

async function comecarGravacao() {
  await cdp('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: L * 2, maxHeight: A * 2, everyNthFrame: 1 });
  await dorme(250);
  gravando = true;
  // Força um primeiro quadro.
  await js(`window.__toque(-100, -100, false)`);
}
async function pararGravacao() {
  gravando = false;
  const fim = Date.now() / 1000;
  await cdp('Page.stopScreencast').catch(() => {});
  return fim;
}

// ════════════ ROTEIROS ════════════
const textoEl = (re) => `[...document.querySelectorAll('h1,h2,h3,p,span,div')].find((e) => e.children.length <= 3 && ${re}.test((e.innerText || '').trim()))`;

async function roteiroAgenda() {
  await abrir('/dashboard/establishment');
  await aguarda(`document.body.innerText.includes('50 agendamentos')`, 25000, 'painel');
  await dorme(1800);

  const ySaudacao = await topoDe(textoEl('/^Ol\\u00e1, Barbearia Teste/'));
  const yColuna = await topoDe(`[...document.querySelectorAll('button')].find((e) => e.offsetParent && /Agendar cliente/.test(e.innerText))`);
  // Primeiro cartão "Em espera" (ainda não atendido) da primeira coluna.
  const achaEspera = `[...document.querySelectorAll('span,div')].filter((e) => e.children.length <= 2 && /^(\\u23f3\\s*)?Em espera$/.test((e.innerText || '').trim())).find((e) => { const r = e.getBoundingClientRect(); return r.left > 0 && r.left < innerWidth - 40; })`;
  const yEspera = await topoDe(achaEspera);
  if (SO_OLHAR) console.log(JSON.stringify({ ySaudacao, yColuna, yEspera }));

  await js(`window.scrollTo(0, ${Math.max(0, ySaudacao - 74)})`);
  await dorme(500);
  await comecarGravacao();
  await dorme(1200);
  await rolarAte(yColuna - 250, 1500);
  await dorme(700);
  await rolarAte(yEspera - 330, 2600);
  await dorme(500);

  // Abre a comanda do primeiro "Em espera" que está na tela.
  const achaDetalhes = `[...document.querySelectorAll('span,button')].filter((e) => e.children.length <= 2 && /^Detalhes/.test((e.innerText || '').trim())).find((e) => { const r = e.getBoundingClientRect(); return r.left > 0 && r.left < innerWidth - 30 && r.top > ${330 - 40} && r.top < innerHeight - 120; })`;
  await tocar(achaDetalhes, { depois: 300 });
  await aguarda(`window.__botao('CONCLU\\u00cdDO')`, 8000, 'comanda');
  const comanda = `[...document.querySelectorAll('.fixed')].filter((e) => /Valor base:/.test(e.innerText)).pop()`;
  if (SO_OLHAR) console.log(await js(`${comanda}.innerText.replace(/\\s+/g, ' ').slice(0, 330)`));
  await dorme(1500);
  await tocar(`window.__botao('CONCLU\\u00cdDO')`, { depois: 1300 });
  // Fecha a comanda no X para mostrar o cartão já como "Realizado".
  const fechar = `[...${comanda}.querySelectorAll('button')].find((b) => !b.innerText.trim() && b.getBoundingClientRect().top < 220)`;
  await aguarda(`!document.body.innerText.includes('marcado como CONCLU')`, 9000, 'aviso sumir');
  await dorme(250);
  await tocar(fechar, { depois: 400 });
  await dorme(2100);
  return pararGravacao();
}

async function roteiroCliente() {
  await abrir('/booking/8549');
  await aguarda(`window.__botaoQue && window.__botaoQue(/RESERVAR HOR/)`, 25000, 'página de agendamento');
  await dorme(1500);
  await js(`window.scrollTo(0, 0)`);
  await comecarGravacao();
  await dorme(1300);

  await tocar(`window.__botaoQue(/RESERVAR HOR/)`, { depois: 300 });
  await aguarda(`window.__campo(/nome/i)`, 8000, 'pergunta do nome');
  await dorme(900);
  await tocar(`window.__campo(/nome/i)`, { depois: 250 });
  await digitar('Pedro Henrique');
  await dorme(250);
  await tocar(`window.__botao('Enviar')`, { depois: 200 });

  await aguarda(`window.__campo(/telefone/i)`, 8000, 'pergunta do telefone');
  await dorme(700);
  await tocar(`window.__campo(/telefone/i)`, { depois: 250 });
  await digitar('21999990000', 55);
  await dorme(250);
  await tocar(`window.__botao('Enviar')`, { depois: 200 });

  await aguarda(`window.__botao('Thiago Santos')`, 8000, 'lista de barbeiros');
  await dorme(900);
  await tocar(`window.__botao('Thiago Santos')`, { depois: 200 });

  await aguarda(`window.__botaoQue(/^Corte Degrad/)`, 8000, 'lista de serviços');
  await dorme(900);
  await tocar(`window.__botaoQue(/^Corte Degrad/)`, { depois: 450 });
  await tocar(`window.__botao('Pr\\u00f3ximo')`, { depois: 200 });

  await aguarda(`window.__botao('16:00')`, 8000, 'horários');
  await dorme(1000);
  await tocar(`window.__botao('16:00')`, { depois: 200 });

  await aguarda(`window.__botaoQue(/Confirmar Agendamento/)`, 8000, 'resumo');
  await dorme(1300);
  await tocar(`window.__botaoQue(/PAGAR NO LOC/)`, { depois: 500 });
  await tocar(`window.__botaoQue(/Confirmar Agendamento/)`, { depois: 200 });

  await aguarda(`document.body.innerText.includes('conclu\\u00eddo com sucesso')`, 10000, 'tela final');
  await dorme(2600);
  if (SO_OLHAR) console.log(await js(`document.body.innerText.replace(/\\s+/g, ' ').slice(-420)`));
  return pararGravacao();
}

async function roteiroWhatsapp() {
  await abrir('/booking/8549/chat');
  await aguarda(`window.__ultimo && window.__ultimo(/Fazer um agendamento/)`, 25000, 'conversa');
  await dorme(1500);
  await comecarGravacao();
  await dorme(1400);

  await tocar(`window.__ultimo(/Fazer um agendamento/)`, { depois: 200 });
  await aguarda(`window.__campo(/nome/i)`, 10000, 'pergunta do nome');
  await dorme(700);
  await tocar(`window.__campo(/nome/i)`, { depois: 200 });
  await digitar('Pedro Henrique');
  await dorme(250);
  await tocar(`window.__enviar()`, { depois: 200 });

  await aguarda(`window.__campo(/DDD/i)`, 10000, 'pergunta do WhatsApp');
  await dorme(700);
  await tocar(`window.__campo(/DDD/i)`, { depois: 200 });
  await digitar('21999990000', 55);
  await dorme(250);
  await tocar(`window.__enviar()`, { depois: 200 });

  await aguarda(`window.__ultimo(/^Thiago Santos/)`, 10000, 'lista de barbeiros');
  await dorme(900);
  await tocar(`window.__ultimo(/^Thiago Santos/)`, { depois: 200 });

  await aguarda(`window.__ultimo(/^Corte Degrad/)`, 10000, 'lista de serviços');
  await dorme(900);
  await tocar(`window.__ultimo(/^Corte Degrad/)`, { depois: 400 });
  await tocar(`window.__ultimo(/^Continuar/)`, { depois: 200 });

  await aguarda(`window.__ultimo(/^Sex 17\\/12/)`, 10000, 'lista de dias');
  await dorme(900);
  await tocar(`window.__ultimo(/^Sex 17\\/12/)`, { depois: 200 });

  await aguarda(`window.__ultimo(/^16:00$/)`, 12000, 'horários');
  await dorme(900);
  await tocar(`window.__ultimo(/^16:00$/)`, { depois: 200 });

  await aguarda(`window.__ultimo(/^Confirmar/)`, 10000, 'resumo');
  await dorme(1400);
  await tocar(`window.__ultimo(/^Confirmar/)`, { depois: 200 });

  await aguarda(`document.body.innerText.includes('Agendamento confirmado')`, 12000, 'confirmação');
  await dorme(2800);
  if (SO_OLHAR) console.log(await js(`document.body.innerText.replace(/\\s+/g, ' ').slice(-330)`));
  return pararGravacao();
}

async function roteiroSimples() {
  await abrir('/booking/8549/af');
  await aguarda(`window.__botaoQue && window.__botaoQue(/^Come\\u00e7ar agendamento/)`, 25000, 'página simples');
  await dorme(1500);
  await js(`window.scrollTo(0, 0)`);
  await comecarGravacao();
  await dorme(1400);
  await tocar(`window.__botaoQue(/^Come\\u00e7ar agendamento/)`, { depois: 300 });

  const campoVisivel = `[...document.querySelectorAll('input')].find((e) => e.offsetParent && e.type !== 'checkbox' && e.type !== 'radio' && !e.disabled)`;
  await aguarda(campoVisivel, 8000, 'campo do nome');
  await dorme(800);
  await tocar(campoVisivel, { depois: 250 });
  await digitar('Pedro Henrique');
  await dorme(300);
  await tocar(`window.__botaoQue(/^Pr\\u00f3ximo/)`, { depois: 300 });

  await aguarda(`/Passo 2/.test(document.body.innerText)`, 8000, 'passo do telefone');
  await dorme(700);
  await tocar(campoVisivel, { depois: 250 });
  await digitar('21999990000', 55);
  await dorme(300);
  await tocar(`window.__botaoQue(/^Pr\\u00f3ximo/)`, { depois: 300 });

  await aguarda(`window.__botaoQue(/^Thiago Santos/)`, 8000, 'profissionais');
  await dorme(900);
  await tocar(`window.__botaoQue(/^Thiago Santos/)`, { depois: 300 });

  await aguarda(`window.__botaoQue(/^Corte Degrad/)`, 8000, 'serviços');
  await dorme(900);
  await tocar(`window.__botaoQue(/^Corte Degrad/)`, { depois: 450 });
  await tocar(`window.__botaoQue(/^Continuar/)`, { depois: 300 });

  await aguarda(`window.__botaoQue(/^Hoje/)`, 8000, 'dias');
  await dorme(900);
  await tocar(`window.__botaoQue(/^Hoje/)`, { depois: 300 });
  // Na página simples quase tudo aparece RESERVADO; 12:00 é um dos horários livres da barbearia de mentira.
  await aguarda(`window.__botao('12:00')`, 10000, 'horários');
  await dorme(1100);
  await tocar(`window.__botao('12:00')`, { depois: 400 });
  await tocar(`window.__botaoQue(/^Confirmar hor/)`, { depois: 300 });

  await aguarda(`window.__botao('Confirmar agendamento')`, 8000, 'resumo');
  await dorme(1400);
  await tocar(`window.__botao('Confirmar agendamento')`, { depois: 300 });
  await aguarda(`document.body.innerText.includes('Agendamento confirmado!')`, 12000, 'confirmação');
  await dorme(2800);
  if (SO_OLHAR) console.log(await js(`document.body.innerText.replace(/\\s+/g, ' ').slice(-330)`));
  return pararGravacao();
}
let codigo = 0;
try {
  const roteiros = { agenda: roteiroAgenda, cliente: roteiroCliente, whatsapp: roteiroWhatsapp, simples: roteiroSimples };
  const fim = await roteiros[qual]();
  // Lista para o ffmpeg: cada quadro fica na tela até o próximo chegar.
  const linhas = [];
  lista.forEach((q, i) => {
    const prox = i + 1 < lista.length ? lista[i + 1].t : fim;
    const dur = Math.max(0.001, prox - q.t);
    linhas.push(`file '${path.join(quadros, q.nome).split(path.sep).join('/')}'`, `duration ${dur.toFixed(4)}`);
  });
  if (lista.length) linhas.push(`file '${path.join(quadros, lista[lista.length - 1].nome).split(path.sep).join('/')}'`);
  fs.writeFileSync(path.join(saida, `lista-${qual}.txt`), linhas.join('\n') + '\n');
  const total = lista.length ? fim - lista[0].t : 0;
  console.log(`quadros: ${lista.length} | duração: ${total.toFixed(1)}s`);
} catch (e) {
  codigo = 1;
  console.error('ERRO:', e.message);
  try {
    const foto = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
    fs.writeFileSync(path.join(saida, `erro-${qual}.jpg`), Buffer.from(foto.data, 'base64'));
  } catch {
    // sem foto
  }
} finally {
  try {
    await cdp('Browser.close');
  } catch {
    // já fechou
  }
  await dorme(600);
  try {
    chrome.kill();
  } catch {
    // já fechou
  }
  // O perfil temporário não é mais necessário.
  await dorme(400);
  try {
    fs.rmSync(perfil, { recursive: true, force: true });
  } catch {
    // o Windows às vezes segura o arquivo por um instante
  }
}
// spawnSync fica importado para uso futuro (montagem do vídeo é feita pelo ffmpeg, à parte).
void spawnSync;
process.exit(codigo);
