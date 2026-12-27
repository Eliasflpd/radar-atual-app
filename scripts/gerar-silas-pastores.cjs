// Gera as páginas de compartilhamento do Projeto Silas: public/silas-pastores/p/<id>/index.html
// Cada página tem og:title e og:image PRÓPRIOS e abre o perfil (/silas-pastores/?p=<id>).
// Lê só public/silas-pastores/pastores.json. Não grava telefone em lugar nenhum.
// Uso: node scripts/gerar-silas-pastores.cjs   (rode de novo sempre que incluir um pastor)
// Imagem de compartilhamento do pastor: public/silas-pastores/fotos/og-<id>.jpg (1200x630).
// Se ela não existir, a página usa og.jpg (imagem geral do Projeto Silas).
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const PUB = path.join(RAIZ, 'public', 'silas-pastores');
const BASE = 'https://radar-atual.vercel.app';
const RE_ID = /^[a-z0-9][a-z0-9-]{1,59}$/;

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

function pagina(p) {
  const og = fs.existsSync(path.join(PUB, 'fotos', 'og-' + p.id + '.jpg'))
    ? BASE + '/silas-pastores/fotos/og-' + p.id + '.jpg'
    : BASE + '/silas-pastores/og.jpg';
  const titulo = p.nome + ' · Projeto Silas';
  const perfil = '/silas-pastores/?p=' + encodeURIComponent(p.id);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<!-- GERADO por scripts/gerar-silas-pastores.cjs a partir do pastores.json. Não editar à mão. -->
<title>${esc(titulo)}</title>
<meta name="description" content="Pastores do Projeto Silas">
<meta property="og:type" content="website">
<meta property="og:site_name" content="RADAR">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="Pastores do Projeto Silas">
<meta property="og:url" content="${esc(BASE + '/silas-pastores/p/' + p.id + '/')}">
<meta property="og:image" content="${esc(og)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${esc(BASE + perfil)}">
<meta http-equiv="refresh" content="0; url=${esc(perfil)}">
<style>html,body{margin:0;height:100%;background:#0A1729;color:#F3C969;font-family:"Segoe UI",system-ui,Arial,sans-serif;display:flex;align-items:center;justify-content:center}a{color:#F3C969;font-size:18px}</style>
</head>
<body>
<a href="${esc(perfil)}">Abrir o perfil de ${esc(p.nome)}</a>
<script>location.replace(${JSON.stringify(perfil)});</script>
</body>
</html>
`;
}

function main() {
  const lista = JSON.parse(fs.readFileSync(path.join(PUB, 'pastores.json'), 'utf8'));
  const feitos = [];
  for (const p of lista) {
    if (!p || !RE_ID.test(String(p.id || ''))) throw new Error('id inválido no pastores.json: ' + (p && p.id));
    if (!p.nome || !p.foto) throw new Error('pastor sem nome ou foto: ' + p.id);
    const dir = path.join(PUB, 'p', p.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), pagina(p), 'utf8');
    feitos.push(p.id);
  }
  console.log('Páginas geradas: ' + feitos.map(i => 'p/' + i + '/').join(', '));
}

main();
