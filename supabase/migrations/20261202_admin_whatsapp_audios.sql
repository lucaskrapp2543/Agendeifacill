-- WhatsApp do Agendei (painel admin): áudios prontos que o suporte dispara pelo número da empresa.
--
-- O que este arquivo faz: cria UMA tabela nova. Não altera nenhuma tabela, coluna ou regra existente.
--
-- Quem acessa: só o servidor (robô do WhatsApp), com a chave de serviço. A tabela fica com a
-- proteção ligada e SEM nenhuma permissão para o site: nem visitante nem usuário logado
-- conseguem ler ou gravar por fora. O painel admin fala com o servidor, e é o servidor que
-- confere se quem pediu é a conta de suporte.

create table if not exists public.admin_whatsapp_audios (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- o arquivo do áudio (OGG/Opus, o formato do áudio de voz do WhatsApp), em texto base64
  audio_base64 text not null,
  seconds integer null,
  -- 64 valores de 0 a 100: o desenho das "ondinhas" do áudio
  waveform_base64 text null,
  size_bytes integer null,
  created_by text null,
  created_at timestamptz not null default now()
);

alter table public.admin_whatsapp_audios enable row level security;

revoke all on table public.admin_whatsapp_audios from anon, authenticated;
