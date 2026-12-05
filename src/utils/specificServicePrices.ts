/**
 * Lista própria do profissional ("🔧 SERVIÇO ESPECÍFICO") x lista geral (tela "Serviços").
 *
 * Regra que já existe nas páginas de agendamento: quando o profissional tem lista própria,
 * o cliente que escolhe esse profissional vê SÓ ela, com o preço gravado nela. A lista
 * própria é uma cópia: mudar o preço na tela "Serviços" não muda a cópia.
 *
 * Caso real (dez/2026): barbeiros aumentaram o preço em "Serviços" e o cliente continuou
 * vendo o preço antigo. Este arquivo só COMPARA as duas listas e MONTA a lista nova quando
 * o dono pede para igualar. Nada aqui grava no banco nem muda regra de agendamento.
 */

export type SpecificServiceMatch = {
  professionalId: string;
  professionalName: string;
  /** Nome como está escrito na lista do profissional. */
  serviceName: string;
  /** Preço que o cliente vê hoje ao escolher esse profissional. */
  specificPrice: number;
};

export type SpecificPriceDifference = SpecificServiceMatch & {
  /** Preço do serviço de mesmo nome na tela "Serviços". */
  generalPrice: number;
};

export type SpecificPriceChange = {
  professionalId: string;
  serviceName: string;
  newPrice: number;
};

/** "Degradê  " e "degrade" são o mesmo serviço. */
export const normalizeServiceName = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const toCents = (value: unknown): number => Math.round(Number(value || 0) * 100);

const specificList = (professional: any): any[] =>
  Array.isArray(professional?.specific_services) ? professional.specific_services : [];

const specificName = (service: any): string => String(service?.name || service?.service_name || '').trim();

const specificPriceOf = (service: any): number => Number(service?.price ?? service?.service_price ?? 0);

const professionalIdOf = (professional: any): string => String(professional?.id || '').trim();

const professionalNameOf = (professional: any): string => String(professional?.name || '').trim() || 'Profissional';

/** Profissionais que têm lista própria (o cliente vê só ela ao escolher o profissional). */
export function professionalsWithOwnServiceList(professionals: any[] | null | undefined): Array<{ id: string; name: string; count: number }> {
  return (Array.isArray(professionals) ? professionals : [])
    .map((professional) => ({
      id: professionalIdOf(professional),
      name: professionalNameOf(professional),
      count: specificList(professional).filter((service) => specificName(service)).length,
    }))
    .filter((item) => item.id && item.count > 0);
}

/** Em quais listas próprias existe um serviço com este nome (e por quanto). */
export function findSpecificServicesByName(professionals: any[] | null | undefined, serviceName: unknown): SpecificServiceMatch[] {
  const wanted = normalizeServiceName(serviceName);
  if (!wanted) return [];
  const found: SpecificServiceMatch[] = [];
  for (const professional of Array.isArray(professionals) ? professionals : []) {
    const professionalId = professionalIdOf(professional);
    if (!professionalId) continue;
    for (const service of specificList(professional)) {
      const name = specificName(service);
      if (normalizeServiceName(name) !== wanted) continue;
      found.push({ professionalId, professionalName: professionalNameOf(professional), serviceName: name, specificPrice: specificPriceOf(service) });
    }
  }
  return found;
}

/**
 * Serviços que estão nas duas listas com preço diferente.
 * Se a lista geral tem dois serviços com o mesmo nome e preços diferentes, não dá para saber
 * qual é o "certo": esse nome fica de fora (melhor não avisar do que avisar errado).
 */
export function findSpecificPriceDifferences(
  professionals: any[] | null | undefined,
  generalServices: Array<{ name?: unknown; price?: unknown }> | null | undefined
): SpecificPriceDifference[] {
  const generalPrices = new Map<string, Set<number>>();
  for (const service of Array.isArray(generalServices) ? generalServices : []) {
    const key = normalizeServiceName(service?.name);
    if (!key) continue;
    const prices = generalPrices.get(key) || new Set<number>();
    prices.add(toCents(service?.price));
    generalPrices.set(key, prices);
  }

  const differences: SpecificPriceDifference[] = [];
  for (const professional of Array.isArray(professionals) ? professionals : []) {
    const professionalId = professionalIdOf(professional);
    if (!professionalId) continue;
    for (const service of specificList(professional)) {
      const name = specificName(service);
      const prices = generalPrices.get(normalizeServiceName(name));
      if (!prices || prices.size !== 1) continue;
      const generalCents = Array.from(prices)[0];
      const specificPrice = specificPriceOf(service);
      if (generalCents <= 0 || toCents(specificPrice) === generalCents) continue;
      differences.push({
        professionalId,
        professionalName: professionalNameOf(professional),
        serviceName: name,
        specificPrice,
        generalPrice: generalCents / 100,
      });
    }
  }
  return differences;
}

/**
 * Devolve uma cópia dos profissionais com o preço novo nas listas próprias pedidas.
 * Mexe SÓ no preço dos serviços pedidos; todo o resto do profissional fica igual.
 * Preço inválido ou zero é ignorado: serviço com preço zero some da página do cliente.
 */
export function applySpecificPrices<T>(professionals: T[], changes: SpecificPriceChange[]): { professionals: T[]; changed: number } {
  const wanted = new Map<string, number>();
  for (const change of Array.isArray(changes) ? changes : []) {
    const price = Number(change?.newPrice);
    const professionalId = String(change?.professionalId || '').trim();
    const serviceKey = normalizeServiceName(change?.serviceName);
    if (!professionalId || !serviceKey || !Number.isFinite(price) || price <= 0) continue;
    wanted.set(`${professionalId}|${serviceKey}`, price);
  }
  if (wanted.size === 0) return { professionals, changed: 0 };

  let changed = 0;
  const next = (Array.isArray(professionals) ? professionals : []).map((professional: any) => {
    const professionalId = professionalIdOf(professional);
    const list = specificList(professional);
    if (!professionalId || list.length === 0) return professional;
    let touched = false;
    const nextList = list.map((service: any) => {
      const price = wanted.get(`${professionalId}|${normalizeServiceName(specificName(service))}`);
      if (price === undefined || toCents(specificPriceOf(service)) === toCents(price)) return service;
      touched = true;
      changed += 1;
      const updated: any = { ...service };
      // Dados antigos podem guardar o preço em "service_price": atualiza o campo que existir.
      if ('service_price' in updated && !('price' in updated)) updated.service_price = price;
      else {
        updated.price = price;
        if ('service_price' in updated) updated.service_price = price;
      }
      return updated;
    });
    return touched ? { ...professional, specific_services: nextList } : professional;
  });
  return { professionals: next as T[], changed };
}
