// ════════════════════════════════════════════════════════════════════════
// PÁGINA DE APRESENTAÇÃO — vitrine das 3 páginas de agendamento
// (agendeifacil.com/apresentacao/paginas).
//
// Texto bem direto (pedido do Lucas: "um senhor de 90 anos tem que entender"):
// o que é, que são 3, que são dele, e um botão grande para testar cada uma.
// Cada cartão tem um celular com um MINI VÍDEO de verdade daquela página
// (um cliente agendando do começo ao fim), que toca sozinho quando aparece.
// No celular os cartões ficam um embaixo do outro; no computador, lado a lado.
// Tocar em "Testar" abre a página de verdade (com os dados de mentira) por
// cima, com um botão para voltar e ver as outras.
//
// Os vídeos ficam em demo-offline/videos-paginas (gravados com
// demo-offline/gravar-mini-videos.mjs) e vão para /apresentacao/demo-videos.
// Trocar um vídeo = nome novo (v2), porque o site guarda o arquivo por 1 ano.
// ════════════════════════════════════════════════════════════════════════
import { EST_CODE } from './semente.js';
import { avisarQueAgendou, iconeDoZap, linkDoZap, rotuloDoZap } from './apresentacaoZap.js';

const PAGINAS = [
  {
    id: 'completa', nome: 'Página Completa', caminho: `/booking/${EST_CODE}`, video: 'pagina-completa-v1',
    forte: 'A mais completa.', frase: 'Mostra fotos, avaliações e tudo da sua barbearia.',
  },
  {
    id: 'simples', nome: 'Página Simples', caminho: `/booking/${EST_CODE}/af`, video: 'pagina-simples-v1',
    forte: 'A mais fácil.', frase: 'Para o cliente que tem dificuldade de agendar.',
  },
  {
    id: 'chat', nome: 'Página Chat', caminho: `/booking/${EST_CODE}/chat`, video: 'pagina-chat-v1',
    forte: 'Parece conversa de WhatsApp.', frase: 'É como se o cliente estivesse falando com você.',
  },
];

const ESTILO = `
html.af-ap-vitrine-aberta, html.af-ap-vitrine-aberta body { background: #0b0b0c !important; }
/* O sistema não desenha nada neste endereço: some para a vitrine ocupar a tela. */
html.af-ap-vitrine-aberta #root { display: none !important; }
#af-ap-vitrine { min-height: 100vh; min-height: 100dvh; overflow-x: hidden; background: radial-gradient(1200px 520px at 50% -10%, rgba(245,158,11,.18), rgba(245,158,11,0) 60%), #0b0b0c; color: #ffffff; font: 500 16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; padding: 14px 0 34px; }
#af-ap-vitrine * { box-sizing: border-box; }
#af-ap-vitrine .v-dentro { max-width: 1080px; margin: 0 auto; padding: 0 16px; }
#af-ap-vitrine .v-topo { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 0 0 16px; }
#af-ap-vitrine .v-marca { display: flex; align-items: center; gap: 9px; font-weight: 900; font-size: 16px; color: #ffffff; }
#af-ap-vitrine .v-marca img { width: 30px; height: 30px; border-radius: 8px; display: block; }
#af-ap-vitrine .v-selo { font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #111827; background: #f59e0b; border-radius: 999px; padding: 5px 11px; white-space: nowrap; }
#af-ap-vitrine h1 { font-size: 29px; line-height: 1.13; font-weight: 900; color: #ffffff; margin: 0 0 12px; letter-spacing: -.01em; text-align: center; }
#af-ap-vitrine h1 em { font-style: normal; color: #fbbf24; }
#af-ap-vitrine .v-direito { border-radius: 16px; border: 2px solid #f59e0b; background: linear-gradient(135deg, rgba(245,158,11,.22), rgba(245,158,11,.08)); padding: 12px 14px; margin: 0 0 10px; text-align: center; font-size: 17px; line-height: 1.3; font-weight: 800; color: #ffffff; }
#af-ap-vitrine .v-direito b { display: inline-block; color: #111827; background: #fbbf24; border-radius: 9px; padding: 1px 8px; font-weight: 900; }
#af-ap-vitrine .v-escolhe { text-align: center; font-size: 16px; line-height: 1.35; font-weight: 700; color: #e5e7eb; margin: 0 0 14px; }
#af-ap-vitrine .v-escolhe b { color: #fde68a; font-weight: 900; }
#af-ap-vitrine .v-toque { text-align: center; font-size: 15px; font-weight: 900; color: #111827; background: #fde68a; border-radius: 999px; padding: 8px 14px; margin: 0 auto 14px; width: fit-content; max-width: 100%; }
#af-ap-vitrine .v-lista { display: grid; gap: 14px; }
#af-ap-vitrine .v-cartao { background: #15171c; border: 1px solid rgba(255,255,255,.12); border-radius: 20px; padding: 14px; box-shadow: 0 14px 36px rgba(0,0,0,.45); }
#af-ap-vitrine .v-cab { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; }
#af-ap-vitrine .v-num { flex: 0 0 auto; width: 34px; height: 34px; border-radius: 999px; background: #f59e0b; color: #111827; font-size: 18px; font-weight: 900; display: flex; align-items: center; justify-content: center; }
#af-ap-vitrine .v-cab h2 { flex: 1 1 auto; min-width: 0; font-size: 21px; line-height: 1.15; font-weight: 900; color: #ffffff; margin: 0; }
#af-ap-vitrine .v-visto { display: none; flex: 0 0 auto; font-size: 11.5px; font-weight: 800; color: #6ee7b7; border: 1px solid rgba(110,231,183,.5); border-radius: 999px; padding: 3px 9px; white-space: nowrap; }
#af-ap-vitrine .v-cartao.v-ja .v-visto { display: inline-block; }
#af-ap-vitrine .v-meio { display: flex; align-items: stretch; gap: 14px; }
/* Celular com o mini vídeo da página */
#af-ap-vitrine .v-tela { flex: 0 0 auto; position: relative; width: 138px; height: 298px; border-radius: 20px; border: 4px solid #2a2e39; background: #000000; overflow: hidden; box-shadow: 0 12px 28px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.08); cursor: pointer; }
#af-ap-vitrine .v-tela video { display: block; width: 100%; height: 100%; object-fit: cover; background: #000000; pointer-events: none; }
#af-ap-vitrine .v-lado { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 12px; }
#af-ap-vitrine .v-texto { font-size: 15.5px; line-height: 1.38; color: #d1d5db; margin: 0; }
#af-ap-vitrine .v-texto b { display: block; color: #ffffff; font-weight: 900; font-size: 17px; line-height: 1.25; margin: 0 0 4px; }
#af-ap-vitrine .v-abrir { display: block; width: 100%; border: 0; border-radius: 14px; background: #f59e0b; color: #111827; font: 900 16.5px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; padding: 15px 10px; cursor: pointer; box-shadow: 0 8px 20px rgba(245,158,11,.28); text-wrap: balance; }
#af-ap-vitrine .v-fim { text-align: center; font-size: 15.5px; line-height: 1.4; font-weight: 700; color: #e5e7eb; margin: 20px 0 0; }
#af-ap-vitrine .v-fim b { color: #fde68a; font-weight: 900; }
@media (max-width: 349px) {
  #af-ap-vitrine .v-tela { width: 118px; height: 255px; }
}
@media (min-width: 900px) {
  #af-ap-vitrine { padding-top: 26px; font-size: 17px; }
  #af-ap-vitrine h1 { font-size: 44px; margin-bottom: 16px; }
  #af-ap-vitrine .v-direito { font-size: 21px; width: fit-content; margin: 0 auto 12px; padding: 14px 22px; }
  #af-ap-vitrine .v-escolhe { font-size: 19px; margin-bottom: 16px; }
  #af-ap-vitrine .v-toque { font-size: 16px; margin-bottom: 20px; }
  #af-ap-vitrine .v-lista { grid-template-columns: repeat(3, 1fr); gap: 20px; }
  #af-ap-vitrine .v-cartao { padding: 18px; }
  #af-ap-vitrine .v-meio { flex-direction: column; align-items: center; }
  #af-ap-vitrine .v-tela { width: 218px; height: 471px; border-radius: 28px; border-width: 5px; }
  #af-ap-vitrine .v-lado { width: 100%; text-align: center; }
}
/* Página aberta por cima */
#af-ap-ver { position: fixed; inset: 0; z-index: 2147483400; background: #0b0b0c; display: flex; flex-direction: column; height: 100vh; height: 100dvh; }
#af-ap-ver .r-barra { flex: 0 0 auto; display: flex; align-items: center; gap: 10px; background: #111827; border-bottom: 2px solid #f59e0b; padding: 8px 10px; padding-top: calc(8px + env(safe-area-inset-top, 0px)); font: 700 13px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; color: #ffffff; }
#af-ap-ver .r-voltar { flex: 0 0 auto; border: 0; border-radius: 999px; background: #f59e0b; color: #111827; font: 900 14px/1 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; padding: 11px 15px; cursor: pointer; }
#af-ap-ver .r-nome { flex: 1 1 auto; min-width: 0; text-align: right; color: #fde68a; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#af-ap-ver .r-zap { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; border-radius: 999px; background: #25d366; color: #06301a; text-decoration: none; font: 900 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; padding: 9px 12px 9px 10px; }
#af-ap-ver .r-zap svg { width: 18px; height: 18px; fill: #ffffff; }
@media (max-width: 479px) { #af-ap-ver .r-nome { display: none; } #af-ap-ver .r-barra { justify-content: space-between; } }
#af-ap-ver iframe { flex: 1 1 auto; width: 100%; border: 0; background: #0b0b0c; }
`;

function criar(tag, attrs, filhos) {
  const el = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => { if (k === 'text') el.textContent = v; else el.setAttribute(k, v); });
  (filhos || []).forEach((f) => el.appendChild(f));
  return el;
}
// Monta um texto com trechos em destaque: ['normal', ['b', 'forte'], 'normal'].
function texto(tag, classe, partes) {
  const el = criar(tag, classe ? { class: classe } : {});
  partes.forEach((p) => { if (Array.isArray(p)) el.appendChild(criar(p[0], { text: p[1] })); else el.appendChild(document.createTextNode(p)); });
  return el;
}

// ── Mini vídeos: só baixam e tocam quando o cartão aparece na tela ────────
const videos = [];
function tocarVideo(v) {
  if (!v.getAttribute('src')) v.setAttribute('src', v.dataset.arquivo);
  const p = v.play();
  if (p && typeof p.catch === 'function') p.catch(() => { /* o aparelho não deixou tocar sozinho: fica a foto de capa */ });
}
function pararVideos() { videos.forEach((v) => { try { v.pause(); } catch { /* ignora */ } }); }
function tocarOsVisiveis() {
  videos.forEach((v) => {
    const r = v.getBoundingClientRect();
    const visivel = r.width > 0 && r.bottom > 60 && r.top < window.innerHeight - 60;
    if (visivel) tocarVideo(v); else { try { v.pause(); } catch { /* ignora */ } }
  });
}
function celularComVideo(pagina, base) {
  const v = criar('video', {
    poster: `${base}/demo-videos/${pagina.video}-capa.webp`, preload: 'none', muted: '', loop: '', playsinline: '', 'webkit-playsinline': '',
    'aria-label': `Vídeo: um cliente agendando pela ${pagina.nome}`,
  });
  v.muted = true; v.loop = true; v.playsInline = true; v.defaultMuted = true; v.controls = false;
  v.disablePictureInPicture = true;
  v.dataset.arquivo = `${base}/demo-videos/${pagina.video}.mp4`;
  videos.push(v);
  return criar('div', { class: 'v-tela', role: 'button', 'aria-label': `Testar a ${pagina.nome}` }, [
    v,
  ]);
}

let aberta = null;
function fecharPagina() {
  if (!aberta) return;
  aberta.remove();
  aberta = null;
  tocarOsVisiveis();
}
function abrirPagina(pagina, base) {
  if (aberta) { aberta.remove(); aberta = null; }
  pararVideos();
  const voltar = criar('button', { type: 'button', class: 'r-voltar', text: '‹ Voltar para as 3 páginas' });
  const quadro = criar('iframe', { src: `${base}${pagina.caminho}`, title: pagina.nome, allow: 'clipboard-write' });
  const zap = linkDoZap('r-zap', 'paginas');
  zap.setAttribute('aria-label', rotuloDoZap());
  zap.appendChild(iconeDoZap());
  zap.appendChild(criar('span', { text: 'WhatsApp' }));
  aberta = criar('div', { id: 'af-ap-ver', role: 'dialog', 'aria-modal': 'true', 'aria-label': pagina.nome }, [
    criar('div', { class: 'r-barra' }, [voltar, criar('div', { class: 'r-nome', text: pagina.nome }), zap]),
    quadro,
  ]);
  voltar.addEventListener('click', fecharPagina);
  document.body.appendChild(aberta);
  // O "voltar" do celular fecha a página aberta em vez de sair da vitrine.
  try { window.history.pushState({ afApresentacao: 'ver' }, ''); } catch { /* ignora */ }
}

export function montarVitrine(base) {
  if (document.getElementById('af-ap-vitrine')) return;
  const estilo = criar('style', { id: 'af-ap-vitrine-estilo' });
  estilo.textContent = ESTILO;
  document.head.appendChild(estilo);
  document.documentElement.classList.add('af-ap-vitrine-aberta');

  const abridores = {};
  const cartoes = PAGINAS.map((pagina, i) => {
    const tela = celularComVideo(pagina, base);
    const botao = criar('button', { type: 'button', class: 'v-abrir', text: 'Testar esta página' });
    const cartao = criar('article', { class: 'v-cartao' }, [
      criar('div', { class: 'v-cab' }, [
        criar('div', { class: 'v-num', text: String(i + 1) }),
        criar('h2', { text: pagina.nome }),
        criar('span', { class: 'v-visto', text: '✓ Você já viu' }),
      ]),
      criar('div', { class: 'v-meio' }, [
        tela,
        criar('div', { class: 'v-lado' }, [texto('p', 'v-texto', [['b', pagina.forte], pagina.frase]), botao]),
      ]),
    ]);
    const abrir = () => { cartao.classList.add('v-ja'); abrirPagina(pagina, base); };
    abridores[pagina.id] = abrir;
    tela.addEventListener('click', abrir);
    botao.addEventListener('click', abrir);
    return cartao;
  });

  const marca = criar('div', { class: 'v-marca' }, [criar('img', { src: '/novo-icone.png', alt: '' }), criar('span', { text: 'Agendei Fácil' })]);
  const pagina = criar('main', { id: 'af-ap-vitrine' }, [
    criar('div', { class: 'v-dentro' }, [
      criar('div', { class: 'v-topo' }, [marca, criar('div', { class: 'v-selo', text: 'Demonstração' })]),
      texto('h1', '', ['Veja como seus clientes ', ['em', 'agendam com você']]),
      texto('p', 'v-direito', ['Você tem direito a ', ['b', '3 páginas'], ' de agendamento, exclusivas suas.']),
      texto('p', 'v-escolhe', ['Você escolhe qual usar. ', ['b', 'Ou usa as 3 ao mesmo tempo.']]),
      criar('p', { class: 'v-toque', text: '👇 Toque em uma página para testar' }),
      criar('div', { class: 'v-lista' }, cartoes),
      texto('p', 'v-fim', ['Pode testar as 3 à vontade, é só uma demonstração. ', ['b', 'Todas elas são suas.']]),
    ]),
  ]);
  document.body.appendChild(pagina);

  // Toca o vídeo de cada cartão quando ele aparece e pausa quando sai da tela.
  if ('IntersectionObserver' in window) {
    const olho = new IntersectionObserver((entradas) => {
      if (aberta) return;
      entradas.forEach((e) => { if (e.isIntersecting) tocarVideo(e.target); else { try { e.target.pause(); } catch { /* ignora */ } } });
    }, { threshold: 0.35 });
    videos.forEach((v) => olho.observe(v));
  } else {
    tocarOsVisiveis();
    window.addEventListener('scroll', tocarOsVisiveis, { passive: true });
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) pararVideos(); else if (!aberta) tocarOsVisiveis(); });

  window.addEventListener('popstate', fecharPagina);
  // A página aberta avisa quando o visitante toca no "Voltar" dela.
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin) return;
    if (e.data && e.data.afApresentacao === 'voltar') fecharPagina();
    // O visitante terminou um agendamento de teste na página aberta: convite para voltar ao WhatsApp.
    if (e.data && e.data.afApresentacao === 'agendou') avisarQueAgendou();
  });

  // Link direto de uma página (/apresentacao/pagina1, 2 ou 3): já abre ela por cima da vitrine.
  const pedida = String(window.location.hash || '').replace('#', '');
  if (abridores[pedida]) abridores[pedida]();
}
