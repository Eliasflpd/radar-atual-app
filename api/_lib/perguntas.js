// PERGUNTA SEM VERGONHA (11/12/2026): o membro manda a dúvida que tem vergonha de fazer em voz alta,
// sem nome, sem telefone e sem IP guardado. O pastor responde por escrito (e, se quiser, com um link
// de vídeo) e a resposta fica pública para todos lerem. A pergunta só aparece para o público depois
// de respondida. Entra no /api/dados porque precisa de pg e nenhuma função nova cabe no plano Hobby.
//
// Público:  POST {acao:'enviar', texto}            -> grava anônimo
//           GET  &acao=publicas (chamado como /api/dados?fn=perguntas)                    -> lista só as respondidas
// Pastor:   POST {acao:'listar'|'responder'|'apagar', token, ...}
//           token = RADAR_ADMIN_TOKEN, conferido de forma fechada (sem token configurado, ninguém entra).
const { Client } = require('pg');

const MAX_TEXTO = 1000;
const MAX_RESP = 6000;

async function ensure(c) {
  await c.query(`create table if not exists radar_perguntas(
    id serial primary key,
    texto text not null,
    resposta text,
    video text,
    publica boolean default false,
    criado_em timestamptz default now(),
    respondido_em timestamptz
  )`);
}

function limpaVideo(v) {
  v = String(v || '').trim();
  if (!v) return null;
  if (!/^https:\/\/(www\.)?(youtube\.com|youtu\.be|m\.youtube\.com)\//i.test(v)) return null;
  return v.slice(0, 300);
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(200).end(); return; }

  const cs = (process.env.RADAR_DB_DATABASE_URL || process.env.RADAR_DB);
  if (!cs) { res.status(500).json({ error: 'db não configurado' }); return; }
  const ADM = process.env.RADAR_ADMIN_TOKEN;
  const c = new Client({ connectionString: cs, ssl: { rejectUnauthorized: false } });
  try {
    await c.connect();
    await ensure(c);

    if (req.method === 'GET') {
      const r = await c.query(`select id, texto, resposta, video, respondido_em
        from radar_perguntas where publica = true and resposta is not null
        order by respondido_em desc limit 200`);
      res.status(200).json({ ok: true, itens: r.rows });
      return;
    }

    if (req.method !== 'POST') { res.status(405).json({ error: 'método' }); return; }
    let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    b = b || {};
    const acao = String(b.acao || '');

    if (acao === 'enviar') {
      // armadilha para robô: campo escondido que gente de verdade não preenche
      if (b.site) { res.status(200).json({ ok: true }); return; }
      const texto = String(b.texto || '').replace(/\s+/g, ' ').trim();
      if (texto.length < 8) { res.status(400).json({ error: 'pergunta muito curta' }); return; }
      if (texto.length > MAX_TEXTO) { res.status(400).json({ error: 'pergunta muito longa' }); return; }
      // freio simples: no máximo 300 perguntas sem resposta na fila
      const fila = await c.query(`select count(*)::int n from radar_perguntas where resposta is null`);
      if (fila.rows[0].n >= 300) { res.status(429).json({ error: 'fila cheia, tente mais tarde' }); return; }
      await c.query(`insert into radar_perguntas(texto) values($1)`, [texto]);
      res.status(200).json({ ok: true });
      return;
    }

    const ehAdmin = !!ADM && String(b.token || '') === ADM;
    if (!ehAdmin) { res.status(401).json({ error: 'não autorizado' }); return; }

    if (acao === 'listar') {
      const r = await c.query(`select id, texto, resposta, video, publica, criado_em, respondido_em
        from radar_perguntas order by (resposta is null) desc, criado_em desc limit 300`);
      res.status(200).json({ ok: true, itens: r.rows });
      return;
    }
    if (acao === 'responder') {
      const id = parseInt(b.id, 10);
      const resposta = String(b.resposta || '').trim().slice(0, MAX_RESP);
      if (!id || !resposta) { res.status(400).json({ error: 'falta id ou resposta' }); return; }
      const publica = b.publica === false ? false : true;
      await c.query(`update radar_perguntas set resposta=$1, video=$2, publica=$3, respondido_em=now() where id=$4`,
        [resposta, limpaVideo(b.video), publica, id]);
      res.status(200).json({ ok: true });
      return;
    }
    if (acao === 'apagar') {
      const id = parseInt(b.id, 10);
      if (!id) { res.status(400).json({ error: 'falta id' }); return; }
      await c.query(`delete from radar_perguntas where id=$1`, [id]);
      res.status(200).json({ ok: true });
      return;
    }
    res.status(400).json({ error: 'ação desconhecida' });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message || e).slice(0, 160) });
  } finally { try { await c.end(); } catch (_) {} }
};
