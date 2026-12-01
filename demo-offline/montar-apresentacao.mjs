// ════════════════════════════════════════════════════════════════════════
// PÁGINA DE APRESENTAÇÃO — monta a demonstração que fica em
// agendeifacil.com/apresentacao (sem login, dados de mentira).
//
// Uso (na raiz do projeto):  node demo-offline/montar-apresentacao.mjs ["pasta de saída"]
// Sem pasta de saída, grava em public/apresentacao (é o que vai junto no
// próximo commit e sobe com o site).
// Não mexe em nada do sistema de verdade: só lê o código e grava na pasta.
// ════════════════════════════════════════════════════════════════════════
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '..');
const saida = path.resolve(process.argv[2] || path.join(raiz, 'public', 'apresentacao'));
const kb = (n) => Math.round(n / 1024);

process.env.AF_APRESENTACAO_SAIDA = saida;

console.log('1/3 Montando o sistema com o banco de mentira...');
await build({ configFile: path.join(aqui, 'vite.apresentacao.config.mjs'), logLevel: 'error' });

console.log('2/3 Copiando as fotos de mentira, o gráfico e os mini vídeos...');
fs.mkdirSync(path.join(saida, 'demo-fotos'), { recursive: true });
for (const f of fs.readdirSync(path.join(aqui, 'fotos'))) fs.copyFileSync(path.join(aqui, 'fotos', f), path.join(saida, 'demo-fotos', f));
fs.copyFileSync(path.join(raiz, 'node_modules', 'chart.js', 'dist', 'chart.umd.js'), path.join(saida, 'demo-chart.umd.js'));
// Mini vídeos da vitrine das 3 páginas (gravados com demo-offline/gravar-mini-videos.mjs).
fs.mkdirSync(path.join(saida, 'demo-videos'), { recursive: true });
for (const f of fs.readdirSync(path.join(aqui, 'videos-paginas'))) fs.copyFileSync(path.join(aqui, 'videos-paginas', f), path.join(saida, 'demo-videos', f));

console.log('3/3 Conferindo...');
const andar = (dir, rel = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const r = rel ? `${rel}/${e.name}` : e.name;
  return e.isDirectory() ? andar(path.join(dir, e.name), r) : [r];
});
const todos = andar(saida);
const html = fs.readFileSync(path.join(saida, 'index.html'), 'utf8');
if (!html.includes('__AF_APRESENTACAO__')) throw new Error('O index.html montado ficou sem o trecho de isolamento.');
if (/googletagmanager|mercadopago\.com|serviceWorker\.register\(swPath\)/.test(html)) throw new Error('O index.html montado ficou com script do site de verdade.');
const peso = todos.reduce((a, r) => a + fs.statSync(path.join(saida, r)).size, 0);
console.log(`   Pasta: ${saida}`);
console.log(`   Arquivos: ${todos.length} | Tamanho total: ${(peso / 1048576).toFixed(1)} MB`);
todos.filter((r) => r.startsWith('assets/')).map((r) => [r, fs.statSync(path.join(saida, r)).size]).sort((a, b) => b[1] - a[1]).slice(0, 6).forEach(([r, n]) => console.log(`   ${String(kb(n)).padStart(6)} KB  ${r}`));
