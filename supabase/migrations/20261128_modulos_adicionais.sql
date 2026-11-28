-- =====================================================================
-- ADICIONAIS POR BARBEARIA (plano novo: sistema R$ 29,90 + adicionais)
-- =====================================================================
--
-- O QUE FAZ
--   Três colunas novas em establishments, uma para cada adicional:
--     modulo_whatsapp      → Lembretes automáticos no WhatsApp
--     modulo_assinaturas   → Assinatura para seus clientes
--     modulo_estoque       → Estoque e venda de produtos
--   As três nascem TRUE (ligado) para TODO MUNDO. Ou seja: nenhuma barbearia
--   que já existe muda. Quem é Diamante continua com tudo; quem é Prata
--   continua travado pelo botão PRATA, como hoje.
--   Só a conta criada por uma oferta nova da Cakto (sistema R$ 29,90 +
--   adicionais) nasce com FALSE no que a pessoa não pagou.
--
-- QUEM PODE MUDAR
--   Só o admin (painel de suporte) ou o servidor. Se o próprio dono tentar
--   ligar um adicional pela API, a mudança é ignorada em silêncio pelo trigger
--   abaixo. Mesma lógica de 20261001 (bloqueio de pagamento online):
--   auth.uid() NULL = servidor / SQL Editor, passa; logado que não é admin,
--   não muda nada.
--
-- RISCO: baixo. Não apaga nem altera nada do que já existe. O trigger novo só
--   olha estas três colunas. O código do sistema já trata "coluna sem valor"
--   como ligado.
--
-- Para desfazer:
--   DROP TRIGGER IF EXISTS trg_protect_establishment_modulos ON public.establishments;
--   DROP FUNCTION IF EXISTS public.protect_establishment_modulos();
--   ALTER TABLE public.establishments
--     DROP COLUMN IF EXISTS modulo_whatsapp,
--     DROP COLUMN IF EXISTS modulo_assinaturas,
--     DROP COLUMN IF EXISTS modulo_estoque;
--   NOTIFY pgrst, 'reload schema';
-- =====================================================================

BEGIN;

ALTER TABLE public.establishments
  ADD COLUMN IF NOT EXISTS modulo_whatsapp boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS modulo_assinaturas boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS modulo_estoque boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.establishments.modulo_whatsapp IS
  'Adicional "Lembretes automáticos no WhatsApp". true = ligado. Só admin/servidor mudam.';
COMMENT ON COLUMN public.establishments.modulo_assinaturas IS
  'Adicional "Assinatura para seus clientes". true = ligado. Só admin/servidor mudam.';
COMMENT ON COLUMN public.establishments.modulo_estoque IS
  'Adicional "Estoque e venda de produtos". true = ligado. Só admin/servidor mudam.';

CREATE OR REPLACE FUNCTION public.protect_establishment_modulos()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid;
BEGIN
  IF NEW.modulo_whatsapp IS DISTINCT FROM OLD.modulo_whatsapp
     OR NEW.modulo_assinaturas IS DISTINCT FROM OLD.modulo_assinaturas
     OR NEW.modulo_estoque IS DISTINCT FROM OLD.modulo_estoque THEN
    BEGIN
      v_uid := auth.uid();
    EXCEPTION WHEN OTHERS THEN
      v_uid := NULL;
    END;
    -- Sem usuário logado = servidor / SQL Editor: passa. Logado e não admin: ignora a mudança.
    IF v_uid IS NOT NULL AND NOT public.is_admin_user() THEN
      NEW.modulo_whatsapp := OLD.modulo_whatsapp;
      NEW.modulo_assinaturas := OLD.modulo_assinaturas;
      NEW.modulo_estoque := OLD.modulo_estoque;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_establishment_modulos ON public.establishments;
CREATE TRIGGER trg_protect_establishment_modulos
  BEFORE UPDATE ON public.establishments
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_establishment_modulos();

-- Conferência: as três colunas existem e NENHUMA barbearia ficou com adicional desligado.
SELECT
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'establishments'
      AND column_name IN ('modulo_whatsapp', 'modulo_assinaturas', 'modulo_estoque')) AS colunas_criadas,
  (SELECT count(*) FROM public.establishments
    WHERE NOT modulo_whatsapp OR NOT modulo_assinaturas OR NOT modulo_estoque) AS barbearias_com_algo_desligado;

COMMIT;

NOTIFY pgrst, 'reload schema';
