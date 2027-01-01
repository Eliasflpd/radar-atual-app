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
// ORGANIZAÇÃO (cabeçalho x-radar-admin = RADAR_ADMIN_TOKEN):
//   admin-listar | admin-liberar {id}                   senha provisória, mostrada uma vez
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
  return { id: l.id, nome: l.nome, modelo: Number(l.modelo), provisoria: !!l.provisoria, marcas };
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
      `insert into reavivados_leitores(id, fone, nome, senha_hash, senha_sal, modelo, aceite_versao)
       values($1,$2,$3,$4,$5,$6,$7) on conflict(fone) do nothing returning *`,
      [crypto.randomBytes(9).toString('base64url'), fone, nome, await scrypt(senha, sal), sal, modelo, ACEITE_VERSAO]);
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
      `select l.id, l.nome, l.fone, l.modelo, l.criado_em, l.pediu_senha, l.provisoria,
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

module.exports = reavivados;
