// Testes LOCAIS do handler de fotos e perfil dos pastores (api/_lib/fotos-pastor.js).
// Banco FALSO em memória (nada de rede, nunca o banco de produção). Uso: node scripts/_teste-fotos-pastor.cjs
const Module = require('module');
const path = require('path');
const assert = require('assert');

process.env.RADAR_DB = 'postgres://falso';
process.env.RADAR_ADMIN_TOKEN = 'token-admin-so-para-teste';
process.env.OTP_SECRET = 'segredo-so-para-teste';

const db = { envios: [], limites: new Map(), seq: 1 };

class ClienteFalso {
  async connect() {}
  async end() {}
  async query(sql, p = []) {
    const s = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    if (s.startsWith('create ') || s.startsWith('alter ')) return { rows: [], rowCount: 0 };
    if (s.startsWith('delete from seguranca_limites')) return { rows: [], rowCount: 0 };
    if (s.startsWith('insert into seguranca_limites')) {
      const k = p[0] + '|' + p[1];
      const n = (db.limites.get(k) || 0) + 1;
      db.limites.set(k, n);
      return { rows: [{ contagem: n }], rowCount: 1 };
    }
    if (s.startsWith('insert into radar_fotos_pastor')) {
      db.envios.push({ id: db.seq++, pastor_id: p[0], tipo: p[1], nome: p[2], whatsapp: p[3], imagem: p[4],
        imagem_tipo: p[5], campos: JSON.parse(p[6]), status: 'pendente', ip_hash: p[7], alvo_nome: p[8], criado_em: new Date() });
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('from radar_fotos_pastor') && s.includes('where id = $1')) {
      const r = db.envios.filter(e => e.id === p[0]).map(e => ({ imagem: e.imagem, imagem_tipo: e.imagem_tipo }));
      return { rows: r, rowCount: r.length };
    }
    if (s.startsWith('update radar_fotos_pastor')) {
      const e = db.envios.find(x => x.id === p[1]);
      if (e) e.status = p[0];
      return { rows: e ? [{ id: e.id, status: e.status }] : [], rowCount: e ? 1 : 0 };
    }
    if (s.includes('where status = \'aprovada\'')) {
      const r = db.envios.filter(e => e.status === 'aprovada')
        .map(e => ({ id: e.id, pastor_id: e.pastor_id, tipo: e.tipo, campos: e.campos, imagem_tipo: e.imagem_tipo, tem_imagem: !!e.imagem }));
      return { rows: r, rowCount: r.length };
    }
    if (s.includes('from radar_fotos_pastor')) {
      // listagem: NUNCA inclui o bytea da imagem
      const r = db.envios.map(e => ({ id: e.id, pastor_id: e.pastor_id, tipo: e.tipo, nome: e.nome,
        whatsapp: e.whatsapp, campos: e.campos, status: e.status, imagem_tipo: e.imagem_tipo, tem_imagem: !!e.imagem }));
      return { rows: r, rowCount: r.length };
    }
    throw new Error('SQL não previsto no teste: ' + s.slice(0, 80));
  }
}

const original = Module._load;
Module._load = function (req, ...r) {
  return req === 'pg' ? { Client: ClienteFalso } : original.call(this, req, ...r);
};

const handler = require(path.join(__dirname, '..', 'api', '_lib', 'fotos-pastor.js'));

// imagens mínimas com a assinatura certa (o teste confere o TIPO pelos bytes)
const JPEG = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(400, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.alloc(40, 1)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(30, 2)]);
const b64 = b => b.toString('base64');

function fakeRes() {
  const r = { code: 200, body: undefined, headers: {}, raw: undefined };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.status = c => { r.code = c; return r; };
  r.json = o => { r.body = o; return r; };
  r.end = d => { r.raw = d; return r; };
  return r;
}
async function chamar({ method = 'POST', query = {}, body = {}, ip = '10.0.0.1' } = {}) {
  const req = { method, query, body, headers: { 'x-vercel-forwarded-for': ip } };
  const res = fakeRes();
  await handler(req, res);
  return res;
}
const enviarAs = (extra, ip) => chamar({ query: { acao: 'enviar' }, ip,
  body: Object.assign({ pastor_id: 'david-batalha', whatsapp: '98 90000-0001', autorizacao: true }, extra) });

const TESTES = [];
const teste = (nome, fn) => TESTES.push({ nome, fn });

teste('envio válido com foto JPEG e cidade -> 200, pendente, não troca nada', async () => {
  const r = await enviarAs({ nome: 'Pr. David', imagem: 'data:image/jpeg;base64,' + b64(JPEG),
    cidade: 'São Luís', tipo: 'troca' }, '10.0.0.2');
  assert.strictEqual(r.code, 200);
  assert.match(r.body.msg, /Recebemos! Sua foto entra no ar depois da conferência\./);
  const e = db.envios[db.envios.length - 1];
  assert.strictEqual(e.status, 'pendente');
  assert.strictEqual(e.imagem_tipo, 'image/jpeg');
  assert.strictEqual(e.campos.cidade, 'São Luís');
});

teste('pastor inexistente -> 404', async () => {
  const r = await enviarAs({ pastor_id: 'nao-existe', cidade: 'X' }, '10.0.0.3');
  assert.strictEqual(r.code, 404);
});

teste('arquivo que não é imagem (texto com cara de .jpg) -> 400', async () => {
  const r = await enviarAs({ imagem: b64(Buffer.from('<html><script>alert(1)</script></html>')) }, '10.0.0.4');
  assert.strictEqual(r.code, 400);
  assert.match(r.body.err, /JPEG, PNG ou WebP/);
});

teste('imagem grande demais -> 413', async () => {
  const grande = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF]), Buffer.alloc(800 * 1024, 3)]);
  const r = await enviarAs({ imagem: b64(grande) }, '10.0.0.5');
  assert.strictEqual(r.code, 413);
});

teste('PNG e WebP aceitos pelos bytes', async () => {
  const a = await enviarAs({ imagem: b64(PNG) }, '10.0.1.1');
  const b = await enviarAs({ imagem: b64(WEBP) }, '10.0.1.2');
  assert.strictEqual(a.code, 200); assert.strictEqual(b.code, 200);
  assert.strictEqual(db.envios[db.envios.length - 2].imagem_tipo, 'image/png');
  assert.strictEqual(db.envios[db.envios.length - 1].imagem_tipo, 'image/webp');
});

teste('sem autorização marcada -> 400', async () => {
  const r = await chamar({ query: { acao: 'enviar' }, ip: '10.0.2.1',
    body: { pastor_id: 'david-batalha', whatsapp: '98900000001', cidade: 'X' } });
  assert.strictEqual(r.code, 400);
  assert.match(r.body.err, /Sou eu e autorizo/);
});

teste('sem WhatsApp -> 400', async () => {
  const r = await chamar({ query: { acao: 'enviar' }, ip: '10.0.2.2',
    body: { pastor_id: 'david-batalha', autorizacao: true, cidade: 'X' } });
  assert.strictEqual(r.code, 400);
});

teste('só a cidade, sem foto -> 200', async () => {
  const r = await enviarAs({ cidade: 'Imperatriz' }, '10.0.3.1');
  assert.strictEqual(r.code, 200);
  const e = db.envios[db.envios.length - 1];
  assert.strictEqual(e.imagem, null);
  assert.deepStrictEqual(e.campos, { cidade: 'Imperatriz' });
});

teste('tudo vazio -> 400 com mensagem gentil', async () => {
  const r = await enviarAs({ nome: 'Alguém', bairro: '   ' }, '10.0.3.2');
  assert.strictEqual(r.code, 400);
  assert.match(r.body.err, /Preencha pelo menos um item/);
});

teste('texto longo demais -> 400 com aviso do campo', async () => {
  const r = await enviarAs({ versiculo: 'x'.repeat(300) }, '10.0.3.3');
  assert.strictEqual(r.code, 400);
  assert.match(r.body.err, /Versículo ou frase/);
});

teste('cargo fora da lista -> 400', async () => {
  const r = await enviarAs({ cargo: 'Bispo do universo' }, '10.0.3.4');
  assert.strictEqual(r.code, 400);
});

teste('cargo da lista e bairro gravados', async () => {
  const r = await enviarAs({ cargo: 'Presbítero', bairro: 'Centro' }, '10.0.3.5');
  assert.strictEqual(r.code, 200);
  const e = db.envios[db.envios.length - 1];
  assert.deepStrictEqual(e.campos, { cargo: 'Presbítero', bairro: 'Centro' });
});

teste('limite por pastor: 10 por dia, o 11º recusa', async () => {
  // o contador do pastor já tem os envios dos testes anteriores; zera só a chave do pastor
  for (const k of [...db.limites.keys()]) if (k.startsWith('fotos-pastor:david-batalha')) db.limites.delete(k);
  let ultimo = null;
  for (let i = 0; i < 11; i++) ultimo = await enviarAs({ cidade: 'C' + i }, '10.9.' + i + '.1');
  assert.strictEqual(ultimo.code, 429);
});

teste('limite por IP: 20 por dia, o 21º recusa', async () => {
  let ultimo = null;
  for (let i = 0; i < 21; i++) {
    ultimo = await chamar({ query: { acao: 'enviar' }, ip: '172.16.0.9',
      body: { pastor_id: 'david-batalha', whatsapp: '98900000001', autorizacao: true, cidade: 'I' + i } });
    // o limite por pastor (10/dia) é zerado a cada envio, para isolar o limite por IP
    for (const k of [...db.limites.keys()]) if (k.startsWith('fotos-pastor:')) db.limites.delete(k);
  }
  assert.strictEqual(ultimo.code, 429);
});

teste('listagem sem token -> 403', async () => {
  const r = await chamar({ method: 'GET', query: { acao: 'listar' } });
  assert.strictEqual(r.code, 403);
});

teste('listagem com token errado -> 403', async () => {
  const r = await chamar({ method: 'GET', query: { acao: 'listar', token: 'errado' } });
  assert.strictEqual(r.code, 403);
});

teste('listagem com token: sem bytes de imagem nem IP', async () => {
  const r = await chamar({ method: 'GET', query: { acao: 'listar', token: process.env.RADAR_ADMIN_TOKEN } });
  assert.strictEqual(r.code, 200);
  assert.ok(r.body.itens.length > 0);
  for (const it of r.body.itens) {
    assert.ok(!('imagem' in it) && !('ip_hash' in it));
    assert.ok(typeof it.tem_imagem === 'boolean');
  }
});

teste('imagem só com token; devolve o tipo real com nosniff', async () => {
  const id = db.envios.find(e => e.imagem).id;
  const semToken = await chamar({ method: 'GET', query: { acao: 'imagem', id: String(id) } });
  assert.strictEqual(semToken.code, 403);
  const r = await chamar({ method: 'GET', query: { acao: 'imagem', id: String(id), token: process.env.RADAR_ADMIN_TOKEN } });
  assert.strictEqual(r.headers['Content-Type'], 'image/jpeg');
  assert.strictEqual(r.headers['X-Content-Type-Options'], 'nosniff');
  assert.ok(Buffer.isBuffer(r.raw));
});

teste('tentativa de HTML no nome: é gravada como texto e a listagem é JSON', async () => {
  const r = await enviarAs({ nome: '<img src=x onerror=alert(1)>', cidade: 'Z' }, '10.8.8.8');
  assert.strictEqual(r.code, 200);
  const l = await chamar({ method: 'GET', query: { acao: 'listar', token: process.env.RADAR_ADMIN_TOKEN } });
  const achou = l.body.itens.find(i => i.nome && i.nome.includes('<img'));
  assert.ok(achou, 'o nome aparece na listagem como dado');
});

teste('decidir: aprovar e recusar só com token; exportar não traz WhatsApp', async () => {
  const id = db.envios[0].id;
  const sem = await chamar({ query: { acao: 'decidir' }, body: { id, status: 'aprovada' } });
  assert.strictEqual(sem.code, 403);
  const ok = await chamar({ query: { acao: 'decidir', token: process.env.RADAR_ADMIN_TOKEN }, body: { id, status: 'aprovada' } });
  assert.strictEqual(ok.code, 200);
  const rec = await chamar({ query: { acao: 'decidir', token: process.env.RADAR_ADMIN_TOKEN }, body: { id: db.envios[1].id, status: 'recusada' } });
  assert.strictEqual(rec.code, 200);
  const ex = await chamar({ method: 'GET', query: { acao: 'exportar', token: process.env.RADAR_ADMIN_TOKEN } });
  assert.strictEqual(ex.code, 200);
  assert.ok(ex.body.itens.every(i => !('whatsapp' in i) && !('nome' in i)));
  assert.ok(ex.body.itens.some(i => i.id === id));
});

teste('pedido de remoção: aceito, sem foto nem dados', async () => {
  const r = await chamar({ query: { acao: 'enviar' }, ip: '10.7.7.7',
    body: { pastor_id: 'david-batalha', tipo: 'remocao', whatsapp: '98900000001', autorizacao: true } });
  assert.strictEqual(r.code, 200);
  assert.strictEqual(db.envios[db.envios.length - 1].tipo, 'remocao');
  // o exportador traz o TIPO: remoção aprovada não pode sair igual a uma troca
  const id = db.envios[db.envios.length - 1].id;
  await chamar({ query: { acao: 'decidir', token: process.env.RADAR_ADMIN_TOKEN }, body: { id, status: 'aprovada' } });
  const ex = await chamar({ method: 'GET', query: { acao: 'exportar', token: process.env.RADAR_ADMIN_TOKEN } });
  const item = ex.body.itens.find(i => i.id === id);
  assert.ok(item, 'remoção aprovada entra no exportador');
  assert.strictEqual(item.tipo, 'remocao');
  assert.ok(ex.body.itens.every(i => 'tipo' in i));
});

const enviarNovo = (extra, ip) => chamar({ query: { acao: 'enviar' }, ip,
  body: Object.assign({ tipo: 'novo', whatsapp: '98900000002', autorizacao: true }, extra) });

teste('perfil novo sem nome completo -> 400', async () => {
  const r = await enviarNovo({ cidade: 'Imperatriz' }, '10.6.0.1');
  assert.strictEqual(r.code, 400);
  assert.match(r.body.err, /nome completo/);
});

teste('perfil novo só com o nome -> 200, tipo novo, sem pastor_id existente', async () => {
  const r = await enviarNovo({ nome_completo: 'Pr. Novo Nome' }, '10.6.0.2');
  assert.strictEqual(r.code, 200);
  assert.match(r.body.msg, /seu perfil entra no ar/);
  const e = db.envios[db.envios.length - 1];
  assert.strictEqual(e.tipo, 'novo');
  assert.strictEqual(e.pastor_id, 'novo');
  assert.strictEqual(e.status, 'pendente');
});

teste('perfil novo com nome, foto e cargo -> 200 com imagem', async () => {
  const r = await enviarNovo({ nome_completo: 'Auxiliar Teste', cargo: 'Auxiliar', imagem: b64(JPEG) }, '10.6.0.3');
  assert.strictEqual(r.code, 200);
  assert.ok(Buffer.isBuffer(db.envios[db.envios.length - 1].imagem));
});

teste('perfil novo sem autorização ou sem WhatsApp -> 400', async () => {
  const a = await chamar({ query: { acao: 'enviar' }, ip: '10.6.0.4', body: { tipo: 'novo', whatsapp: '98900000002', nome_completo: 'X' } });
  const b2 = await chamar({ query: { acao: 'enviar' }, ip: '10.6.0.5', body: { tipo: 'novo', autorizacao: true, nome_completo: 'X' } });
  assert.strictEqual(a.code, 400); assert.strictEqual(b2.code, 400);
});

teste('perfil novo: teto global de 50 por dia, o 51º recusa', async () => {
  for (const k of [...db.limites.keys()]) if (k.startsWith('fotos-novo')) db.limites.delete(k);
  let ultimo = null;
  for (let i = 0; i < 51; i++) ultimo = await enviarNovo({ nome_completo: 'Pessoa ' + i }, '10.5.' + i + '.1');
  assert.strictEqual(ultimo.code, 429);
});

teste('o bloco de envio nunca usa /api/visita (rota intacta)', async () => {
  const fs = require('fs');
  const txt = fs.readFileSync(path.join(__dirname, '..', 'api', '_lib', 'visita.js'), 'utf8');
  assert.ok(txt.includes('radar_visitas'));
});

teste('alvo ago-81 (item da lista): só foto -> 200, guarda o nome do item', async () => {
  const r = await enviarAs({ pastor_id: 'ago-81', alvo_nome: '81. Pr. Genael dos Santos', autorizacao: true,
    whatsapp: '98900000001', imagem: 'data:image/jpeg;base64,' + b64(JPEG), cidade: 'ignorada', tipo: 'troca' }, '10.9.1.1');
  assert.strictEqual(r.code, 200);
  const e = db.envios[db.envios.length - 1];
  assert.strictEqual(e.pastor_id, 'ago-81');
  assert.strictEqual(e.alvo_nome, '81. Pr. Genael dos Santos');
  assert.deepStrictEqual(e.campos, {}, 'campos de texto não valem para o item da aba');
});

teste('alvo ago fora da lista (ago-999, ago-0, ago-81x) -> 404', async () => {
  for (const id of ['ago-999', 'ago-0', 'ago-81x']) {
    const r = await enviarAs({ pastor_id: id, whatsapp: '98900000001', imagem: 'data:image/jpeg;base64,' + b64(JPEG) }, '10.9.1.2');
    assert.strictEqual(r.code, 404, id);
  }
});

teste('alvo ago sem foto -> 400 (não aceita só texto)', async () => {
  const r = await enviarAs({ pastor_id: 'ago-82', whatsapp: '98900000001', cidade: 'Barra' }, '10.9.1.3');
  assert.strictEqual(r.code, 400);
  assert.match(r.body.err, /Escolha uma foto/);
});

teste('alvo ago com nome do item longo demais -> 400', async () => {
  const r = await enviarAs({ pastor_id: 'ago-83', alvo_nome: 'x'.repeat(200), whatsapp: '98900000001',
    imagem: 'data:image/jpeg;base64,' + b64(JPEG) }, '10.9.1.4');
  assert.strictEqual(r.code, 400);
});

teste('alvo ago pedido de remoção (sem foto) -> 200', async () => {
  const r = await enviarAs({ pastor_id: 'ago-84', alvo_nome: '84. Pr. José', tipo: 'remocao', whatsapp: '98900000001', autorizacao: true }, '10.9.1.5');
  assert.strictEqual(r.code, 200);
});

(async () => {
  let falhas = 0;
  for (const t of TESTES) {
    try { await t.fn(); console.log('ok   - ' + t.nome); }
    catch (e) { falhas++; console.log('FALHA - ' + t.nome + '\n       ' + (e && e.message)); }
  }
  console.log(`\n${TESTES.length - falhas}/${TESTES.length} testes passaram`);
  process.exit(falhas ? 1 : 0);
})();
