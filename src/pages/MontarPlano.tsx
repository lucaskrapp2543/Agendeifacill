/**
 * /assinar — a pessoa monta o plano antes de pagar (28/11/2026, pedido do Lucas).
 *
 * O sistema (R$ 29,90/mês) já vem incluso. Embaixo ficam os adicionais: a pessoa marca os que
 * quiser e o botão leva para o link de pagamento DAQUELA combinação na Cakto. Depois de pagar,
 * ela cria a conta em /cadastrar e o sistema liga só o que foi pago.
 *
 * VISUAL (pedido do Lucas, 28/11/2026): página LIMPA, fundo claro igual ao pagamento da Cakto,
 * feita para celular. Três blocos bem separados: "Já incluso", "Adicionais" e "Resumo".
 * Cada adicional mostra só imagem, nome, uma frase e o preço; o resto abre em "Ver o que inclui".
 * Nada de barra de preço grudada na tela.
 *
 * Preços, nomes, textos e links ficam em src/lib/planoModulos.ts (um lugar só).
 * Página de venda: o pixel do Meta liga aqui (mesma regra da página inicial).
 * Todas as cores estão escritas uma a uma, para o texto nunca sumir.
 */
import { ArrowLeft, Check, ChevronDown, Lock, MessageCircle, ShieldCheck, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { iniciarPixel, pixelEvento, pixelEventoProprio, pixelPageView } from '../lib/metaPixel';
import {
  MODULOS,
  PLANO_BASE,
  ofertaDaSelecao,
  precoEmReais,
  type ModuloKey,
  type SelecaoDeModulos,
} from '../lib/planoModulos';

const WHATSAPP_URL = `https://wa.me/5548991265320?text=${encodeURIComponent(
  'Quero saber mais sobre o Agendei Fácil, estou montando meu plano'
)}`;

/** O que já vem no sistema, sem adicional nenhum (curto de propósito). */
const NO_SISTEMA = [
  'Agenda de todos os barbeiros',
  'Link de agendamento 24h',
  'Barbeiros ilimitados',
  'Financeiro e comissões',
  'PIX e cartão antecipado',
  'Suporte todo dia',
];

const COR_DO_FUNDO = '#F3F5F7';

export default function MontarPlano() {
  const [selecao, setSelecao] = useState<SelecaoDeModulos>({});
  const [aberto, setAberto] = useState<Partial<Record<ModuloKey, boolean>>>({});
  const oferta = useMemo(() => ofertaDaSelecao(selecao), [selecao]);
  const marcados = MODULOS.filter((m) => Boolean(selecao[m.key]));

  useEffect(() => {
    const tituloAntes = document.title;
    const fundoAntes = document.body.style.backgroundColor;
    document.title = 'Monte o seu plano · Agendei Fácil';
    // O resto do site é escuro: aqui o fundo é claro até na "sobra" de rolagem do celular.
    document.body.style.backgroundColor = COR_DO_FUNDO;
    window.scrollTo(0, 0);
    iniciarPixel();
    pixelPageView();
    // Quem chega direto aqui (sem passar pelo botão da página inicial) também conta como "começou a compra".
    pixelEvento(
      'InitiateCheckout',
      { content_name: PLANO_BASE.nome, value: PLANO_BASE.precoCents / 100, currency: 'BRL', num_items: 1 },
      { umaVez: 'visita', chave: 'InitiateCheckout' }
    );
    return () => {
      document.title = tituloAntes;
      document.body.style.backgroundColor = fundoAntes;
    };
  }, []);

  const alternar = (key: ModuloKey) => setSelecao((atual) => ({ ...atual, [key]: !atual[key] }));
  const abrirOuFechar = (key: ModuloKey) => setAberto((atual) => ({ ...atual, [key]: !atual[key] }));

  const aoIrPagar = () => {
    pixelEventoProprio('IrParaPagamento', {
      value: oferta.precoCents / 100,
      currency: 'BRL',
      adicionais: marcados.map((m) => m.nomeCurto).join(' + ') || 'nenhum',
    });
  };

  return (
    <div className="asn">
      <style>{ESTILO}</style>

      <header className="asn-topo">
        <Link to="/" className="asn-voltar">
          <ArrowLeft size={16} /> Voltar
        </Link>
        <span className="asn-marca">
          Agendei <b>Fácil</b>
        </span>
      </header>

      <main className="asn-wrap">
        <h1 className="asn-h1">Monte o seu plano</h1>
        <p className="asn-sub">O sistema já está incluso. Adicione só o que quiser.</p>

        {/* ── 1. O que já vem ── */}
        <p className="asn-rotulo">Já incluso</p>
        <section className="asn-base" aria-label="Sistema incluso">
          <div className="asn-base-topo">
            <span className="asn-ok" aria-hidden="true">
              <Check size={15} strokeWidth={3.5} />
            </span>
            <strong>Sistema {PLANO_BASE.nome}</strong>
            <span className="asn-base-preco">
              R$ {precoEmReais(PLANO_BASE.precoCents)}
              <small>/mês</small>
            </span>
          </div>
          <ul className="asn-base-lista">
            {NO_SISTEMA.map((item) => (
              <li key={item}>
                <Check size={13} strokeWidth={3.5} /> <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* ── 2. Adicionais ── */}
        <p className="asn-rotulo">
          Adicionais <span>opcional</span>
        </p>

        {MODULOS.map((m) => {
          const marcado = Boolean(selecao[m.key]);
          const expandido = Boolean(aberto[m.key]);
          return (
            <div key={m.key} className={`asn-extra${marcado ? ' is-on' : ''}`}>
              <label className="asn-extra-linha">
                <input type="checkbox" className="asn-input" checked={marcado} onChange={() => alternar(m.key)} />
                <span className="asn-extra-topo">
                  {m.destaque ? <em className="asn-selo">🔥 {m.destaque}</em> : <span />}
                  <span className={'asn-estado' + (marcado ? ' is-on' : '')}>
                    {marcado ? (
                      <>
                        <Check size={13} strokeWidth={3.5} /> Selecionado
                      </>
                    ) : (
                      'Não selecionado'
                    )}
                  </span>
                </span>
                <span className="asn-extra-grade">
                  <span className="asn-caixa" aria-hidden="true">
                    {marcado ? <Check size={15} strokeWidth={3.5} /> : null}
                  </span>
                  <img className="asn-extra-img" src={m.imagem} alt="" width={52} height={52} loading="lazy" decoding="async" />
                  <span className="asn-extra-txt">
                    <strong>{m.nome}</strong>
                    <span className="asn-extra-frase">{m.resumo}</span>
                    <span className="asn-extra-preco">
                      + R$ {precoEmReais(m.precoCents)}
                      <small>/mês</small>
                    </span>
                  </span>
                </span>
              </label>

              <button type="button" className="asn-mais" aria-expanded={expandido} onClick={() => abrirOuFechar(m.key)}>
                {expandido ? 'Fechar' : 'Ver o que inclui'}
                <ChevronDown size={15} className={expandido ? 'is-virado' : ''} />
              </button>

              {expandido ? (
                <div className="asn-detalhe">
                  <ul>
                    {m.itens.map((item) => (
                      <li key={item}>
                        <Check size={13} strokeWidth={3.5} /> <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="asn-perde">
                    <X size={14} strokeWidth={3.5} /> <span>{m.semEle}</span>
                  </p>
                </div>
              ) : null}
            </div>
          );
        })}

        {/* ── 3. Resumo e pagamento ── */}
        <p className="asn-rotulo">Resumo</p>
        <section className="asn-total" aria-live="polite">
          <div className="asn-total-linhas">
            <div>
              <span>Sistema {PLANO_BASE.nome}</span>
              <span>R$ {precoEmReais(PLANO_BASE.precoCents)}</span>
            </div>
            {marcados.map((m) => (
              <div key={m.key}>
                <span>{m.nome}</span>
                <span>+ R$ {precoEmReais(m.precoCents)}</span>
              </div>
            ))}
          </div>
          <div className="asn-total-valor">
            <span>Total por mês</span>
            <strong>R$ {precoEmReais(oferta.precoCents)}</strong>
          </div>

          <a href={oferta.url} className="asn-botao" onClick={aoIrPagar}>
            Ir para o pagamento
          </a>

          <p className="asn-seguro">
            <Lock size={14} /> PIX automático ou cartão, pela Cakto
          </p>
          <p className="asn-seguro">
            <ShieldCheck size={14} /> 7 dias de garantia · sem fidelidade
          </p>
        </section>

        <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="asn-duvida">
          <MessageCircle size={16} /> Dúvida? Fala com a gente no WhatsApp
        </a>
      </main>
    </div>
  );
}

const ESTILO = `
.asn{min-height:100vh;min-height:100dvh;background:${COR_DO_FUNDO};color:#111827;font-family:Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.asn *{box-sizing:border-box}
.asn-topo{display:flex;align-items:center;justify-content:space-between;gap:12px;max-width:520px;margin:0 auto;padding:14px 16px 0}
.asn-voltar{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:6px 10px 6px 0;font-size:14px;font-weight:600;color:#4B5563;text-decoration:none}
.asn-voltar:hover{color:#111827}
.asn-marca{font-family:'Space Grotesk',Inter,sans-serif;font-size:17px;font-weight:700;color:#111827}
.asn-marca b{color:#0A7C55}
.asn-wrap{max-width:520px;margin:0 auto;padding:10px 16px 64px}
.asn-h1{margin:8px 0 0;font-family:'Space Grotesk',Inter,sans-serif;font-size:clamp(27px,7.2vw,34px);font-weight:700;line-height:1.12;letter-spacing:-.03em;color:#111827}
.asn-sub{margin:8px 0 0;font-size:16px;line-height:1.45;color:#4B5563}

/* rótulo de cada bloco: é ele que separa a página em 3 partes */
.asn-rotulo{display:flex;align-items:center;gap:8px;margin:30px 0 10px;font-size:12.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#6B7280}
.asn-rotulo span{padding:3px 8px;border-radius:999px;background:#E5E7EB;font-size:11px;letter-spacing:.06em;color:#4B5563}

/* 1. já incluso */
.asn-base{padding:16px;border-radius:16px;background:#ECFDF3;border:1.5px solid #6FD3A0}
.asn-base-topo{display:grid;grid-template-columns:26px minmax(0,1fr) auto;gap:10px;align-items:center}
.asn-ok{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:#0A7C55;color:#FFFFFF}
.asn-base-topo strong{font-size:16.5px;font-weight:700;line-height:1.25;color:#111827}
.asn-base-preco{font-family:'Space Grotesk',Inter,sans-serif;font-size:19px;font-weight:700;white-space:nowrap;color:#111827}
.asn-base-preco small{font-size:12.5px;font-weight:600;color:#6B7280}
.asn-base-lista{list-style:none;margin:14px 0 0;padding:14px 0 0;border-top:1px solid #BFE9D2;display:grid;grid-template-columns:1fr 1fr;gap:9px 12px}
.asn-base-lista li{display:grid;grid-template-columns:14px minmax(0,1fr);gap:7px;align-items:start;font-size:13.5px;line-height:1.35;color:#1F2937}
.asn-base-lista li svg{margin-top:3px;color:#0A7C55}

/* 2. cada adicional */
.asn-extra{margin-top:14px;border-radius:16px;background:#FFFFFF;border:2px dashed #F5A524;overflow:hidden;transition:border-color .15s ease,box-shadow .15s ease}
.asn-extra:first-of-type{margin-top:0}
.asn-extra.is-on{border-style:solid;border-color:#0A7C55;background:#F4FCF8;box-shadow:0 0 0 3px rgba(10,124,85,.14)}
.asn-extra-linha{display:block;padding:12px 14px 14px;cursor:pointer;-webkit-tap-highlight-color:transparent}
.asn-extra-topo{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}
.asn-extra-grade{display:grid;grid-template-columns:24px 52px minmax(0,1fr);gap:12px;align-items:start}
.asn-estado{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:999px;background:#EEF0F3;font-size:11.5px;font-weight:700;line-height:1.2;white-space:nowrap;color:#4B5563}
.asn-estado.is-on{background:#0A7C55;color:#FFFFFF}
.asn-input{position:absolute;opacity:0;width:1px;height:1px;pointer-events:none}
.asn-extra-linha:focus-within .asn-caixa{outline:2px solid #0A7C55;outline-offset:2px}
.asn-caixa{display:grid;place-items:center;width:24px;height:24px;margin-top:14px;border-radius:7px;border:2px solid #9CA3AF;background:#FFFFFF;color:#FFFFFF}
.asn-extra.is-on .asn-caixa{border-color:#0A7C55;background:#0A7C55}
.asn-extra-img{display:block;width:52px;height:52px;border-radius:13px;object-fit:cover;background:#0B1711}
.asn-extra-txt{display:block;min-width:0}
.asn-selo{display:inline-block;padding:5px 10px;border-radius:999px;background:#FEF3C7;font-size:11px;font-style:normal;font-weight:800;letter-spacing:.06em;text-transform:uppercase;line-height:1.2;color:#92400E}
.asn-extra-txt strong{display:block;font-size:16px;font-weight:700;line-height:1.25;color:#111827}
.asn-extra-frase{display:block;margin-top:4px;font-size:14px;line-height:1.4;color:#4B5563}
.asn-extra-preco{display:block;margin-top:8px;font-family:'Space Grotesk',Inter,sans-serif;font-size:16.5px;font-weight:700;line-height:1;color:#0A7C55}
.asn-extra-preco small{font-size:12px;font-weight:600;color:#6B7280}
.asn-mais{display:flex;align-items:center;justify-content:center;gap:7px;width:100%;min-height:48px;padding:10px 14px;border:0;border-top:1px solid #BFE9D2;background:#ECFDF3;font-family:inherit;font-size:15px;font-weight:700;color:#0A7C55;cursor:pointer}
.asn-mais:hover{background:#DDF8EA}
.asn-mais svg{transition:transform .15s ease;color:#0A7C55}
.asn-mais svg.is-virado{transform:rotate(180deg)}
.asn-detalhe{padding:14px;border-top:1px solid #EEF0F3;background:#FAFBFC}
.asn-detalhe ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:8px 12px}
.asn-detalhe li{display:grid;grid-template-columns:13px minmax(0,1fr);gap:7px;align-items:start;font-size:13.5px;line-height:1.35;color:#1F2937}
.asn-detalhe li svg{margin-top:3px;color:#0A7C55}
.asn-perde{display:flex;gap:7px;align-items:flex-start;margin:12px 0 0;font-size:13.5px;line-height:1.4;color:#B42318}
.asn-perde svg{flex-shrink:0;margin-top:2px;color:#D92D20}

/* 3. resumo e pagamento */
.asn-total{padding:16px;border-radius:16px;background:#FFFFFF;border:1.5px solid #DDE1E6}
.asn-total-linhas{display:grid;gap:8px;padding-bottom:14px;border-bottom:1px solid #E5E7EB}
.asn-total-linhas div{display:flex;justify-content:space-between;gap:12px;font-size:14.5px;line-height:1.4;color:#4B5563}
.asn-total-linhas div span:last-child{white-space:nowrap;font-weight:600;color:#111827}
.asn-total-valor{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:14px 0 16px}
.asn-total-valor span{font-size:15px;font-weight:700;color:#111827}
.asn-total-valor strong{font-family:'Space Grotesk',Inter,sans-serif;font-size:30px;font-weight:700;line-height:1;color:#111827}
.asn-botao{display:flex;align-items:center;justify-content:center;width:100%;min-height:56px;padding:14px 18px;border-radius:14px;background:#0A7C55;font-family:'Space Grotesk',Inter,sans-serif;font-size:18px;font-weight:700;line-height:1.2;text-align:center;text-decoration:none;color:#FFFFFF;box-shadow:0 8px 20px rgba(10,124,85,.25)}
.asn-botao:hover{background:#086847}
.asn-seguro{display:flex;align-items:center;justify-content:center;gap:7px;margin:12px 0 0;font-size:13.5px;line-height:1.4;text-align:center;color:#6B7280}
.asn-seguro svg{flex-shrink:0;color:#0A7C55}
.asn-duvida{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;margin-top:22px;padding:10px 14px;font-size:14.5px;font-weight:600;color:#374151;text-decoration:underline;text-underline-offset:3px}
.asn-duvida svg{color:#0A7C55}
@media (max-width:359px){
 .asn-base-lista,.asn-detalhe ul{grid-template-columns:1fr}
 .asn-extra-grade{grid-template-columns:24px 44px minmax(0,1fr);gap:10px}
 .asn-extra-img{width:44px;height:44px}
}
@media (min-width:640px){
 .asn-wrap{padding:18px 24px 80px}
 .asn-base,.asn-total{padding:20px}
 .asn-extra-linha{padding:14px 18px 16px}
}
`;
