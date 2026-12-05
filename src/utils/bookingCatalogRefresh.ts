/**
 * Página de agendamento que ficou ABERTA (aba esquecida, app na tela inicial do celular):
 * ela buscava os serviços uma única vez, ao abrir. Se o dono mudasse um preço depois, o
 * cliente continuava vendo o preço antigo até fechar e abrir de novo ("parece cache").
 *
 * O que este arquivo faz: quando o cliente VOLTA para a página, ela relê serviços e preços.
 * Só isso. Regras de segurança (as três páginas seguem as mesmas):
 *  - só relê se o cliente ainda está no começo (cada página diz quando é seguro) — nunca
 *    no meio de um agendamento nem de um pagamento;
 *  - no máximo uma vez a cada MIN_INTERVAL_MS;
 *  - se a busca falhar ou voltar vazia, fica tudo como estava;
 *  - se nada mudou, não mexe na tela (devolve o MESMO objeto).
 *
 * Chave para desligar tudo de uma vez: RELER_SERVICOS_AO_VOLTAR.
 */
import { useEffect, useRef } from 'react';

export const RELER_SERVICOS_AO_VOLTAR = true;

const MIN_INTERVAL_MS = 30_000;

/**
 * Chama `refresh` quando a pessoa volta para a página (troca de aba, reabre o app, volta
 * pelo histórico). Nunca chama em paralelo e respeita o intervalo mínimo.
 */
export function useRefreshOnReturn(refresh: () => void | Promise<void>, enabled = true): void {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    if (!RELER_SERVICOS_AO_VOLTAR || !enabled) return;
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    let lastRun = Date.now(); // a página acabou de carregar: dados novos
    let running = false;

    const maybeRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (running || Date.now() - lastRun < MIN_INTERVAL_MS) return;
      running = true;
      lastRun = Date.now();
      Promise.resolve()
        .then(() => refreshRef.current())
        .catch(() => {
          // Reler é um extra: se falhar, a página segue com o que já tinha.
        })
        .finally(() => {
          running = false;
        });
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) maybeRefresh();
    };

    document.addEventListener('visibilitychange', maybeRefresh);
    window.addEventListener('focus', maybeRefresh);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', maybeRefresh);
      window.removeEventListener('focus', maybeRefresh);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [enabled]);
}

type FreshCatalog = {
  /** Lista que o cliente vê (serviços das categorias ou, sem categoria, a lista antiga). */
  services_with_prices?: any[] | null;
  /** Só a página completa guarda a lista antiga separada. */
  legacy_services_with_prices?: any[] | null;
  /** Só interessa a lista própria de cada profissional (specific_services). */
  professionals?: any[] | null;
};

const idOf = (item: any): string => String(item?.id || '').trim();

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Devolve o estabelecimento com serviços/preços novos. Troca SÓ:
 *  - services_with_prices (se a lista nova não veio vazia);
 *  - legacy_services_with_prices (se a página guarda e a nova veio);
 *  - specific_services de cada profissional que já estava na página (se veio na busca).
 * Horários, bloqueios, pagamento e todo o resto ficam exatamente como estavam.
 * Se nada mudou, devolve o mesmo objeto recebido (a tela nem redesenha).
 */
export function mergeFreshCatalog<T extends Record<string, any>>(current: T | null | undefined, fresh: FreshCatalog | null | undefined): T | null | undefined {
  if (!current || !fresh) return current;

  let changed = false;
  const next: Record<string, any> = { ...current };

  const freshServices = Array.isArray(fresh.services_with_prices) ? fresh.services_with_prices : null;
  if (freshServices && freshServices.length > 0 && !sameJson(current.services_with_prices, freshServices)) {
    next.services_with_prices = freshServices;
    changed = true;
  }

  if (
    'legacy_services_with_prices' in current &&
    Array.isArray(fresh.legacy_services_with_prices) &&
    !sameJson(current.legacy_services_with_prices, fresh.legacy_services_with_prices)
  ) {
    next.legacy_services_with_prices = fresh.legacy_services_with_prices;
    changed = true;
  }

  if (Array.isArray(current.professionals) && Array.isArray(fresh.professionals) && fresh.professionals.length > 0) {
    const freshById = new Map<string, any>();
    for (const professional of fresh.professionals) {
      const id = idOf(professional);
      if (id) freshById.set(id, professional);
    }
    let professionalsChanged = false;
    const nextProfessionals = current.professionals.map((professional: any) => {
      const freshProfessional = freshById.get(idOf(professional));
      // Só troca quando a busca trouxe a lista própria desse profissional (array, mesmo vazio).
      if (!freshProfessional || !Array.isArray(freshProfessional.specific_services)) return professional;
      const currentList = Array.isArray(professional?.specific_services) ? professional.specific_services : [];
      if (sameJson(currentList, freshProfessional.specific_services)) return professional;
      professionalsChanged = true;
      return { ...professional, specific_services: freshProfessional.specific_services };
    });
    if (professionalsChanged) {
      next.professionals = nextProfessionals;
      changed = true;
    }
  }

  return changed ? (next as T) : current;
}
