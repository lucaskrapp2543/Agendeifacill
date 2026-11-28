/**
 * PLANO NOVO (28/11/2026, pedido do Lucas): o sistema custa R$ 29,90/mês e o que for a mais
 * é ADICIONAL pago à parte. A pessoa marca os adicionais na página /assinar e o botão leva
 * para o link de pagamento daquela combinação.
 *
 * Por que uma oferta por combinação (e não "order bump" da Cakto): a Cakto não garante que o
 * order bump seja cobrado de novo nos meses seguintes. Com uma oferta por combinação, a
 * assinatura já nasce com o valor certo e renova nesse mesmo valor.
 *
 * Este arquivo serve para o navegador (página de venda, painel) e para o servidor (criação da
 * conta). Nada aqui é segredo.
 *
 * PARA MUDAR UM PREÇO: mudar aqui E na oferta correspondente dentro da Cakto
 * (produto "Agendei Fácil" → Ofertas). Os dois têm que bater.
 *
 * CLIENTE ANTIGO NÃO MUDA: quem já tem conta continua com tudo que tinha. As colunas dos
 * adicionais nascem "ligado" para todo mundo; só a conta criada por uma destas ofertas novas
 * nasce com os adicionais que a pessoa não pagou desligados.
 */

export type ModuloKey = 'whatsapp' | 'assinaturas' | 'estoque';

/** O sistema, sem adicional nenhum. */
export const PLANO_BASE = {
  nome: 'Agendei Fácil',
  precoCents: 2990,
} as const;

export interface ModuloInfo {
  key: ModuloKey;
  /** Letra usada para montar o nome da combinação (ver OFERTAS). */
  letra: string;
  /** Coluna em `establishments` que guarda ligado/desligado. */
  coluna: 'modulo_whatsapp' | 'modulo_assinaturas' | 'modulo_estoque';
  nome: string;
  /** Nome curto, para botões e avisos. */
  nomeCurto: string;
  /** Uma frase curta: o que a pessoa ganha. */
  resumo: string;
  /** Uma frase curta: o que ela fica sem se não marcar. */
  semEle: string;
  /** O que o adicional faz, em poucas palavras cada (vira "etiquetas" na tela). */
  itens: string[];
  /**
   * Imagem do adicional (em public/lp, gerada em 28/11/2026).
   * Para trocar uma imagem, usar NOME NOVO (v3, v4...): o site guarda .webp por 1 ano no navegador.
   */
  imagem: string;
  /** Selo de destaque, se tiver (ex.: "Mais usado"). */
  destaque?: string;
  precoCents: number;
}

/** Os adicionais, na ordem em que aparecem na tela. */
export const MODULOS: readonly ModuloInfo[] = [
  {
    key: 'whatsapp',
    letra: 'w',
    coluna: 'modulo_whatsapp',
    nome: 'Lembretes automáticos no WhatsApp',
    nomeCurto: 'WhatsApp',
    resumo: 'O sistema avisa seu cliente sozinho, pelo WhatsApp da sua barbearia.',
    semEle: 'Sem ele, o cliente não recebe lembrete e você avisa um por um.',
    // As mesmas automações da tela "WhatsApp: lembretes e mensagens" do painel (conferido em 28/11/2026).
    itens: [
      'Confirmação na hora',
      'Lembrete antes do horário',
      'Parabéns no aniversário',
      'Chama quem sumiu',
      'Aviso de cancelamento',
      'Responde com seu link',
    ],
    imagem: '/lp/adicional-whatsapp-v2.webp',
    destaque: 'Mais usado',
    precoCents: 1500,
  },
  {
    key: 'assinaturas',
    letra: 'a',
    coluna: 'modulo_assinaturas',
    nome: 'Assinatura para seus clientes',
    nomeCurto: 'Assinatura',
    resumo: 'Seu cliente paga por mês e você tem dinheiro certo todo mês.',
    semEle: 'Sem ele, você não vende plano mensal pelo sistema.',
    itens: ['Planos mensais', 'Controle dos atendimentos', 'Renda todo mês'],
    imagem: '/lp/adicional-assinatura-v2.webp',
    precoCents: 1000,
  },
  {
    key: 'estoque',
    letra: 'e',
    coluna: 'modulo_estoque',
    nome: 'Estoque e venda de produtos',
    nomeCurto: 'Estoque',
    resumo: 'Venda pomada, shampoo e bebida junto com o corte.',
    semEle: 'Sem ele, produto vendido não entra no sistema.',
    itens: ['Cadastro de produtos', 'Controle de estoque', 'Venda na comanda'],
    imagem: '/lp/adicional-estoque-v2.webp',
    precoCents: 990,
  },
];

export type SelecaoDeModulos = Partial<Record<ModuloKey, boolean>>;

/**
 * Uma oferta da Cakto para cada combinação. A chave junta as letras dos adicionais marcados,
 * sempre na ordem de MODULOS ('' = só o sistema; 'wae' = tudo).
 * `codigo` é o final do link de pagamento (pay.cakto.com.br/<codigo>).
 * Criadas em 28/11/2026 dentro do produto "Agendei Fácil" (d6f5a722-...), todas mensais.
 */
const OFERTAS: Readonly<Record<string, { codigo: string; precoCents: number }>> = {
  '': { codigo: 'pc637tb', precoCents: 2990 },
  w: { codigo: 's7mih9q', precoCents: 4490 },
  a: { codigo: '38p3b3d', precoCents: 3990 },
  e: { codigo: 'cphhdzt', precoCents: 3980 },
  wa: { codigo: '8b5z8r8', precoCents: 5490 },
  we: { codigo: '8jv56pk', precoCents: 5480 },
  ae: { codigo: '7cygwyz', precoCents: 4980 },
  wae: { codigo: 'iekm7g9', precoCents: 6480 },
};

const CAKTO_PAY_URL = 'https://pay.cakto.com.br/';

/** Taxa de serviço que a Cakto pode somar no pagamento (R$ 0,99). Só para reconhecer a compra pelo valor. */
const TAXA_CAKTO_CENTS = 99;

/** Rota da página onde a pessoa escolhe os adicionais. */
export const ASSINAR_PATH = '/assinar';

export const chaveDaSelecao = (selecao: SelecaoDeModulos): string =>
  MODULOS.filter((m) => Boolean(selecao?.[m.key]))
    .map((m) => m.letra)
    .join('');

const modulosDaChave = (chave: string): Record<ModuloKey, boolean> => {
  const saida = {} as Record<ModuloKey, boolean>;
  MODULOS.forEach((m) => {
    saida[m.key] = chave.includes(m.letra);
  });
  return saida;
};

/** Soma do sistema com os adicionais marcados, em centavos. */
export const totalDaSelecaoCents = (selecao: SelecaoDeModulos): number =>
  MODULOS.reduce<number>((soma, m) => soma + (selecao?.[m.key] ? m.precoCents : 0), PLANO_BASE.precoCents);

export interface OfertaDoPlano {
  chave: string;
  codigo: string;
  url: string;
  precoCents: number;
  modulos: Record<ModuloKey, boolean>;
}

/** A oferta (link de pagamento e valor) da combinação marcada. */
export function ofertaDaSelecao(selecao: SelecaoDeModulos): OfertaDoPlano {
  const chave = chaveDaSelecao(selecao);
  const oferta = OFERTAS[chave] || OFERTAS[''];
  const chaveFinal = OFERTAS[chave] ? chave : '';
  return {
    chave: chaveFinal,
    codigo: oferta.codigo,
    url: CAKTO_PAY_URL + oferta.codigo,
    precoCents: oferta.precoCents,
    modulos: modulosDaChave(chaveFinal),
  };
}

/** Todas as ofertas novas (para conferência e testes). */
export const todasAsOfertas = (): OfertaDoPlano[] =>
  Object.keys(OFERTAS).map((chave) => ({
    chave,
    codigo: OFERTAS[chave].codigo,
    url: CAKTO_PAY_URL + OFERTAS[chave].codigo,
    precoCents: OFERTAS[chave].precoCents,
    modulos: modulosDaChave(chave),
  }));

/** É o link de pagamento de uma das ofertas novas? (usado pelo pixel da página de venda) */
export const ehLinkDeOfertaDoPlano = (url: unknown): boolean => {
  const texto = String(url ?? '');
  return Object.keys(OFERTAS).some((chave) => texto === CAKTO_PAY_URL + OFERTAS[chave].codigo);
};

const limparCodigo = (valor: unknown): string => String(valor ?? '').trim().toLowerCase();

/**
 * Descobre o que a pessoa comprou, a partir do aviso da Cakto.
 * 1º pelo código da oferta; se a Cakto mandar o código em outro formato, pelo valor pago
 * (os oito valores são diferentes entre si, com ou sem a taxa de R$ 0,99).
 *
 * Devolve `null` quando NÃO é uma das ofertas novas (oferta antiga de R$ 67,90 ou qualquer
 * coisa não reconhecida). Nesse caso a conta nasce com tudo liberado, como sempre foi:
 * na dúvida, nunca trancar quem pagou.
 */
export function modulosDaCompra(compra: {
  offerId?: unknown;
  amountCents?: unknown;
}): { chave: string; modulos: Record<ModuloKey, boolean>; achadoPor: 'oferta' | 'valor' } | null {
  const id = limparCodigo(compra?.offerId);
  if (id) {
    const semSufixo = id.split('_')[0];
    const chave = Object.keys(OFERTAS).find((c) => OFERTAS[c].codigo === id || OFERTAS[c].codigo === semSufixo);
    if (chave !== undefined) return { chave, modulos: modulosDaChave(chave), achadoPor: 'oferta' };
  }
  const valor = Math.round(Number(compra?.amountCents));
  if (Number.isFinite(valor) && valor > 0) {
    const chave = Object.keys(OFERTAS).find(
      (c) => OFERTAS[c].precoCents === valor || OFERTAS[c].precoCents + TAXA_CAKTO_CENTS === valor
    );
    if (chave !== undefined) return { chave, modulos: modulosDaChave(chave), achadoPor: 'valor' };
  }
  return null;
}

/** Os campos de `establishments` para gravar o que foi comprado. */
export function colunasDosModulos(modulos: Record<ModuloKey, boolean>): Record<string, boolean> {
  const saida: Record<string, boolean> = {};
  MODULOS.forEach((m) => {
    saida[m.coluna] = Boolean(modulos[m.key]);
  });
  return saida;
}

export const infoDoModulo = (key: ModuloKey): ModuloInfo => MODULOS.find((m) => m.key === key) as ModuloInfo;

/**
 * O adicional está ligado nesta barbearia?
 * Só conta como DESLIGADO quando a coluna existe e está `false`. Sem a coluna, sem valor ou
 * sem a barbearia carregada, vale "ligado": conta antiga nunca perde nada por engano.
 */
export function moduloLigado(establishment: unknown, key: ModuloKey): boolean {
  const info = infoDoModulo(key);
  if (!info || !establishment || typeof establishment !== 'object') return true;
  return (establishment as Record<string, unknown>)[info.coluna] !== false;
}

/** Qual adicional libera cada tela do painel. Tela que não está aqui não depende de adicional. */
const MODULO_DA_ABA: Readonly<Record<string, ModuloKey>> = {
  subscribers: 'assinaturas',
  products: 'estoque',
  'whatsapp-reminders': 'whatsapp',
};

export const moduloDaAba = (aba: string): ModuloKey | null => MODULO_DA_ABA[aba] || null;

/** Devolve o adicional que está travando a tela (ou `null` se a tela está liberada). */
export function moduloQueTravaAba(establishment: unknown, aba: string): ModuloKey | null {
  const key = moduloDaAba(aba);
  return key && !moduloLigado(establishment, key) ? key : null;
}

/** 2990 → "29,90" */
export const precoEmReais = (cents: number): string => (Math.round(cents) / 100).toFixed(2).replace('.', ',');

/** WhatsApp do suporte (o mesmo da página de venda) com a mensagem de quem quer ligar um adicional. */
export const linkParaAtivarModulo = (key: ModuloKey): string => {
  const info = infoDoModulo(key);
  const mensagem = `Quero ativar o adicional "${info.nome}" na minha barbearia`;
  return `https://wa.me/5548991265320?text=${encodeURIComponent(mensagem)}`;
};
