// Testes LOCAIS de api/_lib/reavivados.js com um Postgres DE VERDADE em memória (PGlite). Nunca a produção.
// O PGlite não é dependência do RADAR: aponte a pasta dele na variável PGLITE.
// O web-push é dependência do RADAR (npm install); o envio é trocado por um falso, as chaves são de verdade.
// Uso: PGLITE="<pasta>/node_modules/@electric-sql/pglite" node scripts/_teste-reavivados.cjs
const path = require('path'), Module = require('module'), assert = require('assert');
process.env.RADAR_DB = 'postgres://falso'; delete process.env.RADAR_DB_DATABASE_URL;
process.env.RADAR_ADMIN_TOKEN = 'admin-so-para-teste';
process.env.OTP_SECRET = 'segredo-so-para-teste';
const { PGlite } = require(process.env.PGLITE || '@electric-sql/pglite');
const pg = new PGlite();
class Cliente {
  async connect() {} async end() {}
  async query(s, p) { const r = await pg.query(s, p); return { rows: r.rows, rowCount: r.affectedRows || r.rows.length }; }
}
const original = Module._load;
// serviço de push falso: guarda o que saiu e falha com o código pedido para cada endereço
const saiu = [], falhas = new Map();
Module._load = function (n, ...r) {
  if (n === 'pg') return { Client: Cliente };
  const m = original.call(this, n, ...r);
  return n !== 'web-push' ? m : { generateVAPIDKeys: m.generateVAPIDKeys, async sendNotification(s, corpo, op) {
    await new Promise(ok => setTimeout(ok, 1));
    if (falhas.has(s.endpoint)) throw Object.assign(new Error('x'), { statusCode: falhas.get(s.endpoint) });
    saiu.push({ endpoint: s.endpoint, corpo: JSON.parse(corpo), op });
  } };
};
delete process.env.CRON_SECRET; delete process.env.VAPID_PUBLIC; delete process.env.VAPID_PRIVATE;
const h = require(path.join(__dirname, '..', 'api', '_lib', 'reavivados.js'));

async function api(acao, dados = {}, o = {}) {
  const res = { code: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  const headers = { 'x-vercel-forwarded-for': o.ip || '10.0.0.1' };
  if (o.token) headers['x-reavivados-token'] = o.token;
  if (o.admin) headers['x-radar-admin'] = o.admin;
  await h({ method: o.method || 'POST', query: {}, headers, body: Object.assign({}, dados, { acao }) }, res);
  return res;
}
const crypto = require('crypto');
const insc = (nome, host = 'fcm.googleapis.com') => { const e = crypto.createECDH('prime256v1'); e.generateKeys();
  return { endpoint: `https://${host}/fcm/send/${nome}`, keys: { p256dh: e.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } }; };
const relogio = Date.now;
async function lembrar(quando = '2027-03-10T06:10:00-03:00', auth) {
  Date.now = () => Date.parse(quando); saiu.length = 0;
  const res = { code: 0, h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  try { await h.lembrete({ method: 'GET', query: {}, headers: auth ? { authorization: auth } : {} }, res); } finally { Date.now = relogio; }
  return { code: res.code, body: res.body, para: saiu.map(s => s.endpoint.split('/').pop()).sort(), textos: saiu.map(s => s.corpo) };
}
const cad = (nome, fone, senha, x, o) => api('cadastrar', Object.assign({ nome, fone, senha, modelo: 1, aceite: true }, x), o);
const marca = (dia, lido = true, modelo = 1, idade = 0) => ({ modelo, dia, lido, idade });
const ADM = { admin: 'admin-so-para-teste' };
const T = []; const t = (n, f) => T.push([n, f]);
let A, B;

t('duas pessoas criam conta ao mesmo tempo', async () => {
  const [a, b] = await Promise.all([cad('Ana Teste', '(98) 90000-0001', '7391'), cad('Beto Teste', '98900000002', '8264', { modelo: 2 })]);
  assert.equal(a.code, 200); assert.equal(b.code, 200); A = a.body; B = b.body;
  assert.notEqual(A.leitor.id, B.leitor.id); assert.equal(B.leitor.modelo, 2);
});
t('resposta nunca traz telefone, hash ou sal', async () => {
  const s = JSON.stringify([A.leitor, (await api('ler', {}, { token: A.token })).body]);
  assert(!/0000001|fone|hash|"sal|senha/.test(s));
});
t('no banco a senha e o token só existem como hash', async () => {
  const s = JSON.stringify([(await pg.query('select * from reavivados_leitores')).rows, (await pg.query('select * from reavivados_sessoes')).rows]);
  assert(!s.includes('"7391"') && !s.includes(A.token));
});
t('30 leitores marcando ao mesmo tempo: ninguém mistura', async () => {
  const gente = await Promise.all([...Array(30)].map((_, i) => cad('Leitor ' + i, '9891111' + (1000 + i), '5' + (700 + i), {}, { ip: '10.1.0.' + i })));
  const dia = i => '2027-03-' + String(i + 1).padStart(2, '0');
  await Promise.all(gente.map((g, i) => api('marcar', { lista: [marca(dia(i))] }, { token: g.body.token })));
  const fim = await Promise.all(gente.map(g => api('ler', {}, { token: g.body.token })));
  fim.forEach((r, i) => assert.deepEqual(r.body.leitor.marcas, { 1: [dia(i)], 2: [] }));
});
t('A tenta ler e marcar na conta de B mandando id e telefone: fica tudo em A', async () => {
  await api('marcar', { id: B.leitor.id, leitor_id: B.leitor.id, fone: '98900000002', lista: [Object.assign(marca('2027-01-01'), { leitor_id: B.leitor.id })] }, { token: A.token });
  const a = await api('ler', { id: B.leitor.id, fone: '98900000002' }, { token: A.token });
  assert.equal(a.body.leitor.id, A.leitor.id); assert.deepEqual(a.body.leitor.marcas[1], ['2027-01-01']);
  assert.deepEqual((await api('ler', {}, { token: B.token })).body.leitor.marcas, { 1: [], 2: [] });
});
t('sem token ou com token inventado: 401', async () => {
  assert.equal((await api('ler')).code, 401);
  assert.equal((await api('marcar', { lista: [marca('2027-01-01')] }, { token: 'x'.repeat(43) })).code, 401);
  assert.equal((await api('ler', {}, { token: B.leitor.id })).code, 401);
});
t('número repetido (escrito de outro jeito) não entra nem sobrescreve', async () => {
  for (const f of ['+55 98 90000-0001', '098900000001', '98 9 0000 0001']) {
    const r = await cad('Invasor', f, '6183'); assert.equal(r.code, 409); assert(r.body.ja_existe && !r.body.token);
  }
  const r = await api('entrar', { fone: '98900000001', senha: '7391' }); assert.equal(r.body.leitor.nome, 'Ana Teste');
});
t('marcar duas vezes vale uma; desmarcar funciona', async () => {
  await api('marcar', { lista: [marca('2027-01-02')] }, { token: A.token });
  let r = await api('marcar', { lista: [marca('2027-01-02'), marca('2027-01-02')] }, { token: A.token });
  assert.deepEqual(r.body.leitor.marcas[1], ['2027-01-01', '2027-01-02']);
  r = await api('marcar', { lista: [marca('2027-01-02', false)] }, { token: A.token });
  assert.deepEqual(r.body.leitor.marcas[1], ['2027-01-01']);
});
t('marca antiga que chega atrasada não desfaz a mais nova', async () => {
  const r = await api('marcar', { lista: [marca('2027-01-02', true, 1, 3600e3)] }, { token: A.token });
  assert.deepEqual(r.body.leitor.marcas[1], ['2027-01-01']);
});
t('os dois planos guardam marcas separadas e trocar não apaga', async () => {
  await api('marcar', { lista: [marca('2027-05-05', true, 2)] }, { token: A.token });
  const r = await api('modelo', { modelo: 2 }, { token: A.token });
  assert.equal(r.body.leitor.modelo, 2); assert.deepEqual(r.body.leitor.marcas, { 1: ['2027-01-01'], 2: ['2027-05-05'] });
  assert.equal((await api('modelo', { modelo: 3 }, { token: A.token })).code, 400);
});
t('mesma pessoa em dois aparelhos vê as mesmas marcas', async () => {
  const outro = (await api('entrar', { fone: '98900000001', senha: '7391' })).body;
  await api('marcar', { lista: [marca('2027-06-06')] }, { token: outro.token });
  assert((await api('ler', {}, { token: A.token })).body.leitor.marcas[1].includes('2027-06-06'));
  await api('sair', {}, { token: outro.token });
  assert.equal((await api('ler', {}, { token: outro.token })).code, 401);
  assert.equal((await api('ler', {}, { token: A.token })).code, 200);
});
t('datas, planos e listas inválidos: 400', async () => {
  for (const d of ['2026-12-31', '2028-01-01', '2027-02-29', '2027-13-01', '2027-1-1', "2027-01-01'; drop table x", null, 5]) {
    assert.equal((await api('marcar', { lista: [marca(d)] }, { token: A.token })).code, 400, String(d));
  }
  for (const l of [[], null, 'x', [marca('2027-01-01', true, 3)], [marca('2027-01-01', 'sim')], Array(731).fill(marca('2027-01-01'))]) {
    assert.equal((await api('marcar', { lista: l }, { token: A.token })).code, 400);
  }
});
t('ano inteiro de uma vez (fila de quem ficou sem internet)', async () => {
  const dias = [...Array(365)].map((_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));
  const r = await api('marcar', { lista: dias.map(d => marca(d, true, 2)) }, { token: B.token });
  assert.equal(r.body.leitor.marcas[2].length, 365);
});
t('cadastro inválido: nome, número, senha, aceite', async () => {
  const f = '98900000050';
  assert.equal((await cad('', f, '7391')).code, 400); assert.equal((await cad('x'.repeat(81), f, '7391')).code, 400);
  for (const n of ['123', '00000000000', '98 8', '+12', '20900000000']) assert.equal((await cad('Teste', n, '7391')).code, 400, n);
  for (const s of ['123', '12345', 'abcd', '1111', '1234', '']) assert.equal((await cad('Teste', f, s)).code, 400, s);
  assert.equal((await cad('Teste', f, '7391', { aceite: 'true' })).code, 400);
  assert.equal((await cad('De fora', '+244 923 000 000', '7391')).code, 200);
});
t('senha errada: 5 tentativas e trava, mesmo com a certa depois', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await api('entrar', { fone: '98900000002', senha: '100' + i })).code, 401);
  assert.equal((await api('entrar', { fone: '98900000002', senha: '8264' })).code, 429);
  assert.equal((await api('ler', {}, { token: B.token })).code, 200);   // quem já estava dentro continua
  assert.equal((await api('entrar', { fone: '98900000001', senha: '7391' })).code, 200);   // não trava os outros
});
t('rajada de 40 senhas em paralelo: só 5 são comparadas', async () => {
  const r = await Promise.all([...Array(40)].map((_, i) => api('entrar', { fone: '98911111001', senha: String(2000 + i) })));
  assert.equal(r.filter(x => x.code === 401).length, 5); assert.equal(r.filter(x => x.code === 429).length, 35);
});
t('número sem conta responde igual a senha errada', async () => {
  const x = await api('entrar', { fone: '98900000077', senha: '7391' }), y = await api('entrar', { fone: '98900000001', senha: '9999' });
  assert.deepEqual([x.code, x.body], [y.code, y.body]);
  const p = await api('pedir-senha', { fone: '98900000077' }), q = await api('pedir-senha', { fone: '98900000002' });
  assert.deepEqual(p.body, q.body);
});
t('limite de tentativas por IP', async () => {
  let r; for (let i = 0; i < 201; i++) r = await api('entrar', { fone: '9892222' + (1000 + i), senha: '7391' }, { ip: '10.9.9.9' });
  assert.equal(r.code, 429);
});
t('listagem sem token ou com token errado: 403, e trava por IP', async () => {
  assert.equal((await api('admin-listar')).code, 403);
  assert.equal((await api('admin-liberar', { id: A.leitor.id })).code, 403);
  assert.equal((await api('admin-listar', {}, { token: A.token })).code, 403);
  for (let i = 0; i < 10; i++) assert.equal((await api('admin-listar', {}, { admin: 'errado', ip: '10.8.8.8' })).code, 403);
  const r = await api('admin-listar', {}, { admin: 'admin-so-para-teste', ip: '10.8.8.8' });
  assert.equal(r.code, 429); assert(!r.body.itens);
});
t('painel lista certo, com pedido de senha, sem hash', async () => {
  const r = await api('admin-listar', {}, ADM); assert.equal(r.code, 200);
  const a = r.body.itens.find(i => i.id === A.leitor.id), b = r.body.itens.find(i => i.id === B.leitor.id);
  assert.equal(a.fone, '5598900000001'); assert.deepEqual([a.lidos_1, a.lidos_2], [2, 1]); assert(a.ultima);
  assert.equal(b.lidos_2, 365); assert(b.pediu_senha); assert(!/hash|senha_sal/.test(JSON.stringify(r.body)));
});
t('senha provisória: derruba o acesso antigo, destrava e permite trocar', async () => {
  const s = (await api('admin-liberar', { id: B.leitor.id }, ADM)).body.senha; assert(/^\d{4}$/.test(s));
  assert.equal((await api('ler', {}, { token: B.token })).code, 401);
  const e = await api('entrar', { fone: '98900000002', senha: s }); assert.equal(e.code, 200);
  assert.equal(e.body.leitor.provisoria, true); assert.equal(e.body.leitor.marcas[2].length, 365);
  const errada = s === '0001' ? '0002' : '0001';
  assert.equal((await api('senha', { atual: errada, nova: '5927' }, { token: e.body.token })).code, 403);
  const n = await api('senha', { atual: s, nova: '5927' }, { token: e.body.token }); assert.equal(n.body.leitor.provisoria, false);
  assert.equal((await api('entrar', { fone: '98900000002', senha: '5927' })).code, 200);
  B.token = e.body.token;
});
t('excluir exige a senha, apaga tudo e não toca nos outros', async () => {
  assert.equal((await api('excluir', { senha: '1357' }, { token: B.token })).code, 403);
  assert.equal((await api('excluir', { senha: '5927' }, { token: B.token })).code, 200);
  for (const tb of ['leitores where id', 'marcas where leitor_id', 'sessoes where leitor_id']) {
    assert.equal((await pg.query(`select 1 from reavivados_${tb} = $1`, [B.leitor.id])).rows.length, 0);
  }
  assert.equal((await api('ler', {}, { token: B.token })).code, 401);
  assert.equal((await api('ler', {}, { token: A.token })).body.leitor.marcas[1].length, 2);
  const de_novo = await cad('Beto de novo', '98900000002', '8264'); assert.deepEqual(de_novo.body.leitor.marcas, { 1: [], 2: [] });
});
// ── lembrete diário ──
const C = {};
const inscrever = (k, nome) => api('aviso-aparelho', { inscricao: C[k + '_i'] = insc(nome || k) }, { token: C[k].token });
t('aviso: só quem marcou o quadradinho; data e versão gravadas', async () => {
  C.sim = (await cad('Sim Teste', '98955550001', '7391', { aviso: true, modelo: 2 })).body;
  C.nao = (await cad('Não Teste', '98955550002', '7391')).body;
  C.txt = (await cad('Texto Teste', '98955550003', '7391', { aviso: 'true' })).body;
  assert.deepEqual([C.sim.leitor.aviso, C.nao.leitor.aviso, C.txt.leitor.aviso, C.sim.leitor.ligado], [true, false, false, false]);
  const r = (await pg.query(`select aviso_em, aviso_versao from reavivados_leitores where id = $1`, [C.sim.leitor.id])).rows[0];
  assert(r.aviso_em && r.aviso_versao);
  await pg.query(`update reavivados_leitores set aviso = null where id = $1`, [C.txt.leitor.id]);   // cadastro antigo
  assert.equal((await api('ler', {}, { token: C.txt.token })).body.leitor.aviso, null);
});
t('aviso: inscrição só com sessão e aceite; "ligado" só no aparelho confirmado', async () => {
  assert.equal((await api('aviso-aparelho', { inscricao: insc('x') })).code, 401);
  assert.equal((await inscrever('nao')).code, 409);
  const r = await inscrever('sim'); assert.equal(r.code, 200); assert.equal(r.body.leitor.ligado, true);
  C.sim2 = (await api('entrar', { fone: '98955550001', senha: '7391' })).body;
  assert.equal(C.sim2.leitor.ligado, false); assert.equal(C.sim2.leitor.aviso, true);
});
t('aviso: endereço de push estranho é recusado (SSRF)', async () => {
  const bons = ['updates.push.services.mozilla.com', 'web.push.apple.com', 'wns2-bl2p.notify.windows.com'];
  const manda = i => api('aviso-aparelho', { inscricao: i }, { token: C.sim2.token });
  for (const b of bons) assert.equal((await manda(insc('bom', b))).code, 200, b);
  const k = insc('x').keys;
  for (const e of ['http://fcm.googleapis.com/a', 'https://127.0.0.1/a', 'https://localhost/a', 'https://169.254.169.254/a', 'https://fcm.googleapis.com.mal.com/a',
    'https://mal.com/fcm.googleapis.com', 'https://fcm.googleapis.com:8080/a', 'https://a:b@fcm.googleapis.com/a', 'https://malnotify.windows.com/a', 'https://push.apple.com.mal.com/', 'file:///etc/passwd', '', null, 'x'.repeat(1200)]) {
    assert.equal((await manda({ endpoint: e, keys: k })).code, 400, String(e));
  }
  for (const i of [null, {}, { endpoint: insc('x').endpoint }, { endpoint: insc('x').endpoint, keys: { p256dh: 'AAAA', auth: k.auth } }, { endpoint: insc('x').endpoint, keys: { p256dh: k.p256dh, auth: 'AA' } }]) assert.equal((await manda(i)).code, 400);
  await api('sair', {}, { token: C.sim2.token });
});
t('aviso: chave privada nunca sai, e a pública é sempre a mesma', async () => {
  const r = await Promise.all([1, 2, 3].map(() => api('aviso-chave', {}, { token: C.sim.token })));
  assert.equal(new Set(r.map(x => x.body.chave)).size, 1); assert.deepEqual(Object.keys(r[0].body).sort(), ['chave', 'ok']);
  assert.equal(Buffer.from(r[0].body.chave, 'base64url').length, 65);
  assert.equal((await api('aviso-chave')).code, 401);
});
t('lembrete: manda a leitura certa do plano da pessoa, uma vez só por dia', async () => {
  const a = await lembrar(); assert.equal(a.code, 200); assert.deepEqual(a.para, ['sim']);
  const PL = JSON.parse(/var PL=(\{.*\});/.exec(require('fs').readFileSync(path.join(__dirname, '../public/reavivados-2027/index.html'), 'utf8'))[1]);
  assert.deepEqual(PL, require('../api/_lib/reavivados-leituras.json'));       // página e servidor com o mesmo plano
  assert(a.textos[0].body.startsWith(PL[2][68] + '.')); assert.equal(a.textos[0].url, '/reavivados-2027/');
  assert.deepEqual((await lembrar()).para, []);
  const r = await Promise.all([lembrar('2027-03-11T06:10:00-03:00'), lembrar('2027-03-11T06:10:00-03:00')]);
  assert.equal(r[0].code + r[1].code, 400); assert.equal(saiu.length, 1);         // duas execuções juntas: um envio
});
t('lembrete: quem já marcou hoje no plano dela não recebe; marca do outro plano não conta', async () => {
  await api('marcar', { lista: [marca('2027-03-12', true, 2)] }, { token: C.sim.token });
  assert.deepEqual((await lembrar('2027-03-12T06:10:00-03:00')).para, []);
  await api('marcar', { lista: [marca('2027-03-13', true, 1)] }, { token: C.sim.token });
  assert.deepEqual((await lembrar('2027-03-13T06:10:00-03:00')).para, ['sim']);
  await api('marcar', { lista: [marca('2027-03-14', true, 2), marca('2027-03-14', false, 2)] }, { token: C.sim.token });
  assert.deepEqual((await lembrar('2027-03-14T06:10:00-03:00')).para, ['sim']);
});
t('lembrete: desligar apaga a inscrição e o aceite, em todos os aparelhos', async () => {
  const r = await api('aviso', { aceito: false }, { token: C.sim.token });
  assert.deepEqual([r.body.leitor.aviso, r.body.leitor.ligado], [false, false]);
  assert.equal((await pg.query('select 1 from reavivados_inscricoes')).rows.length, 0);
  assert.deepEqual((await lembrar('2027-03-15T06:10:00-03:00')).para, []);
  assert.equal((await inscrever('sim')).code, 409);
  assert.equal((await api('aviso', { aceito: 'sim' }, { token: C.sim.token })).code, 400);
  await api('aviso', { aceito: true }, { token: C.sim.token }); await inscrever('sim');
});
t('lembrete: duas pessoas no mesmo aparelho, só a última recebe; sair corta', async () => {
  await api('aviso', { aceito: true }, { token: C.nao.token });
  const mesma = C.sim_i; assert.equal((await api('aviso-aparelho', { inscricao: mesma }, { token: C.nao.token })).body.leitor.ligado, true);
  assert.equal((await api('ler', {}, { token: C.sim.token })).body.leitor.ligado, false);
  const r = await lembrar('2027-03-16T06:10:00-03:00'); assert.equal(r.para.length, 1);
  assert(r.textos[0].body.includes(' e '));                                      // plano 1, da pessoa nova, e não o sequencial
  await api('sair', {}, { token: C.nao.token });
  assert.deepEqual((await lembrar('2027-03-17T06:10:00-03:00')).para, []);
});
t('lembrete: inscrição vencida é apagada; falha passageira tenta de novo sem repetir quem recebeu', async () => {
  await inscrever('sim', 'vence'); falhas.set(C.sim_i.endpoint, 410);
  assert.deepEqual((await lembrar('2027-03-18T06:10:00-03:00')).para, []);
  assert.equal((await api('ler', {}, { token: C.sim.token })).body.leitor.ligado, false);
  await inscrever('sim', 'passa'); C.sim3 = (await api('entrar', { fone: '98955550001', senha: '7391' })).body;
  falhas.set(C.sim_i.endpoint, 500); const ce = console.error; console.error = () => {};
  try { assert.deepEqual((await lembrar('2027-03-19T06:10:00-03:00')).para, []); } finally { console.error = ce; }
  falhas.clear(); assert.deepEqual((await lembrar('2027-03-19T06:40:00-03:00')).para, ['passa']);
  assert.deepEqual((await lembrar('2027-03-19T07:00:00-03:00')).para, []);
  await inscrever('sim3', 'dois'); falhas.set(C.sim_i.endpoint, 500); console.error = () => {};
  try { assert.deepEqual((await lembrar('2027-03-20T06:10:00-03:00')).para, ['dois']); } finally { console.error = ce; }
  falhas.clear(); assert.deepEqual((await lembrar('2027-03-20T07:10:00-03:00')).para, []);   // um aparelho já recebeu
});
t('lembrete: rota sem autorização', async () => {
  for (const q of ['2027-03-21T05:59:00-03:00', '2027-03-21T10:00:00-03:00', '2027-03-21T23:00:00-03:00']) { const r = await lembrar(q); assert(r.body.fora_do_horario); assert.equal(r.para.length, 0); }
  assert((await lembrar('2028-01-01T06:10:00-03:00')).body.fora_do_ano);
  process.env.CRON_SECRET = 'segredo-cron';
  try {
    for (const a of [undefined, 'Bearer errado', 'segredo-cron']) { const r = await lembrar('2027-03-21T06:10:00-03:00', a); assert.equal(r.code, 403); assert.equal(r.para.length, 0); }
    const r = await lembrar('2027-03-21T06:10:00-03:00', 'Bearer segredo-cron'); assert.equal(r.body.enviados, 2);
  } finally { delete process.env.CRON_SECRET; }
  assert.deepEqual((await lembrar('2027-03-22T06:10:00-03:00')).body, { ok: true });   // sem segredo não conta nada
});
t('lembrete: 250 pessoas em lotes, cada uma uma vez', async () => {
  await pg.query(`insert into reavivados_leitores(id,fone,nome,senha_hash,senha_sal,aceite_versao,aviso) select 'm'||g,'m'||g,'x','x','x','x',true from generate_series(1,250) g`);
  await pg.query(`insert into reavivados_sessoes(token_hash,leitor_id,expira) select 't'||g,'m'||g,now()+interval '400 days' from generate_series(1,250) g`);
  await pg.query(`insert into reavivados_inscricoes(endpoint,p256dh,auth,sessao) select 'https://fcm.googleapis.com/m'||g,'x','x','t'||g from generate_series(1,250) g`);
  const r = await lembrar('2027-03-23T06:10:00-03:00'); assert.equal(r.para.length, 252); assert.equal(new Set(r.para).size, 252);
  await pg.query(`delete from reavivados_leitores where fone like 'm%'`);
});
t('painel: mostra aceite e notificação ativa, sem endereço; excluir apaga a inscrição', async () => {
  const r = await api('admin-listar', {}, ADM), s = r.body.itens.find(i => i.id === C.sim.leitor.id), n = r.body.itens.find(i => i.id === C.nao.leitor.id);
  assert.deepEqual([s.aviso, s.aparelhos, n.aviso, n.aparelhos], [true, 2, true, 0]); assert(!/endpoint|p256dh|googleapis/.test(JSON.stringify(r.body)));
  await api('excluir', { senha: '7391' }, { token: C.sim.token });
  assert.equal((await pg.query('select 1 from reavivados_inscricoes')).rows.length, 0);
});
t('GET é recusado, ação estranha é recusada e nada vai para cache', async () => {
  const g = await api('ler', {}, { method: 'GET', token: A.token }); assert.equal(g.code, 405); assert.equal(g.headers['Cache-Control'], 'no-store');
  for (const a of ['', 'x', 'constructor', '__proto__', 'toString']) assert.equal((await api(a)).code, 400, a);
});
t('banco fora do ar: 503, sem detalhe interno', async () => {
  const q = Cliente.prototype.query; Cliente.prototype.query = async () => { throw new Error('segredo do banco'); };
  const ce = console.error; console.error = () => {};
  try { const r = await cad('X Y', '98900000099', '7391'); assert.equal(r.code, 503); assert(!/segredo/.test(JSON.stringify(r.body))); }
  finally { Cliente.prototype.query = q; console.error = ce; }
});

(async () => {
  let ruins = 0;
  for (const [n, f] of T) {
    try { await f(); console.log('ok     ' + n); }
    catch (e) { ruins++; console.log('FALHOU ' + n + '\n   ' + String(e.stack || e).split('\n').slice(0, 5).join('\n   ')); }
  }
  console.log(`\n${T.length - ruins} de ${T.length} passaram`); process.exit(ruins ? 1 : 0);
})();
