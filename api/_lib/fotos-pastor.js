// FOTO E PERFIL DOS PASTORES DO PROJETO SILAS — o próprio pastor manda foto melhor e dados.
// Roteado por api/dados.js como fn=fotos-pastor. Ações (query acao):
//   POST ?acao=enviar     PÚBLICO. Cria um envio PENDENTE em radar_fotos_pastor. Não troca nada no site.
//   GET  ?acao=listar     RADAR_ADMIN_TOKEN. Lista os envios (sem a imagem; tem_imagem:true/false).
//   GET  ?acao=imagem&id  RADAR_ADMIN_TOKEN. Devolve a imagem enviada (só JPEG, PNG ou WebP).
//   POST ?acao=decidir    RADAR_ADMIN_TOKEN. body {id, status:'aprovada'|'recusada'}.
//   GET  ?acao=exportar   RADAR_ADMIN_TOKEN. Envios APROVADOS, sem WhatsApp, para o Claude aplicar no pastores.json.
// Aprovar NÃO troca a foto no site: a troca final (tirar o fundo no padrão do RADAR) é feita depois.
// Dados de quem envia (nome e WhatsApp) nunca saem numa rota pública.
// Limites reaproveitados de api/_lib/limites.js (contador por chave e janela, no Postgres):
// por IP (hash com HMAC) e por pastor, por dia. Falha de banco recusa o envio (falha fechada).
const crypto = require('crypto');
const { Client } = require('pg');
const LIM = require('./limites.js');
const PASTORES = require('../../public/silas-pastores/pastores.json');
// itens da aba Transferências (CEADEMA AGO 2026): o alvo "ago-<n>" só vale se o número estiver nesta lista
const AGO_NUMEROS = require('./ago-transf-numeros.json');
const TAM_ALVO_NOME = 160;

const MAX_IMG_BYTES = 700 * 1024;                       // alvo depois de reduzir no aparelho
const MAX_IMG_B64 = Math.ceil(MAX_IMG_BYTES * 4 / 3) + 64;
const LIM_IP_DIA = 20;
const LIM_PASTOR_DIA = 10;
const LIM_NOVO_DIA = 50;   // perfil novo não tem pastor: teto global por dia (a divulgação em grupo pode trazer muitos)
const DIA_S = 24 * 60 * 60;
const CARGOS = ['Presidente de campo', 'Auxiliar', 'Dirigente de congregação',
                'Evangelista', 'Presbítero', 'Outro'];
// Limite de letras de cada campo do perfil (texto acima disso é recusado, com aviso gentil).
const TAM = { nome_completo: 100, funcao_silas: 80, igreja: 100, bairro: 60, cidade: 60, versiculo: 160 };
const TAM_NOME_ENVIO = 100;
const TAM_WHATS = [10, 13];

let tabelaPronta = false;

async function garantir(c) {
  if (tabelaPronta) return;
  await c.query(`create table if not exists radar_fotos_pastor(
    id bigserial primary key,
    pastor_id text not null,
    tipo text not null,
    nome text,
    whatsapp text,
    imagem bytea,
    imagem_tipo text,
    campos jsonb not null default '{}'::jsonb,
    status text not null default 'pendente',
    ip_hash text,
    criado_em timestamptz not null default now(),
    decidido_em timestamptz
  )`);
  await c.query(`alter table radar_fotos_pastor add column if not exists alvo_nome text`);
  tabelaPronta = true;
}

function conectar() {
  const cs = (process.env.RADAR_DB_DATABASE_URL || process.env.RADAR_DB);
  if (!cs) return null;
  return new Client({ connectionString: cs, ssl: { rejectUnauthorized: false } });
}

function hashIp(ip) {
  return crypto.createHmac('sha256', process.env.OTP_SECRET || 'radar-fotos')
    .update(String(ip)).digest('hex');
}

// Token do administrador, comparado em tempo constante.
function tokenOk(req) {
  const adm = process.env.RADAR_ADMIN_TOKEN;
  const t = String((req.query || {}).token || '');
  if (!adm || !t) return false;
  const a = Buffer.from(t), b = Buffer.from(adm);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function corpo(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (_) { b = {}; } }
  if (Buffer.isBuffer(b)) { try { b = JSON.parse(b.toString('utf8')); } catch (_) { b = {}; } }
  return b || {};
}

// Texto simples: tira controles, junta espaços. null se vier vazio.
function texto(v) {
  const s = String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  return s || null;
}

// Tipo REAL da imagem pelos bytes (não pelo nome nem pelo cabeçalho que o navegador manda).
function tipoImagem(buf) {
  if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'image/jpeg';
  if (buf.length >= 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'image/png';
  if (buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

// Valida e limpa os campos do perfil. Devolve {campos} ou {erro}.
function lerCampos(b) {
  const campos = {};
  const origem = {
    nome_completo: b.nome_completo, funcao_silas: b.funcao_silas, igreja: b.igreja,
    bairro: b.bairro, cidade: b.cidade, versiculo: b.versiculo
  };
  for (const k of Object.keys(origem)) {
    const v = texto(origem[k]);
    if (v && v.length > TAM[k]) return { erro: `Texto muito longo em "${rotuloCampo(k)}" (máximo ${TAM[k]} letras).` };
    if (v) campos[k] = v;
  }
  const cargo = texto(b.cargo);
  if (cargo) {
    if (!CARGOS.includes(cargo)) return { erro: 'Escolha um cargo da lista.' };
    campos.cargo = cargo;
  }
  return { campos };
}

function rotuloCampo(k) {
  return ({ nome_completo: 'Nome completo', funcao_silas: 'Função no Projeto Silas', igreja: 'Igreja',
    bairro: 'Bairro da igreja', cidade: 'Cidade', versiculo: 'Versículo ou frase' })[k] || k;
}

// ── acao=enviar (público) ───────────────────────────────────────────────────
async function enviar(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(200).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ ok: false, err: 'use POST' }); return; }

  const b = corpo(req);
  // tipo "novo": pedido de perfil de quem ainda não está na lista (não tem pastor_id)
  const novo = b.tipo === 'novo';
  // alvo "ago-<n>": um item da aba Transferências (só foto, nome e WhatsApp para conferência)
  const idPedido = String(b.pastor_id || '');
  const ago = /^ago-\d{1,3}$/.test(idPedido);
  const pastor = novo
    ? { id: 'novo' }
    : ago
      ? (AGO_NUMEROS.includes(idPedido.slice(4)) ? { id: idPedido } : null)
      : PASTORES.find(p => p && p.id === idPedido);
  if (!pastor) { res.status(404).json({ ok: false, err: ago ? 'Item não encontrado na lista.' : 'Pastor não encontrado.' }); return; }
  const alvoNome = ago ? texto(b.alvo_nome) : null;
  if (ago && alvoNome && alvoNome.length > TAM_ALVO_NOME) { res.status(400).json({ ok: false, err: 'Nome do item muito longo.' }); return; }

  if (b.autorizacao !== true && b.autorizacao !== 'true') {
    res.status(400).json({ ok: false, err: 'Marque a autorização para enviar: "Sou eu e autorizo mostrar estas informações no RADAR".' });
    return;
  }

  const whats = String(b.whatsapp || '').replace(/\D/g, '').replace(/^0+/, '');
  if (whats.length < TAM_WHATS[0] || whats.length > TAM_WHATS[1]) {
    res.status(400).json({ ok: false, err: 'Informe o WhatsApp com DDD (só para confirmarmos que é você). Não aparece no perfil.' });
    return;
  }
  const nomeEnvio = texto(b.nome);
  if (nomeEnvio && nomeEnvio.length > TAM_NOME_ENVIO) {
    res.status(400).json({ ok: false, err: `Nome de quem envia: máximo ${TAM_NOME_ENVIO} letras.` });
    return;
  }

  // pedido de remoção: só o pedido, sem foto nem dados
  const remocao = !novo && b.tipo === 'remocao';
  let campos = {};
  let imagem = null, imagemTipo = null;

  if (!remocao) {
    const lc = ago ? { campos: {} } : lerCampos(b);
    if (lc.erro) { res.status(400).json({ ok: false, err: lc.erro }); return; }
    campos = lc.campos;

    // perfil novo: o nome completo é obrigatório; o resto é opcional
    if (novo && !campos.nome_completo) {
      res.status(400).json({ ok: false, err: 'Informe o seu nome completo para criar o perfil.' });
      return;
    }

    if (b.imagem != null && String(b.imagem) !== '') {
      let s = String(b.imagem);
      const i = s.indexOf('base64,');
      if (i >= 0) s = s.slice(i + 7);
      s = s.replace(/\s+/g, '');
      if (s.length > MAX_IMG_B64) { res.status(413).json({ ok: false, err: 'Foto grande demais. Escolha outra ou tire de novo (máximo 700 KB).' }); return; }
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s)) { res.status(400).json({ ok: false, err: 'Não consegui ler a foto. Escolha outra.' }); return; }
      const buf = Buffer.from(s, 'base64');
      if (buf.length > MAX_IMG_BYTES) { res.status(413).json({ ok: false, err: 'Foto grande demais. Escolha outra ou tire de novo (máximo 700 KB).' }); return; }
      imagemTipo = tipoImagem(buf);
      if (!imagemTipo) { res.status(400).json({ ok: false, err: 'O arquivo precisa ser uma foto JPEG, PNG ou WebP.' }); return; }
      imagem = buf;
    }

    if (ago && !imagem) { res.status(400).json({ ok: false, err: 'Escolha uma foto para enviar.' }); return; }
    if (!ago && !imagem && Object.keys(campos).length === 0) {
      res.status(400).json({ ok: false, err: 'Preencha pelo menos um item. Se quiser, comece pela foto ou pela cidade.' });
      return;
    }
  }

  const ip = LIM.ipDoCliente(req);
  const c = conectar();
  if (!c) { res.status(503).json({ ok: false, err: 'Não foi possível receber agora. Tente de novo daqui a pouco.' }); return; }
  try {
    await c.connect();
    await garantir(c);
    await LIM.preparar(c);
    if (ip) {
      const n = await LIM.contar(c, 'fotos-ip:' + hashIp(ip), 'dia', DIA_S);
      if (n > LIM_IP_DIA) { res.status(429).json({ ok: false, err: 'Você já enviou vários pedidos hoje. Tente amanhã.' }); return; }
    }
    if (novo) {
      // não há pastor para limitar: teto global de pedidos de perfil novo por dia
      const nn = await LIM.contar(c, 'fotos-novo', 'dia', DIA_S);
      if (nn > LIM_NOVO_DIA) { res.status(429).json({ ok: false, err: 'Recebemos muitos pedidos hoje. Tente amanhã.' }); return; }
    } else {
      const np = await LIM.contar(c, 'fotos-pastor:' + pastor.id, 'dia', DIA_S);
      if (np > LIM_PASTOR_DIA) { res.status(429).json({ ok: false, err: 'Muitos pedidos para este perfil hoje. Tente amanhã.' }); return; }
    }

    const tipoBanco = remocao ? 'remocao' : (novo ? 'novo' : 'troca');
    await c.query(
      `insert into radar_fotos_pastor(pastor_id, tipo, nome, whatsapp, imagem, imagem_tipo, campos, status, ip_hash, alvo_nome)
       values($1, $2, $3, $4, $5, $6, $7::jsonb, 'pendente', $8, $9)`,
      [pastor.id, tipoBanco, nomeEnvio, whats, imagem, imagemTipo,
       JSON.stringify(campos), ip ? hashIp(ip) : null, alvoNome]);

    res.status(200).json({ ok: true, msg: remocao
      ? 'Recebemos o seu pedido de remoção. A conferência é feita pelo Elias.'
      : (novo
        ? 'Recebemos o seu pedido! Depois da conferência, o seu perfil entra no ar.'
        : 'Recebemos! Sua foto entra no ar depois da conferência.') });
  } catch (e) {
    res.status(503).json({ ok: false, err: 'Não foi possível receber agora. Tente de novo daqui a pouco.' });
  } finally {
    try { await c.end(); } catch (_) {}
  }
}

// ── ações do administrador (RADAR_ADMIN_TOKEN) ──────────────────────────────
async function admin(acao, req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!tokenOk(req)) { res.status(403).json({ ok: false, err: 'token' }); return; }
  const q = req.query || {};
  const c = conectar();
  if (!c) { res.status(200).json({ ok: false, off: true, err: 'db não configurado' }); return; }
  try {
    await c.connect();
    await garantir(c);

    if (acao === 'listar') {
      const r = await c.query(
        `select id, pastor_id, alvo_nome, tipo, nome, whatsapp, campos, status, criado_em, decidido_em,
                imagem_tipo, (imagem is not null) as tem_imagem
           from radar_fotos_pastor
          order by criado_em desc
          limit 300`);
      res.status(200).json({ ok: true, itens: r.rows, gerado_em: new Date().toISOString() });
      return;
    }

    if (acao === 'imagem') {
      const id = parseInt(q.id, 10);
      const r = await c.query('select imagem, imagem_tipo from radar_fotos_pastor where id = $1', [id]);
      const row = r.rows[0];
      if (!row || !row.imagem) { res.status(404).json({ ok: false, err: 'sem imagem' }); return; }
      res.setHeader('Content-Type', row.imagem_tipo);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).end(row.imagem);
      return;
    }

    if (acao === 'decidir') {
      const b = corpo(req);
      const id = parseInt(b.id, 10);
      const status = String(b.status || '');
      if (!(id > 0) || (status !== 'aprovada' && status !== 'recusada')) {
        res.status(400).json({ ok: false, err: 'id e status (aprovada ou recusada) são obrigatórios' });
        return;
      }
      const r = await c.query(
        `update radar_fotos_pastor set status = $1, decidido_em = now()
          where id = $2 returning id, status`, [status, id]);
      if (!r.rows.length) { res.status(404).json({ ok: false, err: 'envio não encontrado' }); return; }
      res.status(200).json({ ok: true, id: r.rows[0].id, status: r.rows[0].status });
      return;
    }

    if (acao === 'exportar') {
      // sem nome nem WhatsApp de quem enviou: isso não sai nem pelo painel do exportador
      const r = await c.query(
        `select id, pastor_id, tipo, campos, imagem_tipo, (imagem is not null) as tem_imagem, criado_em
           from radar_fotos_pastor
          where status = 'aprovada'
          order by criado_em asc`);
      res.status(200).json({ ok: true, itens: r.rows, gerado_em: new Date().toISOString() });
      return;
    }

    res.status(400).json({ ok: false, err: 'acao' });
  } catch (e) {
    res.status(200).json({ ok: false, err: String(e).slice(0, 120) });
  } finally {
    try { await c.end(); } catch (_) {}
  }
}

async function fotosPastor(req, res) {
  const acao = String((req.query || {}).acao || '');
  if (acao === 'enviar') return enviar(req, res);
  if (['listar', 'imagem', 'decidir', 'exportar'].includes(acao)) return admin(acao, req, res);
  res.status(400).json({ ok: false, err: 'acao' });
}

module.exports = fotosPastor;
module.exports.tipoImagem = tipoImagem;
module.exports.lerCampos = lerCampos;
