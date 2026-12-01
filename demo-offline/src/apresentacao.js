// ════════════════════════════════════════════════════════════════════════
// PÁGINA DE APRESENTAÇÃO (agendeifacil.com/apresentacao) — camada por cima
// do sistema. Só existe na montagem da apresentação.
//
// O que ela faz:
//   • dá as boas-vindas na primeira vez;
//   • deixa mexer na agenda e ver as páginas de agendamento;
//   • trava todo o resto (outras telas, sair, mandar mensagem, links de fora)
//     e mostra o aviso "este é o aplicativo demonstrativo";
//   • mostra o "Saldo do dia" em destaque.
// A Meta Mensal e os banners do topo são tirados na montagem
// (vite.apresentacao.config.mjs), a pedido do Lucas: o visitante não vê.
// ════════════════════════════════════════════════════════════════════════
import { DIA_FIXO, EST_ID } from './semente.js';
import './supabaseFalso.js';
import { montarVitrine } from './apresentacaoPaginas.js';
import { avisarQueAgendou, ligarConvites, montarBotaoDoZap, origem } from './apresentacaoZap.js';

const AP = (typeof window !== 'undefined' && window.__AF_APRESENTACAO__) || null;

// Telas do painel que o visitante pode abrir. Todo o resto fica travado.
const TELAS_LIVRES = new Set(['appointments', 'client-page']);

// Botões travados pelo nome (os que não trocam de tela).
const BOTOES_TRAVADOS = new Set([
  'sair', 'limpar cache', 'limpar cache neste aparelho', 'top 5',
  'falar com representante', 'falar com suporte', 'como funciona o sistema', 'ativar',
]);
// Botões da agenda que levam para outras áreas (financeiro, produtos, assinantes, cadastro).
const COMECOS_TRAVADOS = [
  '💰 caixa', 'ver e alterar foto do profissional', 'cadastrar assinante', 'abrir financeiro do profissional',
  'vender produto avulso', 'abrir explicação e copiar link exclusivo',
];
const BOTOES_DE_DATA = new Set(['dia anterior', 'próximo dia', 'voltar para hoje', 'escolher data']);

const TEXTOS = {
  geral: ['Este é o aplicativo demonstrativo.', 'Aqui você não consegue mexer. Quer saber como funciona? Fale com a gente no WhatsApp.'],
  data: ['Na demonstração a agenda fica neste dia.', 'No sistema de verdade você anda pelos dias e vê a agenda de qualquer data.'],
  fora: ['Na demonstração nenhuma mensagem é enviada.', 'No sistema de verdade o WhatsApp abre com a mensagem pronta para o cliente.'],
};

const ESTILO = `
#af-ap-raiz, #af-ap-raiz * { box-sizing: border-box; }
#af-ap-aviso { position: fixed; left: 0; right: 0; top: 0; z-index: 2147483600; display: flex; justify-content: center; padding: 76px 14px 0; pointer-events: none; }
#af-ap-aviso .af-ap-cx { pointer-events: auto; width: 100%; max-width: 380px; background: #111827; color: #ffffff; border: 1px solid #f59e0b; border-radius: 16px; padding: 13px 15px; box-shadow: 0 18px 50px rgba(0,0,0,.6); font: 500 14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; display: flex; gap: 11px; align-items: flex-start; cursor: pointer; animation: afApDesce .18s ease-out; }
#af-ap-aviso .af-ap-ic { flex: 0 0 auto; width: 34px; height: 34px; border-radius: 10px; background: #f59e0b; color: #111827; display: flex; align-items: center; justify-content: center; font-size: 17px; }
#af-ap-aviso .af-ap-t { font-weight: 800; color: #ffffff; margin: 0 0 2px; }
#af-ap-aviso .af-ap-s { color: #d1d5db; font-size: 13px; margin: 0; }
@keyframes afApDesce { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }
#af-ap-ola { position: fixed; inset: 0; z-index: 2147483500; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0,0,0,.72); overflow-y: auto; -webkit-overflow-scrolling: touch; }
#af-ap-ola .af-ap-cartao { width: 100%; max-width: 400px; max-height: 100%; overflow-y: auto; background: #0f1115; color: #ffffff; border: 1px solid rgba(245,158,11,.55); border-radius: 22px; padding: 22px 20px 18px; box-shadow: 0 30px 80px rgba(0,0,0,.7); font: 500 15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; animation: afApSobe .22s ease-out; }
#af-ap-ola .af-ap-selo { display: inline-block; font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #111827; background: #f59e0b; border-radius: 999px; padding: 4px 10px; margin: 0 0 12px; }
#af-ap-ola h2 { font-size: 22px; line-height: 1.2; font-weight: 900; color: #ffffff; margin: 0 0 8px; }
#af-ap-ola p { color: #d1d5db; margin: 0 0 14px; }
#af-ap-ola ul { list-style: none; padding: 0; margin: 0 0 18px; display: grid; gap: 8px; }
#af-ap-ola li { display: flex; gap: 10px; align-items: flex-start; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.09); border-radius: 12px; padding: 10px 12px; color: #f3f4f6; font-size: 14px; }
#af-ap-ola li span:first-child { flex: 0 0 auto; }
#af-ap-ola button { display: block; width: 100%; border: 0; border-radius: 14px; background: #f59e0b; color: #111827; font: 900 16px/1 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; padding: 15px 16px; cursor: pointer; }
@keyframes afApSobe { from { opacity: 0; transform: translateY(14px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
[data-af-apresentacao="saldo-do-dia"]:empty { display: none; }
.af-ap-saldo { border-radius: 16px; border: 1px solid rgba(16,185,129,.65); background: linear-gradient(135deg, #064e3b 0%, #047857 55%, #0f766e 100%); color: #ffffff; padding: 12px 14px; box-shadow: 0 10px 28px rgba(5,150,105,.28); cursor: default; font-family: inherit; }
.af-ap-saldo .af-ap-topo { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.af-ap-saldo .af-ap-esq { display: flex; align-items: center; gap: 10px; min-width: 0; }
.af-ap-saldo .af-ap-nota { display: flex; align-items: flex-start; gap: 8px; margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,.22); font-size: 12.5px; line-height: 1.4; font-weight: 600; color: #ecfdf5; }
.af-ap-saldo .af-ap-nota b { font-weight: 900; color: #ffffff; }
.af-ap-saldo .af-ap-nota span:first-child { flex: 0 0 auto; }
.af-ap-saldo .af-ap-moeda { flex: 0 0 auto; width: 40px; height: 40px; border-radius: 12px; background: rgba(255,255,255,.16); display: flex; align-items: center; justify-content: center; font-size: 20px; }
.af-ap-saldo .af-ap-rot { font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #a7f3d0; line-height: 1.2; }
.af-ap-saldo .af-ap-det { font-size: 12px; font-weight: 600; color: #d1fae5; line-height: 1.3; }
.af-ap-saldo .af-ap-valor { flex: 0 0 auto; font-size: 24px; font-weight: 900; color: #ffffff; line-height: 1; white-space: nowrap; }
@media (min-width: 768px) { .af-ap-saldo .af-ap-valor { font-size: 28px; } }
`;

function criar(tag, attrs, filhos) {
  const el = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => { if (k === 'text') el.textContent = v; else el.setAttribute(k, v); });
  (filhos || []).forEach((f) => el.appendChild(f));
  return el;
}

function raiz() {
  let r = document.getElementById('af-ap-raiz');
  if (!r) {
    const estilo = criar('style', { id: 'af-ap-estilo' });
    estilo.textContent = ESTILO;
    document.head.appendChild(estilo);
    r = criar('div', { id: 'af-ap-raiz' });
    document.body.appendChild(r);
  }
  return r;
}

// ── Aviso "aplicativo demonstrativo" ──────────────────────────────────────
let relogioDoAviso = null;
let ultimoAviso = 0;
function avisar(tipo) {
  const agora = Date.now();
  if (agora - ultimoAviso < 350 && document.getElementById('af-ap-aviso')) return; // um toque = um aviso
  ultimoAviso = agora;
  const [titulo, sub] = TEXTOS[tipo] || TEXTOS.geral;
  const antigo = document.getElementById('af-ap-aviso');
  if (antigo) antigo.remove();
  const caixa = criar('div', { class: 'af-ap-cx', role: 'alert' }, [
    criar('div', { class: 'af-ap-ic', text: '🔒' }),
    criar('div', {}, [criar('p', { class: 'af-ap-t', text: titulo }), criar('p', { class: 'af-ap-s', text: sub })]),
  ]);
  const aviso = criar('div', { id: 'af-ap-aviso' }, [caixa]);
  caixa.addEventListener('click', () => aviso.remove());
  raiz().appendChild(aviso);
  window.clearTimeout(relogioDoAviso);
  relogioDoAviso = window.setTimeout(() => aviso.remove(), 4200);
}

// ── Boas-vindas ───────────────────────────────────────────────────────────
function noPainel() { return /^\/dashboard/.test(window.__afLoc ? window.__afLoc.pathname : window.location.pathname); }
function boasVindas(aoFechar) {
  if (!noPainel()) return false;
  try { if (localStorage.getItem('__ap_boasvindas') === '1') return false; } catch { /* segue */ }
  if (document.getElementById('af-ap-ola')) return true;
  const item = (icone, texto) => criar('li', {}, [criar('span', { text: icone }), criar('span', { text: texto })]);
  const botao = criar('button', { type: 'button', text: 'Ver o sistema' });
  const cartao = criar('div', { class: 'af-ap-cartao', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Boas-vindas' }, [
    criar('div', { class: 'af-ap-selo', text: 'Demonstração' }),
    criar('h2', { text: 'Seja bem-vindo ao Agendei Fácil! 👋' }),
    criar('p', { text: 'Este é o sistema demonstrativo. É para você sentir como seria ver seus horários preenchidos, seu saldo e seu dinheiro.' }),
    criar('ul', {}, [
      item('📅', 'Mexa à vontade na agenda: abra, conclua ou cancele um agendamento.'),
      item('🔗', 'No menu, veja a página onde o seu cliente agenda sozinho.'),
      item('↺', 'É tudo de mentira. Ao atualizar a página, volta ao começo.'),
    ]),
    botao,
  ]);
  const fundo = criar('div', { id: 'af-ap-ola' }, [cartao]);
  const fechar = () => { try { localStorage.setItem('__ap_boasvindas', '1'); } catch { /* ignora */ } fundo.remove(); if (aoFechar) aoFechar(); };
  botao.addEventListener('click', fechar);
  fundo.addEventListener('click', (e) => { if (e.target === fundo) fechar(); });
  raiz().appendChild(fundo);
  return true;
}

// ── Saldo do dia em destaque ──────────────────────────────────────────────
const dinheiro = (n) => `R$ ${Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function saldoDoDia() {
  let total = 0; let feitos = 0;
  try {
    (window.__afDemoOffline.banco().appointments || []).forEach((a) => {
      if (a.establishment_id !== EST_ID || a.appointment_date !== DIA_FIXO || a.status !== 'completed') return;
      feitos += 1;
      if (a.is_subscriber || a.payment_method === 'assinante') return; // assinante já pagou o plano
      total += Number(a.total_price ?? a.price ?? 0) + Number(a.professional_tip_amount || 0);
    });
  } catch { /* ignora */ }
  return { total, feitos };
}
function pintarSaldo() {
  const lugar = document.querySelector('[data-af-apresentacao="saldo-do-dia"]');
  if (!lugar) return;
  const { total, feitos } = saldoDoDia();
  const assinatura = `${total}|${feitos}`;
  if (lugar.getAttribute('data-af-valor') === assinatura && lugar.firstChild) return;
  lugar.setAttribute('data-af-valor', assinatura);
  lugar.textContent = '';
  const nota = criar('div', { class: 'af-ap-nota' }, [criar('span', { text: '🙈' }), criar('span', {})]);
  nota.lastChild.appendChild(criar('b', { text: 'Você pode ocultar isso no ADM. ' }));
  nota.lastChild.appendChild(document.createTextNode('Seus barbeiros não precisam ver quanto a barbearia faturou no dia: você escolhe quem vê.'));
  lugar.appendChild(criar('div', { class: 'af-ap-saldo', 'data-af-travado': 'geral', title: 'Saldo do dia' }, [
   criar('div', { class: 'af-ap-topo' }, [
    criar('div', { class: 'af-ap-esq' }, [
      criar('div', { class: 'af-ap-moeda', text: '💰' }),
      criar('div', {}, [
        criar('div', { class: 'af-ap-rot', text: 'Saldo do dia' }),
        criar('div', { class: 'af-ap-det', text: `${feitos} ${feitos === 1 ? 'atendimento realizado' : 'atendimentos realizados'} hoje` }),
      ]),
    ]),
    criar('div', { class: 'af-ap-valor', text: dinheiro(total) }),
   ]),
   nota,
  ]));
}

// ── Travas ────────────────────────────────────────────────────────────────
const limpo = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
// A lista "Ajustes da barbearia": dá para abrir, rolar e buscar; tocar num ajuste mostra o aviso.
function listaDeAjustes() {
  const fechar = document.querySelector('button[title="Fechar ajustes"], button[aria-label="Fechar ajustes"]');
  if (!fechar) return null;
  let caixa = fechar.parentElement;
  while (caixa && caixa !== document.body && !caixa.querySelector('input')) caixa = caixa.parentElement;
  return caixa && caixa !== document.body ? { caixa, fechar } : null;
}
function motivoDoToque(alvo) {
  if (!alvo || !alvo.closest) return null;
  const marcado = alvo.closest('[data-af-travado]');
  if (marcado) return marcado.getAttribute('data-af-travado') || 'geral';
  if (alvo.closest('[data-af-livre]')) return null; // botão "Voltar para o WhatsApp" da própria apresentação
  if (alvo.closest('#af-ap-raiz')) return null;
  const ajustes = listaDeAjustes();
  if (ajustes && ajustes.caixa.contains(alvo)) {
    if (ajustes.fechar.contains(alvo) || alvo.closest('input')) return null;
    return alvo.closest('button, [role="button"], a') ? 'geral' : null;
  }
  const link = alvo.closest('a[href]');
  if (link) {
    const href = link.getAttribute('href') || '';
    if (href && !href.startsWith('#') && window.__afApresentacaoEhFora && window.__afApresentacaoEhFora(href)) return 'fora';
  }
  const botao = alvo.closest('button, [role="button"]');
  if (!botao) return null;
  const nomes = [limpo(botao.getAttribute('aria-label')), limpo(botao.getAttribute('title')), limpo(botao.innerText)];
  if (nomes.slice(0, 2).some((n) => BOTOES_DE_DATA.has(n))) return 'data';
  if (nomes.some((n) => BOTOES_TRAVADOS.has(n))) return 'geral';
  if (nomes.some((n) => COMECOS_TRAVADOS.some((c) => n.startsWith(c)))) return 'geral';
  return null;
}
function travarToques() {
  document.addEventListener('click', (e) => {
    const motivo = motivoDoToque(e.target);
    if (motivo) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); avisar(motivo); return; }
    // Link interno escrito sem o /apresentacao: corrige antes de o navegador seguir.
    const link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (link && window.__afApresentacaoPor) {
      const href = link.getAttribute('href') || '';
      if (href.startsWith('/') && !href.startsWith(`${AP.base}/`) && href !== AP.base) link.setAttribute('href', window.__afApresentacaoPor(href));
    }
  }, true);
  window.addEventListener('af-apresentacao-fora', () => avisar('fora'));
  // Sino de notificações: a lista já aparece carregada (no sistema de verdade é preciso tocar em "Carregar").
  document.addEventListener('click', (e) => {
    const botao = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!botao) return;
    const nome = limpo(`${botao.getAttribute('aria-label') || ''} ${botao.getAttribute('title') || ''} ${botao.innerText || ''}`);
    if (!/notifica[cç][oõ]es/.test(nome)) return;
    [350, 900, 1600].forEach((ms) => window.setTimeout(() => {
      const carregar = Array.from(document.querySelectorAll('button')).find((b) => limpo(b.innerText) === 'carregar');
      if (carregar) carregar.click();
    }, ms));
  });
}

function iniciar() {
  // Troca de tela do painel (o sistema pergunta aqui antes de trocar).
  // Lembrete no WhatsApp: a barbearia de mentira se comporta como uma com WhatsApp conectado e
  // lembrete de 1 hora. Na página simples aparece a frase do próprio sistema; na página chat o
  // aviso entra no lugar do botão do Google Agenda (montagem), então aqui fica sem a frase repetida.
  try {
    window.__afDemoOffline.rpc.public_booking_whatsapp_info = () => {
      const caminho = window.__afLoc ? window.__afLoc.pathname : '';
      if (/\/chat\/?$/.test(caminho)) return null;
      return { ok: true, connected: true, greeting_enabled: false, reminder_enabled: true, reminder_offset_minutes: 60 };
    };
  } catch { /* ignora */ }

  window.__afApresentacaoAba = (tela) => {
    if (TELAS_LIVRES.has(String(tela))) return true;
    avisar('geral');
    return false;
  };

  travarToques();
  const pronto = () => {
    raiz();
    // Vitrine das 3 páginas de agendamento (/apresentacao/paginas).
    const caminho = (window.__afLoc ? window.__afLoc.pathname : '').replace(/\/+$/, '');
    // "sozinho" = não está aberto dentro da vitrine das 3 páginas (lá quem cuida do WhatsApp é a vitrine).
    const sozinho = window.parent === window;
    if (sozinho) origem(); // guarda logo na chegada se veio do WhatsApp ou do site
    if (caminho === '/paginas' && sozinho) { montarVitrine(AP.base); montarBotaoDoZap(raiz()); ligarConvites(null, 'paginas'); return; }

    // Terminou um agendamento de teste numa página do cliente: convite para voltar ao WhatsApp.
    const paginaDoCliente = /^\/(booking|view-appointments)/.test(caminho);
    try {
      window.__afDemoOffline.aoMudar((m, deFora) => {
        if (!paginaDoCliente || deFora || !m || m.t !== 'appointments' || m.op !== 'ins') return;
        if (sozinho) avisarQueAgendou();
        else { try { window.parent.postMessage({ afApresentacao: 'agendou' }, window.location.origin); } catch { /* ignora */ } }
      });
    } catch { /* ignora */ }

    // Página de agendamento aberta sozinha (fora da vitrine): convites no ritmo espaçado das páginas.
    if (sozinho && paginaDoCliente) ligarConvites(null, 'paginas');

    // Painel: botãozinho do WhatsApp e convites de tempos em tempos.
    if (sozinho && noPainel()) {
      montarBotaoDoZap(raiz());
      const comecar = () => ligarConvites(() => !!document.getElementById('af-ap-ola'), 'painel');
      if (!boasVindas(comecar)) comecar();
    }
    pintarSaldo();
    // O painel monta e desmonta partes da tela: mantém o saldo sempre pintado.
    let marcado = false;
    new MutationObserver(() => {
      if (marcado) return;
      marcado = true;
      window.requestAnimationFrame(() => { marcado = false; pintarSaldo(); });
    }).observe(document.body, { childList: true, subtree: true });
    try { window.__afDemoOffline.aoMudar(() => window.setTimeout(pintarSaldo, 0)); } catch { /* ignora */ }
  };
  if (document.body) pronto(); else window.addEventListener('DOMContentLoaded', pronto);
}

if (AP) iniciar();
