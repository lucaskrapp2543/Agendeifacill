// Página de apresentação (agendeifacil.com/apresentacao): o mesmo "banco de
// mentira" da apresentação offline + a camada que trava o que o visitante não
// pode mexer. Entra no lugar de @supabase/supabase-js só nessa montagem
// (demo-offline/vite.apresentacao.config.mjs).
import './apresentacao.js';

export * from './supabaseFalso.js';
export { default } from './supabaseFalso.js';
