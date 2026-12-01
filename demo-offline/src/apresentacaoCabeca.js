// ════════════════════════════════════════════════════════════════════════
// PÁGINA DE APRESENTAÇÃO (agendeifacil.com/apresentacao)
//
// Este trecho roda ANTES do sistema, dentro da página de apresentação.
// A apresentação mora no MESMO endereço do site de verdade, então ele garante
// que ela não encosta em nada do site real:
//   1. tudo que a apresentação guarda no navegador ganha um nome próprio
//      (não mexe no login nem nas preferências de quem é cliente);
//   2. ela não apaga cache, não mexe em service worker, cookie ou banco do
//      navegador;
//   3. os endereços internos ("/dashboard", "/booking/...") viram
//      "/apresentacao/dashboard", "/apresentacao/booking/...".
// Se o isolamento não puder ser garantido, o sistema NÃO é carregado.
// ════════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  var W = window;
  var BASE = '/apresentacao';
  var PREFIXO = 'afdemo:';
  var real = W.location;
  var CODIGO = '8549';

  W.__AF_APRESENTACAO__ = { base: BASE, ok: false, motivo: '' };

  // ── 1. Guardar dados com nome próprio ───────────────────────────────────
  var P = W.Storage && W.Storage.prototype;
  var nGet = P && P.getItem; var nSet = P && P.setItem; var nRem = P && P.removeItem; var nKey = P && P.key;
  var nLenDesc = P && Object.getOwnPropertyDescriptor(P, 'length');
  var nLen = nLenDesc && nLenDesc.get;

  function verdadeiro(nome) {
    var desc = null;
    try { desc = Object.getOwnPropertyDescriptor(W, nome) || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(W), nome); } catch (e) { desc = null; }
    try { return desc && desc.get ? desc.get.call(W) : W[nome]; } catch (e) { return null; }
  }

  function criarIsolado(bruto) {
    var mem = Object.create(null);
    var usaReal = false;
    try {
      if (bruto && nSet && nRem) { nSet.call(bruto, PREFIXO + '~', '1'); nRem.call(bruto, PREFIXO + '~'); usaReal = true; }
    } catch (e) { usaReal = false; }
    function chaves() {
      if (!usaReal) return Object.keys(mem);
      var out = [];
      try {
        var n = nLen.call(bruto);
        for (var i = 0; i < n; i += 1) { var k = nKey.call(bruto, i); if (k && k.indexOf(PREFIXO) === 0) out.push(k.slice(PREFIXO.length)); }
      } catch (e) { /* ignora */ }
      return out;
    }
    var api = {
      getItem: function (k) {
        k = String(k);
        if (!usaReal) return k in mem ? mem[k] : null;
        try { return nGet.call(bruto, PREFIXO + k); } catch (e) { return null; }
      },
      setItem: function (k, v) {
        k = String(k); v = String(v);
        if (!usaReal) { mem[k] = v; return; }
        try { nSet.call(bruto, PREFIXO + k, v); } catch (e) { /* sem espaço: ignora */ }
      },
      removeItem: function (k) {
        k = String(k);
        if (!usaReal) { delete mem[k]; return; }
        try { nRem.call(bruto, PREFIXO + k); } catch (e) { /* ignora */ }
      },
      clear: function () { var ks = chaves(); for (var i = 0; i < ks.length; i += 1) api.removeItem(ks[i]); },
      key: function (i) { var ks = chaves(); return i >= 0 && i < ks.length ? ks[i] : null; },
    };
    Object.defineProperty(api, 'length', { configurable: true, enumerable: false, get: function () { return chaves().length; } });
    if (typeof Proxy !== 'function') return api;
    return new Proxy(api, {
      get: function (t, p) { if (p in t) return t[p]; return typeof p === 'string' ? (t.getItem(p) === null ? undefined : t.getItem(p)) : undefined; },
      set: function (t, p, v) { if (typeof p === 'string') t.setItem(p, v); return true; },
      has: function (t, p) { return p in t || (typeof p === 'string' && t.getItem(p) !== null); },
      deleteProperty: function (t, p) { if (typeof p === 'string') t.removeItem(p); return true; },
      ownKeys: function () { return chaves(); },
      getOwnPropertyDescriptor: function (t, p) {
        if (typeof p !== 'string') return undefined;
        var v = t.getItem(p);
        return v === null ? undefined : { value: v, writable: true, enumerable: true, configurable: true };
      },
    });
  }

  var brutoLocal = verdadeiro('localStorage');
  var brutoSessao = verdadeiro('sessionStorage');
  var L = criarIsolado(brutoLocal);
  var S = criarIsolado(brutoSessao);
  try { Object.defineProperty(W, 'localStorage', { configurable: true, enumerable: true, get: function () { return L; } }); } catch (e) { /* confere abaixo */ }
  try { Object.defineProperty(W, 'sessionStorage', { configurable: true, enumerable: true, get: function () { return S; } }); } catch (e) { /* confere abaixo */ }

  var trocou = false;
  try { trocou = W.localStorage === L && W.sessionStorage === S; } catch (e) { trocou = false; }
  if (!trocou && P && nGet && nSet && nRem && nKey && nLen) {
    // Plano B: o navegador não deixou trocar a "caixa". Então as próprias
    // funções de guardar passam a usar o nome próprio.
    try {
      var escolher = function (obj) { return obj === brutoSessao ? S : L; };
      P.getItem = function (k) { return escolher(this).getItem(k); };
      P.setItem = function (k, v) { return escolher(this).setItem(k, v); };
      P.removeItem = function (k) { return escolher(this).removeItem(k); };
      P.clear = function () { return escolher(this).clear(); };
      P.key = function (i) { return escolher(this).key(i); };
      Object.defineProperty(P, 'length', { configurable: true, get: function () { return escolher(this).length; } });
    } catch (e) { /* confere abaixo */ }
  }
  // Prova real: grava pelo caminho que o sistema usa e olha se vazou para o site de verdade.
  function semVazar(nome, bruto) {
    try {
      var caixa = W[nome];
      caixa.setItem('~prova', '1');
      var vazou = false;
      try { vazou = !!bruto && nGet.call(bruto, '~prova') !== null; } catch (e) { vazou = false; }
      if (vazou) { try { nRem.call(bruto, '~prova'); } catch (e) { /* ignora */ } }
      var leu = caixa.getItem('~prova') === '1';
      caixa.removeItem('~prova');
      return leu && !vazou;
    } catch (e) { return false; }
  }
  if (!semVazar('localStorage', brutoLocal) || !semVazar('sessionStorage', brutoSessao)) {
    W.__AF_APRESENTACAO__.motivo = 'isolamento';
    return; // sem isolamento garantido, o sistema não carrega
  }

  // ── 2. Não mexer em nada do site de verdade ─────────────────────────────
  try { if (W.ServiceWorkerRegistration) W.ServiceWorkerRegistration.prototype.unregister = function () { return Promise.resolve(false); }; } catch (e) { /* ignora */ }
  try { if (W.ServiceWorkerContainer) W.ServiceWorkerContainer.prototype.register = function () { return Promise.reject(new Error('apresentacao')); }; } catch (e) { /* ignora */ }
  try { if (W.CacheStorage) W.CacheStorage.prototype.delete = function () { return Promise.resolve(false); }; } catch (e) { /* ignora */ }
  try {
    if (W.IDBFactory) {
      W.IDBFactory.prototype.deleteDatabase = function () {
        var pedido = { result: undefined, error: null, onsuccess: null, onerror: null, onblocked: null, readyState: 'done' };
        setTimeout(function () { try { if (typeof pedido.onsuccess === 'function') pedido.onsuccess({ target: pedido }); } catch (e) { /* ignora */ } }, 0);
        return pedido;
      };
    }
  } catch (e) { /* ignora */ }
  try { Object.defineProperty(document, 'cookie', { configurable: true, get: function () { return ''; }, set: function () { /* a apresentação não grava cookie */ } }); } catch (e) { /* ignora */ }
  try { navigator.sendBeacon = function () { return true; }; } catch (e) { /* ignora */ }
  // Sem pedir permissão de notificação para quem só está olhando a demonstração.
  try { if (W.Notification) W.Notification.requestPermission = function () { return Promise.resolve('default'); }; } catch (e) { /* ignora */ }
  W.dataLayer = W.dataLayer || [];
  W.gtag = W.gtag || function () {};
  W.fbq = W.fbq || function () {};

  // ── 3. Endereços internos ───────────────────────────────────────────────
  function tirar(caminho) {
    if (caminho === BASE) return '/';
    return caminho.indexOf(BASE + '/') === 0 ? caminho.slice(BASE.length) : caminho;
  }
  // Recebe um endereço como o sistema escreve ("/booking/8549") e devolve o
  // endereço dentro da apresentação. Endereço de fora (WhatsApp etc.) não muda.
  function por(destino) {
    try {
      var texto = String(destino);
      if (/^(mailto:|tel:|sms:|whatsapp:|intent:|blob:|data:|javascript:|about:)/i.test(texto)) return texto;
      var u = new URL(texto, real.origin + tirar(real.pathname) + real.search);
      if (u.origin !== real.origin) return texto;
      if (u.pathname === BASE || u.pathname.indexOf(BASE + '/') === 0) return u.href;
      u.pathname = BASE + u.pathname;
      return u.href;
    } catch (e) { return String(destino); }
  }
  // Endereço de fora do site (WhatsApp, Mercado Pago...): na apresentação não abre.
  function ehFora(destino) {
    try {
      var t = String(destino);
      if (/^(blob:|data:|javascript:|about:)/i.test(t)) return false;
      if (/^(whatsapp:|intent:|tel:|sms:|mailto:)/i.test(t)) return true;
      return new URL(t, real.href).origin !== real.origin;
    } catch (e) { return false; }
  }
  function barrarFora(destino) {
    if (!ehFora(destino)) return false;
    try { W.dispatchEvent(new CustomEvent('af-apresentacao-fora', { detail: String(destino) })); } catch (e) { /* ignora */ }
    return true;
  }
  W.__afApresentacaoEhFora = ehFora;
  W.__afApresentacaoPor = por;
  W.__afApresentacaoTirar = tirar;

  var loc = {
    reload: function () { real.reload(); },
    replace: function (u) { if (barrarFora(u)) return; real.replace(por(u)); },
    assign: function (u) { if (barrarFora(u)) return; real.assign(por(u)); },
    toString: function () { return loc.href; },
  };
  Object.defineProperties(loc, {
    href: { get: function () { return real.origin + tirar(real.pathname) + real.search + real.hash; }, set: function (v) { if (barrarFora(v)) return; real.href = por(v); } },
    pathname: { get: function () { return tirar(real.pathname); } },
    origin: { get: function () { return real.origin + BASE; } },
    search: { get: function () { return real.search; }, set: function (v) { real.search = v; } },
    hash: { get: function () { return real.hash; }, set: function (v) { real.hash = v; } },
    host: { get: function () { return real.host; } },
    hostname: { get: function () { return real.hostname; } },
    port: { get: function () { return real.port; } },
    protocol: { get: function () { return real.protocol; } },
  });
  W.__afLoc = loc;

  try {
    var Hp = W.History.prototype;
    var empurrar = Hp.pushState; var trocar = Hp.replaceState;
    Hp.pushState = function (estado, titulo, url) { return url == null ? empurrar.call(this, estado, titulo) : empurrar.call(this, estado, titulo, por(url)); };
    Hp.replaceState = function (estado, titulo, url) { return url == null ? trocar.call(this, estado, titulo) : trocar.call(this, estado, titulo, por(url)); };
  } catch (e) { /* ignora */ }
  try {
    var abrir = W.open;
    W.open = function (url, alvo, opcoes) {
      if (url != null && url !== '' && barrarFora(url)) return null;
      return abrir.call(W, url == null || url === '' ? url : por(url), alvo, opcoes);
    };
  } catch (e) { /* ignora */ }

  // ── 4. Atalhos de entrada ───────────────────────────────────────────────
  var ATALHOS = {
    '/': '/dashboard/establishment',
    '/painel': '/dashboard/establishment',
    // Cada página abre por cima da vitrine das 3 páginas (com o botão de voltar e o do WhatsApp).
    '/pagina1': '/paginas#completa',
    '/pagina2': '/paginas#simples',
    '/pagina3': '/paginas#chat',
  };
  var dentro = tirar(real.pathname).replace(/\/+$/, '') || '/';
  var ehEntrada = dentro === '/' || dentro === '/painel' || dentro === '/paginas';
  if (ATALHOS[dentro]) {
    try { W.history.replaceState(null, '', BASE + ATALHOS[dentro]); } catch (e) { /* ignora */ }
    dentro = ATALHOS[dentro];
  }

  // ── 5. Recomeçar do zero ────────────────────────────────────────────────
  // Atualizou o painel, ou abriu o link depois de um tempo parado: tudo que foi
  // mexido some e os agendamentos voltam. (Abrir o link de novo em seguida não
  // apaga: assim o agendamento que o visitante acabou de fazer na página do
  // cliente ainda aparece no sino do painel.)
  var tipo = '';
  try { var nav = W.performance.getEntriesByType('navigation')[0]; tipo = (nav && nav.type) || ''; } catch (e) { tipo = ''; }
  var agora = Date.now();
  var ultima = Number(L.getItem('__ap_ultima') || 0);
  var noPainel = dentro.indexOf('/dashboard') === 0;
  var paradoHa = ultima ? agora - ultima : Infinity;
  var recomecar = (noPainel && tipo === 'reload') || (ehEntrada && paradoHa > 20 * 60 * 1000) || paradoHa > 3 * 60 * 60 * 1000;
  if (recomecar) { L.clear(); S.clear(); }
  L.setItem('__ap_ultima', String(agora));
  W.setInterval(function () { try { L.setItem('__ap_ultima', String(Date.now())); } catch (e) { /* ignora */ } }, 60000);

  W.__AF_DEMO_OFFLINE__ = true;
  W.__AF_APRESENTACAO__.ok = true;
})();
