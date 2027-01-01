// PROJETO REAVIVADOS PELA PALAVRA — Plano de Leitura 2027 (Pr. Adenilson Lira).
// Roteado por api/dados.js como fn=reavivados. TUDO é POST (nunca GET), para nada pessoal parar em
// cache de navegador ou do service worker. Ação no corpo: { acao: '...' }.
//
// PESSOA (público):
//   cadastrar {nome, fone, senha, modelo, aceite:true}  cria a conta e devolve um token
//   entrar    {fone, senha}                             devolve um token
//   pedir-senha {fone}                                  avisa o painel que a pessoa esqueceu a senha
// PESSOA (com o cabeçalho x-reavivados-token):
//   ler | marcar {lista:[{modelo,dia,lido,idade}]} | modelo {modelo} | senha {atual, nova} | sair
//   excluir {senha}                                     apaga cadastro, marcas e acessos
//   aviso {aceito}                                      aceita ou desliga o lembrete diário (desligar apaga as inscrições)
//   aviso-chave | aviso-aparelho {inscricao}            liga a notificação NESTE aparelho (só para quem aceitou)
// ORGANIZAÇÃO (cabeçalho x-radar-admin = RADAR_ADMIN_TOKEN):
//   admin-listar | admin-liberar {id}                   senha provisória, mostrada uma vez
//
// LEMBRETE DIÁRIO (fn=reavivados-lembrete, GET, chamado pelo cron da Vercel às 6h de Brasília): no fim do arquivo.
//
// Modelo 1 = Antigo e Novo Testamento juntos. Modelo 2 = sequencial (de Gênesis a Apocalipse).
//
// REGRAS:
// • A pessoa é SEMPRE a da sessão. Nenhum id ou telefone mandado pelo aparelho escolhe de quem é a marca.
// • Senha só como scrypt com sal; token só como SHA-256. Nenhum dos dois volta em resposta alguma.
// • Cadastro com número que já existe NÃO entra nem altera a conta: manda usar "Já comecei".
// • 4 números é pouco: por número, 5 tentativas a cada 15 min e 20 por dia; por IP, 200 por dia.
//   A tentativa é contada ANTES de comparar. Falha de banco recusa (falha fechada).
// • Cada marca vem com a IDADE dela em ms (não a hora do aparelho, que pode estar errada). Vale a mais nova.
const crypto = require('crypto');
const { Client } = require('pg');
const LIM = require('./limites.js');

const DIA_S = 24 * 60 * 60;
const SESSAO_DIAS = 400;
const MSG_FORA = 'Não deu para falar com o servidor agora. Tente de novo daqui a pouco.';
const MSG_SENHA = 'WhatsApp ou senha não conferem.';
const MSG_MUITAS = 'Muitas tentativas. Espere 15 minutos e tente de novo.';
const ACEITE_VERSAO = '2027-01';
const AVISO_VERSAO = '2027-01';   // versão do texto do quadradinho de avisos
const MAX_APARELHOS = 10;
const FACEIS = ['1234', '4321', '0123', '2027'];

function erro(codigo, msg, extra) { const e = new Error(msg); e.http = codigo; e.extra = extra; return e; }

function chaveSecreta() {
  const s = process.env.OTP_SECRET;
  if (!s) throw new Error('OTP_SECRET ausente');
  return s;
}
const mac = (tipo, v) => crypto.createHmac('sha256', chaveSecreta()).update('reav-' + tipo + ':' + v).digest('hex');
const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
const scrypt = (senha, sal) => new Promise((ok, falha) =>
  crypto.scrypt(senha, sal, 32, (e, k) => (e ? falha(e) : ok(k.toString('hex')))));
function igual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ── validação ───────────────────────────────────────────────────────────────
function lerNome(v) {
  const s = String(v == null ? '' : v)
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length < 2) throw erro(400, 'Escreva o seu nome.');
  if (s.length > 80) throw erro(400, 'Nome muito longo (máximo 80 letras).');
  return s;
}
// Brasil com DDD, ou número de fora começando com +. A identidade é sempre a mesma: só números, com o país.
function lerFone(v) {
  const bruto = String(v == null ? '' : v).trim().slice(0, 40);
  const n = LIM.telefoneNorm(bruto);
  const br = /^55\d{10,11}$/.test(n) && LIM.telefoneNorm(n.slice(2)) === n;
  if (br) return n;
  if (bruto[0] === '+' && !n.startsWith('55') && n.length >= 8 && n.length <= 15) return n;
  throw erro(400, 'Confira o WhatsApp: DDD e número. De fora do Brasil, comece com + e o código do país.');
}
function lerSenha(v) {
  const s = String(v == null ? '' : v);
  if (!/^\d{4}$/.test(s)) throw erro(400, 'A senha tem 4 números.');
  return s;
}
const facil = s => /^(\d)\1{3}$/.test(s) || FACEIS.includes(s);
function senhaNova(v) {
  const s = lerSenha(v);
  if (facil(s)) throw erro(400, 'Essa senha é fácil de adivinhar. Escolha outros 4 números.');
  return s;
}
function lerModelo(v) {
  if (v !== 1 && v !== 2) throw erro(400, 'Escolha um dos dois planos.');
  return v;
}
function diaValido(d) {
  if (typeof d !== 'string' || !/^2027-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(d + 'T00:00:00Z');
  return !isNaN(t) && t.toISOString().slice(0, 10) === d;
}
function lerLista(v) {
  if (!Array.isArray(v) || !v.length || v.length > 730) throw erro(400, 'Lista de marcas inválida.');
  const mapa = new Map();
  for (const m of v) {
    if (!m || (m.modelo !== 1 && m.modelo !== 2) || !diaValido(m.dia) || typeof m.lido !== 'boolean') {
      throw erro(400, 'Marca inválida.');
    }
    const idade = Math.min(Math.max(Number(m.idade) || 0, 0), SESSAO_DIAS * DIA_S * 1000);
    const k = m.modelo + m.dia, ja = mapa.get(k);
    if (!ja || idade <= ja.idade) mapa.set(k, { modelo: m.modelo, dia: m.dia, lido: m.lido, idade });
  }
  return [...mapa.values()];
}

// ── banco ───────────────────────────────────────────────────────────────────
let pronto = false;
async function garantir(c) {
  if (pronto) return;
  const sqls = [
    `create table if not exists reavivados_leitores(
      id text primary key, fone text not null unique, nome text not null,
      senha_hash text not null, senha_sal text not null, provisoria boolean not null default false,
      modelo smallint not null default 1, aceite_versao text not null,
      pediu_senha timestamptz, criado_em timestamptz not null default now())`,
    `create table if not exists reavivados_sessoes(
      token_hash text primary key, leitor_id text not null references reavivados_leitores(id) on delete cascade,
      criado_em timestamptz not null default now(), expira timestamptz not null)`,
    `create index if not exists reavivados_sessoes_leitor on reavivados_sessoes(leitor_id)`,
    `create table if not exists reavivados_marcas(
      leitor_id text not null references reavivados_leitores(id) on delete cascade,
      modelo smallint not null check (modelo in (1,2)),
      dia text not null check (dia ~ '^2027-[0-9]{2}-[0-9]{2}$'),
      lido boolean not null, quando timestamptz not null,
      primary key(leitor_id, modelo, dia))`,
    `alter table reavivados_leitores add column if not exists aviso boolean`,        // null = nunca respondeu
    `alter table reavivados_leitores add column if not exists aviso_em timestamptz`,
    `alter table reavivados_leitores add column if not exists aviso_versao text`,
    // A inscrição pertence à SESSÃO do aparelho: saiu, trocou a senha ou apagou a conta, ela cai junto.
    `create table if not exists reavivados_inscricoes(
      endpoint text primary key, p256dh text not null, auth text not null,
      sessao text not null unique references reavivados_sessoes(token_hash) on delete cascade,
      criado_em timestamptz not null default now())`,
    `create table if not exists reavivados_envios(
      leitor_id text not null references reavivados_leitores(id) on delete cascade,
      dia text not null, primary key(leitor_id, dia))`,
    `create table if not exists reavivados_config(chave text primary key, valor jsonb not null)`,
  ];
  for (const s of sqls) {
    // Duas requisições criando ao mesmo tempo: a segunda cai em duplicidade. Ignora.
    try { await c.query(s); } catch (e) { if (!['23505', '42P07'].includes(e && e.code)) throw e; }
  }
  pronto = true;
}

async function limite(c, chave, janela, segundos, max) {
  return (await LIM.contar(c, 'reav-' + chave, janela, segundos)) <= max;
}
// Conta a tentativa de senha ANTES de comparar.
async function tentativa(c, fone) {
  const k = 'senha:' + mac('fone', fone);
  if (!await limite(c, k, '15min', 15 * 60, 5)) throw erro(429, MSG_MUITAS);
  if (!await limite(c, k, 'dia', DIA_S, 20)) throw erro(429, 'Muitas tentativas hoje. Tente amanhã ou toque em "Esqueci a senha".');
}
const acertou = (c, fone) => c.query(
  `delete from seguranca_limites where chave = $1`, ['reav-senha:' + mac('fone', fone)]);

async function novaSessao(c, leitorId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await c.query(`delete from reavivados_sessoes where expira < now()`);
  await c.query(
    `insert into reavivados_sessoes(token_hash, leitor_id, expira)
     values($1, $2, now() + make_interval(days => $3::int))`, [sha(token), leitorId, SESSAO_DIAS]);
  return token;
}
async function leitorDaSessao(c, req) {
  const t = String((req.headers || {})['x-reavivados-token'] || '');
  if (!/^[\w-]{43}$/.test(t)) throw erro(401, 'Entre de novo com o seu WhatsApp e a senha.');
  const r = await c.query(
    `select l.* from reavivados_sessoes s join reavivados_leitores l on l.id = s.leitor_id
      where s.token_hash = $1 and s.expira > now()`, [sha(t)]);
  if (!r.rows.length) throw erro(401, 'Entre de novo com o seu WhatsApp e a senha.');
  return Object.assign(r.rows[0], { token_hash: sha(t) });
}
// O que a PRÓPRIA pessoa recebe. Sem telefone, hash ou sal.
async function retrato(c, l) {
  const r = await c.query(
    `select modelo, dia from reavivados_marcas where leitor_id = $1 and lido order by modelo, dia`, [l.id]);
  const marcas = { 1: [], 2: [] };
  for (const m of r.rows) marcas[m.modelo].push(m.dia);
  // ligado = ESTE aparelho (sessão) tem inscrição confirmada
  const ligado = !!l.token_hash && (await c.query(
    `select 1 from reavivados_inscricoes where sessao = $1`, [l.token_hash])).rows.length > 0;
  return { id: l.id, nome: l.nome, modelo: Number(l.modelo), provisoria: !!l.provisoria, marcas,
    aviso: typeof l.aviso === 'boolean' ? l.aviso : null, ligado };
}

// ── notificação ─────────────────────────────────────────────────────────────
// O servidor manda um POST para o endereço da inscrição: só aceita os serviços de push conhecidos (SSRF).
const HOST_PUSH = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;
function lerInscricao(v) {
  const ruim = () => erro(400, 'Este navegador não mandou uma inscrição válida.');
  const k = (v && v.keys) || {}, e = v && v.endpoint;
  if (typeof e !== 'string' || e.length > 1000 || typeof k.p256dh !== 'string' || typeof k.auth !== 'string') throw ruim();
  let u; try { u = new URL(e); } catch (_) { throw ruim(); }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || !HOST_PUSH.test(u.hostname)) throw ruim();
  const p = Buffer.from(k.p256dh, 'base64url'), a = Buffer.from(k.auth, 'base64url');
  if (p.length !== 65 || p[0] !== 4 || a.length !== 16) throw ruim();
  return { endpoint: u.href, p256dh: p.toString('base64url'), auth: a.toString('base64url') };
}
// Chaves VAPID: as do RADAR, se existirem na Vercel (a inscrição do navegador é uma só por site);
// senão, um par criado uma única vez e guardado no banco. A privada nunca sai daqui.
const tam = (v, n) => { try { return Buffer.from(String(v || ''), 'base64url').length === n; } catch (_) { return false; } };
async function vapid(c) {
  const subject = 'https://radar-atual.vercel.app';
  const pub = process.env.VAPID_PUBLIC, priv = process.env.VAPID_PRIVATE;
  if (tam(pub, 65) && tam(priv, 32)) return { subject, publicKey: pub, privateKey: priv };
  const le = async () => (await c.query(`select valor from reavivados_config where chave = 'vapid'`)).rows[0];
  let r = await le();
  if (!r) {
    const novo = require('web-push').generateVAPIDKeys();
    await c.query(`insert into reavivados_config(chave, valor) values('vapid', $1::jsonb) on conflict(chave) do nothing`,
      [JSON.stringify(novo)]);
    r = await le();   // duas ao mesmo tempo: vale a que gravou primeiro
  }
  return { subject, publicKey: r.valor.publicKey, privateKey: r.valor.privateKey };
}

// ── ações da pessoa ─────────────────────────────────────────────────────────
const PUBLICAS = {
  async cadastrar(c, b, ip) {
    const nome = lerNome(b.nome), fone = lerFone(b.fone), senha = senhaNova(b.senha), modelo = lerModelo(b.modelo);
    if (b.aceite !== true) throw erro(400, 'Marque a autorização para gravar a sua leitura.');
    // igreja inteira pode estar no mesmo Wi-Fi: o teto por IP só pega abuso
    if (ip && !await limite(c, 'cad-ip:' + mac('ip', ip), 'dia', DIA_S, 150)) {
      throw erro(429, 'Muitos cadastros nesta internet hoje. Tente amanhã.');
    }
    const sal = crypto.randomBytes(16).toString('hex');
    const r = await c.query(
      `insert into reavivados_leitores(id, fone, nome, senha_hash, senha_sal, modelo, aceite_versao, aviso, aviso_em, aviso_versao)
       values($1,$2,$3,$4,$5,$6,$7,$8,now(),$9) on conflict(fone) do nothing returning *`,
      [crypto.randomBytes(9).toString('base64url'), fone, nome, await scrypt(senha, sal), sal, modelo, ACEITE_VERSAO,
        b.aviso === true, AVISO_VERSAO]);
    if (!r.rows.length) throw erro(409, 'Este WhatsApp já tem um plano. Toque em "Já comecei" e use a sua senha.', { ja_existe: true });
    const token = await novaSessao(c, r.rows[0].id);
    return { token, leitor: await retrato(c, r.rows[0]) };
  },

  async entrar(c, b, ip) {
    const fone = lerFone(b.fone), senha = lerSenha(b.senha);
    if (ip && !await limite(c, 'ent-ip:' + mac('ip', ip), 'dia', DIA_S, 200)) {
      throw erro(429, 'Muitas tentativas nesta internet hoje. Tente amanhã.');
    }
    await tentativa(c, fone);
    const l = (await c.query(`select * from reavivados_leitores where fone = $1`, [fone])).rows[0];
    // sem conta, gasta o mesmo tempo e responde a mesma coisa
    const h = await scrypt(senha, l ? l.senha_sal : 'sem-conta');
    if (!l || !igual(h, l.senha_hash)) throw erro(401, MSG_SENHA);
    await acertou(c, fone);
    const token = await novaSessao(c, l.id);
    return { token, leitor: await retrato(c, l) };
  },

  async 'pedir-senha'(c, b, ip) {
    const fone = lerFone(b.fone);
    if (ip && !await limite(c, 'ped-ip:' + mac('ip', ip), 'dia', DIA_S, 30)) throw erro(429, 'Muitos pedidos hoje. Tente amanhã.');
    await c.query(`update reavivados_leitores set pediu_senha = now() where fone = $1`, [fone]);
    // mesma resposta com ou sem conta
    return { msg: 'Pedido recebido. Se este WhatsApp tem um plano, a organização pode mandar uma senha provisória por ele.' };
  },
};

const COM_SESSAO = {
  async ler(c, b, l) { return { leitor: await retrato(c, l) }; },

  async marcar(c, b, l) {
    const lista = lerLista(b.lista);
    await c.query(
      `insert into reavivados_marcas as m (leitor_id, modelo, dia, lido, quando)
       select $1::text, x.modelo, x.dia, x.lido, now() - make_interval(secs => x.idade / 1000.0)
         from jsonb_to_recordset($2::jsonb) as x(modelo smallint, dia text, lido boolean, idade double precision)
       on conflict(leitor_id, modelo, dia) do update set lido = excluded.lido, quando = excluded.quando
        where excluded.quando >= m.quando`, [l.id, JSON.stringify(lista)]);
    return { leitor: await retrato(c, l) };
  },

  async modelo(c, b, l) {
    const modelo = lerModelo(b.modelo);
    await c.query(`update reavivados_leitores set modelo = $2 where id = $1`, [l.id, modelo]);
    return { leitor: await retrato(c, Object.assign(l, { modelo })) };
  },

  async senha(c, b, l) {
    const atual = lerSenha(b.atual), nova = senhaNova(b.nova);
    await tentativa(c, l.fone);
    if (!igual(await scrypt(atual, l.senha_sal), l.senha_hash)) throw erro(403, 'A senha atual não confere.');
    await acertou(c, l.fone);
    const sal = crypto.randomBytes(16).toString('hex');
    await c.query(
      `update reavivados_leitores set senha_hash = $2, senha_sal = $3, provisoria = false, pediu_senha = null where id = $1`,
      [l.id, await scrypt(nova, sal), sal]);
    // quem entrou com a senha antiga em outro aparelho precisa entrar de novo
    await c.query(`delete from reavivados_sessoes where leitor_id = $1 and token_hash <> $2`, [l.id, l.token_hash]);
    return { leitor: await retrato(c, Object.assign(l, { provisoria: false })) };
  },

  async aviso(c, b, l) {
    if (typeof b.aceito !== 'boolean') throw erro(400, 'Escolha se quer receber os avisos.');
    await c.query(`update reavivados_leitores set aviso = $2, aviso_em = now(), aviso_versao = $3 where id = $1`,
      [l.id, b.aceito, AVISO_VERSAO]);
    if (!b.aceito) {   // desligar vale para todos os aparelhos da pessoa
      await c.query(`delete from reavivados_inscricoes i using reavivados_sessoes s where s.token_hash = i.sessao and s.leitor_id = $1`, [l.id]);
    }
    return { leitor: await retrato(c, Object.assign(l, { aviso: b.aceito })) };
  },
  async 'aviso-chave'(c) { return { chave: (await vapid(c)).publicKey }; },
  async 'aviso-aparelho'(c, b, l) {
    if (l.aviso !== true) throw erro(409, 'Ligue primeiro o lembrete diário.');
    const i = lerInscricao(b.inscricao);
    // o endereço é do navegador: se era de outra pessoa neste aparelho, passa a ser só desta
    await c.query(`delete from reavivados_inscricoes where sessao = $1 and endpoint <> $2`, [l.token_hash, i.endpoint]);
    await c.query(
      `insert into reavivados_inscricoes(endpoint, p256dh, auth, sessao) values($1,$2,$3,$4)
       on conflict(endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, sessao = excluded.sessao, criado_em = now()`,
      [i.endpoint, i.p256dh, i.auth, l.token_hash]);
    await c.query(
      `delete from reavivados_inscricoes where endpoint in (
         select i.endpoint from reavivados_inscricoes i join reavivados_sessoes s on s.token_hash = i.sessao
          where s.leitor_id = $1 order by i.criado_em desc offset $2::int)`, [l.id, MAX_APARELHOS]);
    return { leitor: await retrato(c, l) };
  },

  async sair(c, b, l) {
    await c.query(`delete from reavivados_sessoes where token_hash = $1`, [l.token_hash]);
    return {};
  },

  async excluir(c, b, l) {
    const senha = lerSenha(b.senha);
    await tentativa(c, l.fone);
    if (!igual(await scrypt(senha, l.senha_sal), l.senha_hash)) throw erro(403, 'A senha não confere.');
    await acertou(c, l.fone);
    await c.query(`delete from reavivados_leitores where id = $1`, [l.id]);   // marcas e acessos caem junto
    return { msg: 'Seus dados foram apagados.' };
  },
};

// ── organização ─────────────────────────────────────────────────────────────
async function conferirAdmin(c, req, ip) {
  const adm = process.env.RADAR_ADMIN_TOKEN, t = String((req.headers || {})['x-radar-admin'] || '');
  const k = 'adm-ip:' + mac('ip', ip || 'sem-ip');
  // IP que já errou demais espera, mesmo que agora acerte (senão a trava não serviria contra adivinhação)
  const r = await c.query(`select contagem from seguranca_limites where chave = $1 and expira > now()`, ['reav-' + k]);
  if (r.rows.length && Number(r.rows[0].contagem) >= 10) throw erro(429, MSG_MUITAS);
  if (adm && t && igual(t, adm)) return;
  if (t) await limite(c, k, '15min', 15 * 60, 10);
  throw erro(403, 'token');
}
const ADMIN = {
  async 'admin-listar'(c) {
    const r = await c.query(
      `select l.id, l.nome, l.fone, l.modelo, l.criado_em, l.pediu_senha, l.provisoria, l.aviso, l.aviso_em,
              (select count(*)::int from reavivados_inscricoes i join reavivados_sessoes s on s.token_hash = i.sessao
                where s.leitor_id = l.id and s.expira > now()) as aparelhos,
              count(*) filter (where m.lido and m.modelo = 1)::int as lidos_1,
              count(*) filter (where m.lido and m.modelo = 2)::int as lidos_2,
              max(m.quando) filter (where m.lido) as ultima
         from reavivados_leitores l left join reavivados_marcas m on m.leitor_id = l.id
        group by l.id order by l.criado_em desc`);
    return { itens: r.rows, gerado_em: new Date().toISOString() };
  },
  async 'admin-liberar'(c, b) {
    let s;
    do { s = String(crypto.randomInt(0, 10000)).padStart(4, '0'); } while (facil(s));
    const sal = crypto.randomBytes(16).toString('hex');
    const r = await c.query(
      `update reavivados_leitores set senha_hash = $2, senha_sal = $3, provisoria = true, pediu_senha = null
        where id = $1 returning fone`, [String(b.id || ''), await scrypt(s, sal), sal]);
    if (!r.rows.length) throw erro(404, 'Leitor não encontrado.');
    await c.query(`delete from reavivados_sessoes where leitor_id = $1`, [String(b.id)]);
    await acertou(c, r.rows[0].fone);
    return { senha: s };
  },
};

function corpo(req) {
  let b = req.body;
  if (Buffer.isBuffer(b)) b = b.toString('utf8');
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (_) { b = null; } }
  return b && typeof b === 'object' && !Array.isArray(b) ? b : {};
}

async function reavivados(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ ok: false, err: 'use POST' }); return; }
  const b = corpo(req), acao = String(b.acao || '');
  const tem = o => Object.prototype.hasOwnProperty.call(o, acao);
  if (!tem(PUBLICAS) && !tem(COM_SESSAO) && !tem(ADMIN)) { res.status(400).json({ ok: false, err: 'acao' }); return; }
  const cs = process.env.RADAR_DB_DATABASE_URL || process.env.RADAR_DB;
  if (!cs) { res.status(503).json({ ok: false, err: MSG_FORA }); return; }
  const c = new Client({ connectionString: cs, ssl: { rejectUnauthorized: false } });
  try {
    await c.connect();
    await garantir(c);
    await LIM.preparar(c);
    const ip = LIM.ipDoCliente(req);
    let r;
    if (tem(PUBLICAS)) r = await PUBLICAS[acao](c, b, ip);
    else if (tem(COM_SESSAO)) r = await COM_SESSAO[acao](c, b, await leitorDaSessao(c, req));
    else { await conferirAdmin(c, req, ip); r = await ADMIN[acao](c, b); }
    res.status(200).json(Object.assign({ ok: true }, r));
  } catch (e) {
    if (e.http) res.status(e.http).json(Object.assign({ ok: false, err: e.message }, e.extra));
    else { console.error('reavivados', acao, (e && e.code) || ''); res.status(503).json({ ok: false, err: MSG_FORA }); }
  } finally {
    try { await c.end(); } catch (_) {}
  }
}

// ══ LEMBRETE DIÁRIO ══
// Quem recebe: aceitou, tem aparelho inscrito e ainda não marcou a leitura de hoje no plano dela.
// Uma vez por pessoa e dia: a vaga em reavivados_envios é ocupada ANTES do envio; rodar de novo não repete.
// Se nenhum aparelho recebeu por falha passageira, a vaga é devolvida no fim para uma nova execução.
// Trava: com CRON_SECRET na Vercel, só com ele (a Vercel manda sozinha). Sem ele, a rota só trabalha das
// 6h às 9h59 de Brasília e, mesmo chamada por estranhos, só manda o que já ia ser mandado, uma vez.
const PRAZO_MS = 40e3, LOTE = 100, JUNTOS = 25;
const brasilia = () => new Date(Date.now() - 3 * 3600e3);

async function enviarLembretes(c, dia) {
  const leituras = require('./reavivados-leituras.json');
  const n = Math.round((Date.parse(dia) - Date.parse('2027-01-01')) / (DIA_S * 1000));
  const texto = m => { const x = leituras[m][n]; return (Array.isArray(x) ? x.join(' e ') : x) + '. Toque para ler e marcar.'; };
  const wp = require('web-push'), chaves = await vapid(c), fim = Date.now() + PRAZO_MS;
  const conta = { enviados: 0, removidos: 0, falhas: 0 }, devolver = [];
  while (Date.now() < fim) {
    const vez = (await c.query(
      `insert into reavivados_envios(leitor_id, dia)
       select l.id, $1::text from reavivados_leitores l
        where l.aviso
          and exists(select 1 from reavivados_inscricoes i join reavivados_sessoes s on s.token_hash = i.sessao
                      where s.leitor_id = l.id and s.expira > now())
          and not exists(select 1 from reavivados_marcas m
                          where m.leitor_id = l.id and m.modelo = l.modelo and m.dia = $1 and m.lido)
          and not exists(select 1 from reavivados_envios e where e.leitor_id = l.id and e.dia = $1)
        limit $2::int
       on conflict do nothing returning leitor_id`, [dia, LOTE])).rows.map(r => r.leitor_id);
    if (!vez.length) break;
    const fila = (await c.query(
      `select i.endpoint, i.p256dh, i.auth, l.id, l.modelo from reavivados_inscricoes i
         join reavivados_sessoes s on s.token_hash = i.sessao join reavivados_leitores l on l.id = s.leitor_id
        where l.id = any($1::text[]) and l.aviso and s.expira > now()`, [vez])).rows;
    const mortos = [], ok = new Set(), falhou = new Set();
    const um = async i => {
      try {
        await wp.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } },
          JSON.stringify({ title: 'Leitura de hoje', body: texto(i.modelo), url: '/reavivados-2027/',
            icon: '/reavivados-2027/icone-192.png', tag: 'reavivados' }),
          { vapidDetails: chaves, TTL: 12 * 3600, timeout: 8000 });
        ok.add(i.id); conta.enviados++;
      } catch (e) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) mortos.push(i.endpoint);
        else { falhou.add(i.id); conta.falhas++; console.error('lembrete', (e && e.statusCode) || 'rede'); }
      }
    };
    const resto = fila.slice();
    await Promise.all(Array.from({ length: JUNTOS }, async () => { while (resto.length) await um(resto.pop()); }));
    if (mortos.length) await c.query(`delete from reavivados_inscricoes where endpoint = any($1::text[])`, [mortos]);
    conta.removidos += mortos.length;
    for (const id of falhou) if (!ok.has(id)) devolver.push(id);
  }
  if (devolver.length) await c.query(`delete from reavivados_envios where dia = $1 and leitor_id = any($2::text[])`, [dia, devolver]);
  await c.query(`delete from reavivados_envios where dia < $1`, [dia]);
  return conta;
}

async function lembrete(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const seg = process.env.CRON_SECRET, h = brasilia();
  if (seg && !igual(String((req.headers || {}).authorization || ''), 'Bearer ' + seg)) { res.status(403).json({ ok: false }); return; }
  if (!seg && (h.getUTCHours() < 6 || h.getUTCHours() > 9)) { res.status(200).json({ ok: true, fora_do_horario: true }); return; }
  const dia = h.toISOString().slice(0, 10), cs = process.env.RADAR_DB_DATABASE_URL || process.env.RADAR_DB;
  if (!diaValido(dia)) { res.status(200).json({ ok: true, fora_do_ano: true }); return; }
  if (!cs) { res.status(503).json({ ok: false }); return; }
  const c = new Client({ connectionString: cs, ssl: { rejectUnauthorized: false } });
  try {
    await c.connect(); await garantir(c);
    const conta = await enviarLembretes(c, dia);
    console.log('lembrete', dia, JSON.stringify(conta));
    res.status(200).json(seg ? Object.assign({ ok: true }, conta) : { ok: true });   // número só para quem tem o segredo
  } catch (e) {
    console.error('lembrete', (e && e.code) || ''); res.status(503).json({ ok: false });
  } finally { try { await c.end(); } catch (_) {} }
}

module.exports = reavivados;
module.exports.lembrete = lembrete;
