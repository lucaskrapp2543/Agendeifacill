// ════════════════════════════════════════════════════════════════════════
// PÁGINA DE APRESENTAÇÃO (agendeifacil.com/apresentacao) — montagem separada.
// Usada só por demo-offline/montar-apresentacao.mjs. O site normal continua
// usando o vite.config.ts da raiz e não enxerga nada daqui.
//
// É a mesma ideia da apresentação offline do tablet (banco de mentira), com
// três diferenças:
//   • mora dentro de /apresentacao no site de verdade;
//   • um trecho no começo da página (src/apresentacaoCabeca.js) isola tudo
//     que ela guarda no navegador — não encosta no login de quem é cliente;
//   • uma camada por cima (src/apresentacao.js) trava o que o visitante não
//     pode mexer e mostra as boas-vindas.
// ════════════════════════════════════════════════════════════════════════
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TROCAS, trocarPecas } from './vite.config.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '..');
const BASE = '/apresentacao';
const raizSrc = path.resolve(raiz, 'src').replace(/\\/g, '/') + '/';

// Peças que apagam cache / forçam atualização: na apresentação viram "não faz nada".
// Guarda das rotas: a apresentação só tem o painel, as páginas de agendamento e
// "meus agendamentos" do cliente e a vitrine das 3 páginas. Qualquer outro endereço
// (página inicial, login, cadastro...) volta para o painel ou para a vitrine.
const GUARDA_DAS_ROTAS = [
  "import { useEffect } from 'react';",
  "import { useLocation } from 'react-router-dom';",
  "const LIVRES = [/^\\/dashboard\\/establishment\\/?$/, /^\\/booking\\/[^/]+(\\/(af|chat))?\\/?$/, /^\\/view-appointments\\/?$/, /^\\/paginas\\/?$/];",
  "let ultimaLivre = '';",
  "export const PWARedirect = () => {",
  "  const { pathname } = useLocation();",
  "  const livre = LIVRES.some((r) => r.test(pathname));",
  "  if (livre) ultimaLivre = pathname;",
  "  useEffect(() => {",
  "    if (livre) return;",
  "    const w = window as any;",
  "    // Página aberta dentro da vitrine das 3 páginas: avisa a vitrine para fechar.",
  "    if (w.parent && w.parent !== w) { try { w.parent.postMessage({ afApresentacao: 'voltar' }, w.document.location.origin); } catch (e) { /* ignora */ } return; }",
  "    const veioDoCliente = /^\\/(booking|view-appointments)/.test(ultimaLivre);",
  "    w.__afLoc.replace(veioDoCliente ? '/paginas' : '/dashboard/establishment');",
  "  }, [livre]);",
  "  return null;",
  "};",
].join('\n');

const TROCAS_APRESENTACAO = {
  ...TROCAS,
  'src/components/PWARedirect.tsx': GUARDA_DAS_ROTAS,
  'src/utils/cacheCleaner.ts': 'export const detectAndCleanReloadLoop = () => false; export const performEmergencyCleanup = async () => {}; export const checkAndCleanCorruptedData = async () => {};',
  'src/utils/versionManager.ts': "export const V30_UPDATE_DONE_KEY = 'agendafacil_v30_update_done'; export const getCurrentVersion = () => '3.0.0'; export const hasCompletedV30Update = () => true; export const markV30UpdateCompleted = () => {}; export const shouldShowV30UpdatePrompt = () => false; export const getStoredVersion = () => '3.0.0'; export const setStoredVersion = () => {}; export const checkForUpdates = () => ({ hasUpdate: false, currentVersion: '3.0.0', newVersion: '3.0.0', forceUpdate: false, updateMessage: '' }); export const applyUpdate = async () => {}; export const forceCompleteCleanup = async () => {}; export const clearDeviceLocalDataForNewLogin = async () => {}; export const scheduleUpdateCheck = () => {}; export const clearUpdateCheckInterval = () => {};",
};

// O sistema escreve endereços como se morasse na raiz do site ("/booking/8549").
// Aqui cada leitura/escrita do endereço passa pelo "endereço da apresentação"
// (window.__afLoc, criado em apresentacaoCabeca.js), que soma o /apresentacao.
// Trechos trocados só na cópia da apresentação (o código de verdade não muda).
// Cada um precisa ser achado exatamente 1 vez; se o sistema mudar, a montagem
// para com erro em vez de publicar uma apresentação destravada.
const ENCAIXES = [
  {
    // Trava de seção: toda troca de tela do painel pergunta antes para a camada da apresentação.
    arquivo: '/src/pages/EstablishmentDashboard.tsx',
    de: "const [activeTab, setActiveTab] = useState<TabType>('appointments');",
    para: "const [activeTab, __apSetActiveTab] = useState<TabType>('appointments'); const setActiveTab = ((v: any) => { const g = (window as any).__afApresentacaoAba; if (typeof g === 'function') { const destino = typeof v === 'function' ? v(activeTab) : v; if (g(destino) === false) return; } __apSetActiveTab(v); }) as typeof __apSetActiveTab;",
  },
  {
    // Página inicial, endereço desconhecido e link curto: não desenham nada (a guarda das rotas manda para o painel).
    arquivo: '/src/App.tsx',
    de: '<Route path="/" element={<RootRoute />} />',
    para: '<Route path="/" element={null} />',
  },
  {
    arquivo: '/src/App.tsx',
    de: '<Route path="*" element={<NotFound />} />',
    para: '<Route path="*" element={null} />',
  },
  {
    arquivo: '/src/App.tsx',
    de: '<Route path="/:slug" element={<EstablishmentDirectBooking />} />',
    para: '<Route path="/:slug" element={null} />',
  },
  {
    // A comanda mostrava o dia anterior (17/12 aparecia como 16/12). Na apresentação aparece o dia certo.
    arquivo: '/src/components/AllProfessionalsAppointmentsView.tsx',
    de: "const formatDateSafe = (rawValue: unknown, fallback = 'Data não informada') => {",
    para: "const formatDateSafe = (rawValue: unknown, fallback = 'Data não informada') => { if (/^\\d{4}-\\d{2}-\\d{2}$/.test(String(rawValue || '').trim())) return String(rawValue).trim().split('-').reverse().join('/');",
  },
  // ── Páginas de agendamento: cada dia é um dia de verdade ──
  // No sistema real a barbearia de apresentação (8549) joga QUALQUER dia escolhido para o dia fixo
  // 17/12/2027, que é quase lotado de propósito (agenda cheia no painel). Na apresentação pública
  // isso fazia o visitante escolher outro dia e ver sempre os mesmos poucos horários, até aparecer
  // "esse dia já está lotado" em todos (reclamação do Lucas em 01/12/2026). Aqui as três páginas
  // de agendamento usam o dia que o visitante escolheu, com a agenda folgada desse dia.
  // O painel continua preso no dia fixo (isso não muda).
  {
    arquivo: '/src/pages/BookingChatPage.tsx',
    de: "import { resolveShowcaseDateKey } from '../utils/showcaseEstablishment';",
    para: 'const resolveShowcaseDateKey = (_id: unknown, dateKey: string): string => dateKey;',
  },
  {
    arquivo: '/src/pages/BookingSimplePage.tsx',
    de: "import { resolveShowcaseDateKey } from '../utils/showcaseEstablishment';",
    para: 'const resolveShowcaseDateKey = (_id: unknown, dateKey: string): string => dateKey;',
  },
  {
    arquivo: '/src/pages/BookingPage.tsx',
    de: "import { getShowcaseFixedDate, isShowcaseEstablishment, SHOWCASE_FIXED_DATE_KEY } from '../utils/showcaseEstablishment';",
    para: "const getShowcaseFixedDate = (): Date => new Date(); const isShowcaseEstablishment = (_e: unknown): boolean => false; const SHOWCASE_FIXED_DATE_KEY = '';",
  },
  {
    // Página chat, agendamento confirmado: no lugar do botão "Adicionar ao Google Agenda" entra o aviso
    // de que o cliente é lembrado no WhatsApp 1 hora antes (pedido do Lucas, só na apresentação).
    arquivo: '/src/pages/BookingChatPage.tsx',
    de: /<a\s+href=\{calendarUrl\}[\s\S]*?Adicionar ao Google Agenda\s*<\/a>/,
    para: '<div className="rounded-2xl px-4 py-3 text-[15px] leading-snug" style={{ backgroundColor: \'rgba(37,211,102,0.16)\', color: WA.text, border: \'1px solid #25d366\' }}><p className="font-bold">📲 Não se preocupe!</p><p>Você será lembrado no seu WhatsApp <span className="font-bold">1 hora antes</span> do agendamento.</p></div>',
  },
  {
    // Sem os banners do topo (WhatsApp, receber antes, indique): o visitante não precisa ver.
    arquivo: '/src/pages/EstablishmentDashboard.tsx',
    de: 'const promoSlides = useMemo(() => {',
    para: 'const promoSlides = useMemo(() => { if ((window as any).__AF_APRESENTACAO__) return [];',
  },
  {
    // Sem a Meta Mensal no menu (lista principal).
    arquivo: '/src/components/Sidebar.tsx',
    de: "['notifications', 'top10-clientes', 'monthly-goal', 'appointments',",
    para: "['notifications', 'top10-clientes', 'appointments',",
  },
  {
    // Sem a Meta Mensal no menu (cartões do celular).
    arquivo: '/src/components/Sidebar.tsx',
    de: "...(isCollaboratorView\n        ? []\n        : [{\n          id: 'monthly-goal',",
    para: "...(true\n        ? []\n        : [{\n          id: 'monthly-goal',",
  },
  {
    // Lugar do "Saldo do dia" em destaque, logo abaixo dos números do dia.
    arquivo: '/src/components/AllProfessionalsAppointmentsView.tsx',
    de: '{/* 📸 Postar story — bem visível, entre os números do dia e a data */}',
    para: '<div data-af-apresentacao="saldo-do-dia" />\n        {/* 📸 Postar story — bem visível, entre os números do dia e a data */}',
  },
];

function enderecoDaApresentacao() {
  let achouRotas = false;
  const encaixados = new Set();
  return {
    name: 'af-apresentacao-endereco',
    enforce: 'pre',
    transform(codigo, id) {
      const limpo = id.split('?')[0].replace(/\\/g, '/');
      if (!limpo.startsWith(raizSrc) || !/\.(tsx?|jsx?)$/.test(limpo)) return null;
      let novo = codigo;
      if (novo.includes('window.location')) novo = novo.replace(/\bwindow\.location\b/g, 'window.__afLoc');
      if (limpo.endsWith('/src/App.tsx')) {
        const antes = novo;
        novo = novo.replace('<Router future=', `<Router basename="${BASE}" future=`);
        if (novo === antes) throw new Error('Apresentação: não achei o <Router future= no App.tsx para colocar o endereço base.');
        achouRotas = true;
      }
      for (const e of ENCAIXES) {
        if (!limpo.endsWith(e.arquivo)) continue;
        const ehPadrao = e.de instanceof RegExp;
        const nome = ehPadrao ? e.de.source : e.de;
        const vezes = ehPadrao ? (novo.match(new RegExp(e.de.source, 'g')) || []).length : novo.split(e.de).length - 1;
        if (vezes !== 1) throw new Error(`Apresentação: esperava achar 1 vez em ${e.arquivo} e achei ${vezes}: ${nome.slice(0, 60)}`);
        novo = ehPadrao ? novo.replace(new RegExp(e.de.source), () => e.para) : novo.split(e.de).join(e.para);
        encaixados.add(`${e.arquivo}|${nome}`);
      }
      return novo === codigo ? null : { code: novo, map: null };
    },
    buildEnd() {
      if (!achouRotas) throw new Error('Apresentação: o App.tsx não passou pela montagem (endereço base não aplicado).');
      if (encaixados.size !== ENCAIXES.length) throw new Error('Apresentação: alguma trava não foi encaixada na montagem.');
    },
  };
}

const cabeca = fs.readFileSync(path.join(aqui, 'src/apresentacaoCabeca.js'), 'utf8');
if (/<\/script/i.test(cabeca)) throw new Error('apresentacaoCabeca.js não pode conter a marca de fim de script.');

const AVISO_FALHA = '<div style="display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;background:#0b0b0c;color:#fff;font-family:system-ui,Arial,sans-serif;text-align:center"><div style="max-width:340px"><p style="font-size:18px;font-weight:700;margin:0 0 8px">Não deu para abrir a demonstração neste navegador.</p><p style="font-size:14px;color:#c9c9c9;margin:0">Abra este link no Chrome ou no Safari. Qualquer dúvida, chame a gente no WhatsApp.</p></div></div>';

function htmlDaApresentacao() {
  return [
    {
      name: 'af-apresentacao-html-antes',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          let h = html;
          // Tira todos os scripts, menos o do próprio sistema (type="module"):
          // Google, Mercado Pago, service worker e limpadores de cache não entram.
          h = h.replace(/<script\b(?![^>]*type="module")[^>]*>[\s\S]*?<\/script>/gi, '');
          // Sem "instalar como app" e sem aparecer no Google.
          h = h.replace(/<link\b[^>]*rel="manifest"[^>]*>/gi, '');
          h = h.replace(/<meta\b[^>]*property="og:url"[^>]*>/gi, '');
          h = h.replace(/<title>[\s\S]*?<\/title>/i, '<title>Agendei Fácil — Demonstração</title>');
          h = h.replace(/<head([^>]*)>/i, `<head$1>\n  <meta name="robots" content="noindex, nofollow">\n  <script>\n${cabeca}\n  </script>`);
          return h;
        },
      },
    },
    {
      name: 'af-apresentacao-html-depois',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          // O sistema só é carregado se o isolamento foi garantido (ver apresentacaoCabeca.js).
          const re = /<script type="module"([^>]*)\bsrc="([^"]+)"([^>]*)><\/script>/i;
          const m = html.match(re);
          if (!m) throw new Error('Apresentação: não achei o script principal no index.html montado.');
          const entrada = m[2];
          const carregador = `<script src="${BASE}/demo-chart.umd.js"></script>\n  <script>\n    (function () {\n      var ap = window.__AF_APRESENTACAO__;\n      if (ap && ap.ok) {\n        var s = document.createElement('script');\n        s.type = 'module';\n        s.crossOrigin = 'anonymous';\n        s.src = ${JSON.stringify(entrada)};\n        document.body.appendChild(s);\n      } else {\n        document.getElementById('root').innerHTML = ${JSON.stringify(AVISO_FALHA)};\n      }\n    })();\n  </script>`;
          let h = html.replace(re, '');
          h = h.replace(/<\/body>/i, `  ${carregador}\n</body>`);
          return h;
        },
      },
    },
  ];
}

export default defineConfig({
  root: raiz,
  base: `${BASE}/`,
  envDir: aqui, // não lê o .env de verdade: nenhuma chave real entra na apresentação
  publicDir: false, // as imagens do sistema já existem no site de verdade (mesmo endereço)
  plugins: [trocarPecas(TROCAS_APRESENTACAO), enderecoDaApresentacao(), react(), ...htmlDaApresentacao()],
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://offline.invalid'),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('offline'),
    'import.meta.env.VITE_MERCADOPAGO_PUBLIC_KEY': JSON.stringify(''),
    'import.meta.env.VITE_PAGARME_PUBLIC_KEY': JSON.stringify(''),
    'import.meta.env.VITE_PAGARME_API_KEY': JSON.stringify(''),
  },
  resolve: {
    alias: [
      { find: '@supabase/supabase-js', replacement: path.resolve(aqui, 'src/supabaseApresentacao.js') },
      { find: '@', replacement: path.resolve(raiz, 'src') },
    ],
    dedupe: ['react', 'react-dom'],
  },
  build: {
    outDir: process.env.AF_APRESENTACAO_SAIDA || path.resolve(aqui, 'saida-apresentacao'),
    emptyOutDir: true,
    sourcemap: false,
    minify: 'esbuild',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 20000,
    rollupOptions: {
      output: {
        assetFileNames: 'assets/[name]-[hash][extname]',
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
      },
    },
  },
});
