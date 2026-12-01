// ════════════════════════════════════════════════════════════════════════
// PÁGINA DE APRESENTAÇÃO — volta para o WhatsApp.
//
// O visitante chega pela conversa do WhatsApp (anúncio) e não pode "sumir"
// dentro da demonstração. Por isso:
//   • um botãozinho verde fica sempre à mão (encolhe sozinho para não
//     atrapalhar e fica atrás das janelas do sistema);
//   • de tempos em tempos aparece um convite no meio da tela, com cara de
//     mensagem: "Tá gostando? Continuar vendo / Voltar para o WhatsApp"
//     (no painel mais cedo; nas páginas de agendamento bem mais espaçado);
//   • ao terminar um agendamento de teste aparece o mesmo convite.
// O WhatsApp abre já com a mensagem escrita, para a conversa continuar.
//
// Número padrão do Agendei Fácil (comercial e suporte), definido pelo Lucas
// em 01/12/2026: (48) 99126-5320.
// ════════════════════════════════════════════════════════════════════════
const ZAP = '5548991265320';

// Ritmo dos convites por tempo, em SEGUNDOS de espera antes de cada um (pedidos do Lucas).
// A espera seguinte só começa a contar depois que o visitante toca em "Continuar vendo".
// Acabou a lista, não aparece mais nesta visita.
//   • Painel (sistema por dentro): o primeiro logo, depois de minuto em minuto.
//   • Páginas de agendamento: bem mais espaçado, para não ficar chato:
//     1 min, depois 1 min e meio, depois 2 min e meio, depois 4 min...
const RITMO = {
  painel: [25, 60, 60, 60, 60, 60],
  paginas: [60, 90, 150, 240, 360, 480],
};
const ESPERA_DEPOIS_DE_AGENDAR_MS = 3500;

const AP = (typeof window !== 'undefined' && window.__AF_APRESENTACAO__) || null;
const caminho = () => (window.__afLoc ? window.__afLoc.pathname : window.location.pathname);
// 'painel' = sistema por dentro; 'paginas' = páginas de agendamento do cliente.
export const ondeEstou = () => (/^\/dashboard/.test(caminho()) ? 'painel' : 'paginas');

// De onde o visitante veio: pela conversa do WhatsApp (link) ou pelos botões da página inicial do site.
let origemGuardada = null;
export function origem() {
  if (origemGuardada) return origemGuardada;
  try { const o = localStorage.getItem('__ap_origem'); if (o === 'site' || o === 'zap') { origemGuardada = o; return o; } } catch { /* segue */ }
  let o = 'zap';
  try {
    const r = document.referrer ? new URL(document.referrer) : null;
    const base = AP ? AP.base : '';
    if (r && r.origin === window.location.origin && !(r.pathname === base || r.pathname.startsWith(`${base}/`))) o = 'site';
  } catch { /* fica como WhatsApp */ }
  try { localStorage.setItem('__ap_origem', o); } catch { /* ignora */ }
  origemGuardada = o;
  return o;
}

const MENSAGENS = {
  painel: {
    zap: 'Vi o sistema por dentro. Agora quero ver a página de agendamento, como o meu cliente agendaria comigo.',
    site: 'Vi o sistema por dentro pelo site e quero saber mais.',
  },
  paginas: {
    zap: 'Vi as páginas de agendamento e gostei. Quero saber como colocar na minha barbearia.',
    site: 'Vi as páginas de agendamento pelo site e quero saber mais.',
  },
};
export const enderecoDoZap = (onde = ondeEstou()) => `https://wa.me/${ZAP}?text=${encodeURIComponent(MENSAGENS[onde][origem()])}`;
export const rotuloDoZap = () => (origem() === 'site' ? 'Falar no WhatsApp' : 'Voltar para o WhatsApp');

const TEXTOS = {
  tempo: {
    painel: { titulo: 'Tá gostando do sistema? 😄', zap: 'Pode continuar mexendo à vontade. Quando quiser, é só voltar para o WhatsApp que a gente continua de lá.', site: 'Pode continuar mexendo à vontade. Quando quiser, chama a gente no WhatsApp.' },
    paginas: { titulo: 'Tá gostando das páginas? 😄', zap: 'É assim que o seu cliente vai agendar com você. Quando quiser, é só voltar para o WhatsApp.', site: 'É assim que o seu cliente vai agendar com você. Quando quiser, chama a gente no WhatsApp.' },
  },
  agendou: {
    titulo: 'Agendamento feito! 🎉',
    zap: 'Viu como é fácil? É assim que o seu cliente agenda com você. Quer voltar para o WhatsApp ou continuar vendo?',
    site: 'Viu como é fácil? É assim que o seu cliente agenda com você. Quer falar com a gente no WhatsApp ou continuar vendo?',
  },
};

const ESTILO = `
#af-ap-zap { position: fixed; right: 12px; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); z-index: 45; display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 14px 0 11px; border-radius: 999px; background: #25d366; color: #06301a; text-decoration: none; font: 800 13.5px/1 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; box-shadow: 0 10px 26px rgba(0,0,0,.45), 0 0 0 1px rgba(255,255,255,.18) inset; transition: padding .35s ease, gap .35s ease, transform .15s ease; -webkit-tap-highlight-color: transparent; }
#af-ap-zap:active { transform: scale(.96); }
#af-ap-zap svg { flex: 0 0 auto; width: 24px; height: 24px; fill: #ffffff; }
#af-ap-zap span { display: block; max-width: 190px; overflow: hidden; white-space: nowrap; color: #06301a; transition: max-width .35s ease, opacity .25s ease; }
#af-ap-zap.af-ap-encolhido { gap: 0; padding: 0 11px; }
#af-ap-zap.af-ap-encolhido span { max-width: 0; opacity: 0; }
#af-ap-convite { position: fixed; inset: 0; z-index: 2147483550; display: flex; align-items: center; justify-content: center; padding: 18px; background: rgba(0,0,0,.6); animation: afApConviteFundo .2s ease-out; }
#af-ap-convite .c-cartao { width: 100%; max-width: 380px; background: #ffffff; color: #111b21; border-radius: 22px; padding: 14px 14px 13px; box-shadow: 0 22px 60px rgba(0,0,0,.55), 0 0 0 1px rgba(0,0,0,.06); font: 500 14.5px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; animation: afApConvite .32s cubic-bezier(.2,.9,.3,1.2); }
#af-ap-convite .c-topo { display: flex; align-items: center; gap: 10px; margin: 0 0 9px; }
#af-ap-convite .c-avatar { position: relative; flex: 0 0 auto; width: 44px; height: 44px; }
#af-ap-convite .c-avatar img { display: block; width: 44px; height: 44px; border-radius: 999px; object-fit: cover; background: #0b0b0c; }
#af-ap-convite .c-selo { position: absolute; right: -3px; bottom: -3px; width: 20px; height: 20px; border-radius: 999px; background: #25d366; border: 2px solid #ffffff; display: flex; align-items: center; justify-content: center; }
#af-ap-convite .c-selo svg { width: 11px; height: 11px; fill: #ffffff; }
#af-ap-convite .c-quem { flex: 1 1 auto; min-width: 0; }
#af-ap-convite .c-quem b { display: block; font-size: 14.5px; font-weight: 800; color: #111b21; line-height: 1.2; }
#af-ap-convite .c-quem small { display: flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 600; color: #1fa855; line-height: 1.3; }
#af-ap-convite .c-quem small i { display: block; width: 7px; height: 7px; border-radius: 999px; background: #25d366; }
#af-ap-convite .c-x { flex: 0 0 auto; width: 34px; height: 34px; border: 0; border-radius: 999px; background: #f0f2f5; color: #54656f; font: 700 18px/1 system-ui,Arial,sans-serif; cursor: pointer; }
#af-ap-convite .c-balao { background: #e7ffdb; border-radius: 4px 16px 16px 16px; padding: 10px 12px; margin: 0 0 11px; }
#af-ap-convite .c-titulo { font-size: 16.5px; font-weight: 900; color: #111b21; margin: 0 0 3px; line-height: 1.25; }
#af-ap-convite .c-texto { font-size: 14px; color: #3b4a54; margin: 0; }
#af-ap-convite .c-botoes { display: grid; grid-template-columns: 1fr 1.25fr; gap: 8px; }
#af-ap-convite .c-continuar { border: 1.5px solid #d1d7db; border-radius: 13px; background: #ffffff; color: #111b21; font: 800 14px/1.15 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; padding: 12px 8px; cursor: pointer; }
#af-ap-convite .c-voltar { display: flex; align-items: center; justify-content: center; gap: 7px; border-radius: 13px; background: #25d366; color: #06301a; text-decoration: none; font: 900 14px/1.15 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; padding: 12px 8px; text-align: center; }
#af-ap-convite .c-voltar svg { flex: 0 0 auto; width: 19px; height: 19px; fill: #ffffff; }
@keyframes afApConvite { from { opacity: 0; transform: scale(.9); } to { opacity: 1; transform: scale(1); } }
@keyframes afApConviteFundo { from { background: rgba(0,0,0,0); } to { background: rgba(0,0,0,.6); } }
@media (max-width: 349px) { #af-ap-convite .c-botoes { grid-template-columns: 1fr; } }
`;

const DESENHO_DO_ZAP = 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z';
export function iconeDoZap() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', DESENHO_DO_ZAP);
  svg.appendChild(p);
  return svg;
}

function criar(tag, attrs, filhos) {
  const el = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => { if (k === 'text') el.textContent = v; else el.setAttribute(k, v); });
  (filhos || []).forEach((f) => el.appendChild(f));
  return el;
}
function estilo() {
  if (document.getElementById('af-ap-zap-estilo')) return;
  const s = criar('style', { id: 'af-ap-zap-estilo' });
  s.textContent = ESTILO;
  document.head.appendChild(s);
}
// Link para o WhatsApp (abre em outra aba para a demonstração continuar aberta).
// data-af-livre = a trava de "links de fora" da apresentação deixa este passar.
export function linkDoZap(classe, onde) {
  return criar('a', { class: classe, href: enderecoDoZap(onde), target: '_blank', rel: 'noopener', 'data-af-livre': '1' });
}

// ── Botãozinho sempre à mão ───────────────────────────────────────────────
let relogioDoBotao = null;
function abrirBotao(ms) {
  const b = document.getElementById('af-ap-zap');
  if (!b) return;
  b.classList.remove('af-ap-encolhido');
  window.clearTimeout(relogioDoBotao);
  relogioDoBotao = window.setTimeout(() => b.classList.add('af-ap-encolhido'), ms);
}
export function montarBotaoDoZap(lugar) {
  estilo();
  if (document.getElementById('af-ap-zap')) return;
  const b = linkDoZap('', ondeEstou());
  b.id = 'af-ap-zap';
  b.setAttribute('aria-label', rotuloDoZap());
  b.appendChild(iconeDoZap());
  b.appendChild(criar('span', { text: rotuloDoZap() }));
  (lugar || document.body).appendChild(b);
  abrirBotao(9000); // aparece com o nome e depois encolhe para só o desenho
}

// ── Convite (aparece no MEIO da tela, com cara de mensagem — pedido do Lucas) ──
let ritmo = null; // esperas desta tela (lista de RITMO); null = sem convite por tempo
let convitesPorTempo = 0; // quantos convites por tempo já apareceram nesta visita
let relogioDoConvite = null;
let acimaDeQuem = null; // função que diz se há outra coisa na tela (boas-vindas etc.)

function digitando() {
  const ehCampo = (el) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
  let ativo = document.activeElement;
  if (ativo && ativo.tagName === 'IFRAME') { try { ativo = ativo.contentDocument.activeElement; } catch { ativo = null; } }
  return ehCampo(ativo);
}
function fecharConvite() {
  const c = document.getElementById('af-ap-convite');
  if (c) c.remove();
}
// Sem número: usa a próxima espera do ritmo. Com número: tenta de novo daqui a pouco (estava ocupado).
function marcarProximo(msDeNovaTentativa) {
  window.clearTimeout(relogioDoConvite);
  if (!ritmo) return;
  let ms = msDeNovaTentativa;
  if (ms == null) {
    if (convitesPorTempo >= ritmo.length) return;
    ms = ritmo[convitesPorTempo] * 1000;
  }
  relogioDoConvite = window.setTimeout(tentarConvite, ms);
}
function tentarConvite() {
  if (document.hidden || digitando() || document.getElementById('af-ap-convite') || (acimaDeQuem && acimaDeQuem())) { marcarProximo(4000); return; }
  mostrarConvite('tempo');
}
export function mostrarConvite(tipo) {
  estilo();
  fecharConvite();
  const onde = ondeEstou();
  const de = origem();
  const t = tipo === 'agendou' ? TEXTOS.agendou : TEXTOS.tempo[onde];
  if (tipo !== 'agendou') convitesPorTempo += 1;

  const fechar = () => { fecharConvite(); abrirBotao(5000); marcarProximo(); };
  const x = criar('button', { type: 'button', class: 'c-x', 'aria-label': 'Continuar vendo', text: '×' });
  const continuar = criar('button', { type: 'button', class: 'c-continuar', text: 'Continuar vendo' });
  const voltar = linkDoZap('c-voltar', tipo === 'agendou' ? 'paginas' : onde);
  voltar.appendChild(iconeDoZap());
  voltar.appendChild(criar('span', { text: rotuloDoZap() }));
  x.addEventListener('click', fechar);
  continuar.addEventListener('click', fechar);
  voltar.addEventListener('click', () => window.setTimeout(fechar, 300));

  const selo = criar('span', { class: 'c-selo' }, [iconeDoZap()]);
  const cartao = criar('div', { class: 'c-cartao', role: 'dialog', 'aria-label': t.titulo }, [
    criar('div', { class: 'c-topo' }, [
      criar('div', { class: 'c-avatar' }, [criar('img', { src: '/novo-icone.png', alt: '' }), selo]),
      criar('div', { class: 'c-quem' }, [criar('b', { text: 'Agendei Fácil' }), criar('small', {}, [criar('i'), criar('span', { text: 'online agora' })])]),
      x,
    ]),
    criar('div', { class: 'c-balao' }, [criar('p', { class: 'c-titulo', text: t.titulo }), criar('p', { class: 'c-texto', text: t[de] })]),
    criar('div', { class: 'c-botoes' }, [continuar, voltar]),
  ]);
  const fundo = criar('div', { id: 'af-ap-convite' }, [cartao]);
  // Tocar fora do cartão = continuar vendo.
  fundo.addEventListener('click', (e) => { if (e.target === fundo) fechar(); });
  document.body.appendChild(fundo);
}

// Liga os convites por tempo desta tela, no ritmo do lugar ('painel' ou 'paginas').
// "ocupado" diz quando NÃO é hora (ex.: boas-vindas aberta).
export function ligarConvites(ocupado, onde = ondeEstou()) {
  estilo();
  ritmo = RITMO[onde] || RITMO.painel;
  acimaDeQuem = ocupado || null;
  marcarProximo();
}
// O visitante terminou um agendamento de teste: convite próprio, pouco depois da confirmação.
export function avisarQueAgendou() {
  window.clearTimeout(relogioDoConvite);
  relogioDoConvite = window.setTimeout(() => {
    if (document.hidden || digitando()) { avisarQueAgendou(); return; }
    mostrarConvite('agendou');
  }, ESPERA_DEPOIS_DE_AGENDAR_MS);
}
