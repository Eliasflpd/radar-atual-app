# Pastores do Projeto Silas: como incluir um pastor

1. Foto em `fotos/<id>.webp` (WebP com fundo transparente, 800 a 960 px).
2. Entrada no `pastores.json`: `id` (minúsculo, com hífen), `nome`, `foto`. Campos opcionais: `funcaoSilas`, `funcao`, `igreja`, `bairro` (bairro da igreja), `cidade`, `versiculo`. Campo vazio não aparece.
3. Rodar na raiz do projeto: `node scripts/gerar-silas-pastores.cjs`. Ele cria `p/<id>/index.html`, a página de compartilhamento com título e imagem próprios, que abre o perfil.
4. Imagem de compartilhamento opcional: `fotos/og-<id>.jpg` (1200x630). Sem ela, a página usa `og.jpg`.
5. Nunca colocar telefone aqui nem no `pastores.json`.

Fotos enviadas pelos próprios pastores: entram numa fila de aprovação em `painel-uso.html` (seção "Fotos para aprovar"). Aprovar não troca a foto no site. Depois, o Claude tira o fundo e publica. O botão "Baixar as aprovadas (JSON)" gera o arquivo para atualizar o `pastores.json`.

Testes do envio e da fila: `node scripts/_teste-fotos-pastor.cjs` (banco simulado, sem rede).
