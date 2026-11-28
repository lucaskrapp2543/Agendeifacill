/**
 * Oferta de um adicional do plano novo (sistema + adicionais), para dentro do painel do barbeiro.
 *
 * Aparece quando ele tenta usar uma função que não está no plano dele. É o momento em que ele
 * QUIS usar, então não é um aviso de erro: é uma oferta (imagem, o que faz, preço e um botão só).
 * Pedido do Lucas em 28/11/2026.
 *
 * - `ModuloOfertaModal`: o cartão que abre por cima da tela (no celular sobe de baixo).
 * - `ModuloOfertaFaixa`: a chamada que fica fixa dentro da tela da função (ex.: tela do WhatsApp).
 *
 * Cartões CLAROS de propósito (saltam do painel escuro), com a cor de cada texto escrita,
 * para nada sumir. Textos, preço e imagem vêm de src/lib/planoModulos.ts.
 */
import { MessageCircle } from 'lucide-react';
import { infoDoModulo, linkParaAtivarModulo, precoEmReais, type ModuloKey } from '../lib/planoModulos';

const VERDE = '#0A7C55';

export function ModuloOfertaModal({ modulo, onClose }: { modulo: ModuloKey | null; onClose: () => void }) {
  if (!modulo) return null;
  const info = infoDoModulo(modulo);
  if (!info) return null;

  return (
    <div
      className="fixed inset-0 z-[131] flex items-end sm:items-center justify-center bg-black/75 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-sm overflow-y-auto overscroll-contain rounded-3xl bg-white text-gray-900 shadow-2xl"
        style={{ maxHeight: '92vh', WebkitOverflowScrolling: 'touch' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={info.nome}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/5 text-base text-gray-600 hover:bg-black/10"
          aria-label="Fechar"
          title="Fechar"
        >
          ✕
        </button>

        <div className="px-5 pb-4 pt-7 text-center" style={{ background: 'linear-gradient(180deg,#DFF8EA 0%,#FFFFFF 100%)' }}>
          <img
            src={info.imagem}
            alt=""
            width={88}
            height={88}
            className="mx-auto h-[88px] w-[88px] rounded-[24px] object-cover shadow-lg"
            style={{ background: '#0B1711' }}
          />
          {info.destaque ? (
            <div className="mt-3">
              <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-amber-800">
                🔥 {info.destaque}
              </span>
            </div>
          ) : null}
          <div className="mt-3 text-[11px] font-extrabold uppercase tracking-[0.14em] text-emerald-700">Libere na sua barbearia</div>
          <div className="mt-1 text-[22px] font-extrabold leading-tight text-gray-900">{info.nome}</div>
          <div className="mt-2 text-[15px] leading-snug text-gray-600">{info.resumo}</div>
        </div>

        <div className="px-5 pb-5">
          <ul className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
            {info.itens.map((item) => (
              <li key={item} className="flex items-start gap-1.5 text-[13px] font-semibold leading-snug text-gray-800">
                <span className="text-emerald-600">✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-end justify-center gap-1.5">
            <span className="pb-1 text-sm font-semibold text-gray-500">por só</span>
            <span className="text-[32px] font-extrabold leading-none text-emerald-700">+ R$ {precoEmReais(info.precoCents)}</span>
            <span className="pb-1 text-sm font-semibold text-gray-500">/mês</span>
          </div>

          <a
            href={linkParaAtivarModulo(modulo)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-4 text-center text-[17px] font-extrabold text-white shadow-lg"
            style={{ background: VERDE }}
          >
            <MessageCircle className="h-5 w-5" />
            Quero ativar agora
          </a>
          <div className="mt-2 text-center text-xs leading-relaxed text-gray-500">
            Você chama no WhatsApp e a gente ativa para você. Sem fidelidade.
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mt-1 w-full py-2 text-center text-sm font-semibold text-gray-500 hover:text-gray-700"
          >
            Agora não
          </button>
        </div>
      </div>
    </div>
  );
}

/** Chamada fixa dentro da tela da função: deixa claro, logo no topo, que falta ativar o adicional. */
export function ModuloOfertaFaixa({ modulo, onAtivar }: { modulo: ModuloKey; onAtivar: () => void }) {
  const info = infoDoModulo(modulo);
  if (!info) return null;

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 text-gray-900 shadow-lg sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <img
          src={info.imagem}
          alt=""
          width={64}
          height={64}
          className="h-16 w-16 shrink-0 rounded-2xl object-cover"
          style={{ background: '#0B1711' }}
        />
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-emerald-700">
            Ainda não está no seu plano
          </div>
          <div className="mt-0.5 text-base font-extrabold leading-snug text-gray-900">{info.nome}</div>
          <div className="mt-1 text-sm leading-snug text-gray-600">
            {info.resumo} Por só <strong className="font-extrabold text-emerald-700">+ R$ {precoEmReais(info.precoCents)}/mês</strong>.
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onAtivar}
        className="w-full shrink-0 rounded-xl px-5 py-3 text-center text-[15px] font-extrabold text-white shadow sm:w-auto"
        style={{ background: VERDE }}
      >
        Quero ativar
      </button>
    </div>
  );
}
