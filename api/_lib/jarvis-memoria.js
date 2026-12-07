// MEMÓRIA LONGA DO J.A.R.V.I.S. / KARA (07/12/2026) — melhoria nº 4 do plano do Elias.
// Antes a memória era um texto de 1.200 letras guardado só no tablet: trocou de aparelho ou limpou o navegador,
// sumia tudo. Agora cada coisa que vale lembrar vira um FATO no banco do RADAR (preferência, pessoa, projeto,
// estudo, promessa), e a conversa ao vivo já abre sabendo. O Elias vê tudo em "O que você sabe sobre mim" e
// manda esquecer o que quiser (esquecer = apaga de verdade, é direito dele).
// Nunca guarda senha, cartão nem documento: a peneira abaixo recusa.
// Travas: x-jarvis-chave (o tablet) e x-ponte-chave (o PC, que também guarda o que aprende nas missões). No repositório, só os hashes.
// POST /api/dados?fn=jarvis-memoria {acao:'lista'|'guardar'|'esquecer'|'buscar'}
const { Client } = require('pg');
const crypto = require('crypto');

const HASH_TABLET = (process.env.JARVIS_CHAVE_HASH || '8b51af1d000d8925c562c786c8d52bcfed89fa20ef5e82912cb6312ebfedc53e').toLowerCase();
const HASH_PONTE  = (process.env.JARVIS_PONTE_HASH || '98b40265e6effb5067d46e612e5f38d2c037db48586c939dde7cd49211c9ed2b').toLowerCase();
const TIPOS = ['fato', 'pessoa', 'projeto', 'preferencia', 'estudo', 'promessa'];

function confere(valor, hash){
  const v = String(valor || '').trim();
  if(!v) return false;
  const h = crypto.createHash('sha256').update(v).digest('hex');
  try{ return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hash)); }catch(e){ return false; }
}
// peneira: dado sensível não entra (senha, cartão, CPF, conta, chave)
function sensivel(t){
  return /\b(senha|password|cart[aã]o de cr[eé]dito|cvv|cpf|rg\b|ag[eê]ncia|conta corrente|pix\s*:|chave\s+(api|pix))\b/i.test(t)
    || /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(t) || /\b(?:\d[ -]?){13,19}\b/.test(t);
}
async function ensure(c){
  await c.query(`create table if not exists jarvis_memoria(
    id serial primary key,
    tipo text not null default 'fato',
    texto text not null,
    criado_em timestamptz default now(),
    usado_em timestamptz default now()
  )`);
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-jarvis-chave,x-ponte-chave');
  res.setHeader('Cache-Control', 'no-store');
  if(req.method === 'OPTIONS'){ res.status(200).end(); return; }
  if(req.method !== 'POST'){ res.status(405).json({ ok:false }); return; }
  const tablet = confere(req.headers['x-jarvis-chave'], HASH_TABLET);
  const ponte  = confere(req.headers['x-ponte-chave'], HASH_PONTE);
  if(!tablet && !ponte){ res.status(401).json({ ok:false, erro:'não autorizado' }); return; }
  let b = req.body; if(typeof b === 'string'){ try{ b = JSON.parse(b); }catch(e){ b = {}; } }
  b = b || {};
  const acao = String(b.acao || 'lista');
  const cs = (process.env.RADAR_DB_DATABASE_URL || process.env.RADAR_DB);
  if(!cs){ res.status(200).json({ ok:false, erro:'db não configurado' }); return; }
  const c = new Client({ connectionString: cs, ssl:{ rejectUnauthorized:false } });
  try{
    await c.connect(); await ensure(c);
    if(acao === 'lista'){
      const r = await c.query(`select id,tipo,texto,to_char(criado_em at time zone 'America/Sao_Paulo','DD/MM/YYYY') as quando
        from jarvis_memoria order by usado_em desc, id desc limit 300`);
      res.json({ ok:true, fatos:r.rows }); return;
    }
    if(acao === 'buscar'){
      const q = String(b.q || '').trim().slice(0, 80);
      if(!q){ res.json({ ok:true, fatos:[] }); return; }
      const r = await c.query(`select id,tipo,texto from jarvis_memoria where texto ilike $1 order by usado_em desc limit 20`, ['%' + q + '%']);
      if(r.rows.length && tablet) await c.query(`update jarvis_memoria set usado_em=now() where id = any($1)`, [r.rows.map(x => x.id)]);
      res.json({ ok:true, fatos:r.rows }); return;
    }
    if(acao === 'guardar'){
      const texto = String(b.texto || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      const tipo = TIPOS.includes(b.tipo) ? b.tipo : 'fato';
      if(texto.length < 3){ res.json({ ok:false, erro:'vazio' }); return; }
      if(sensivel(texto)){ res.json({ ok:false, erro:'dado sensível não é guardado' }); return; }
      // o mesmo fato de novo só "acorda" o antigo, não duplica
      const ja = await c.query(`select id from jarvis_memoria where lower(texto)=lower($1) limit 1`, [texto]);
      if(ja.rows.length){ await c.query(`update jarvis_memoria set usado_em=now() where id=$1`, [ja.rows[0].id]); res.json({ ok:true, id:ja.rows[0].id, repetido:true }); return; }
      const r = await c.query(`insert into jarvis_memoria(tipo,texto) values($1,$2) returning id`, [tipo, texto]);
      res.json({ ok:true, id:r.rows[0].id }); return;
    }
    if(acao === 'esquecer'){
      const id = parseInt(b.id, 10) || 0;
      if(id){ const r = await c.query(`delete from jarvis_memoria where id=$1`, [id]); res.json({ ok:true, apagados:r.rowCount }); return; }
      const q = String(b.q || '').trim().slice(0, 80);
      if(q.length < 3){ res.json({ ok:false, erro:'diga o que esquecer' }); return; }
      const r = await c.query(`delete from jarvis_memoria where texto ilike $1`, ['%' + q + '%']);
      res.json({ ok:true, apagados:r.rowCount }); return;
    }
    res.status(400).json({ ok:false, erro:'ação desconhecida' });
  }catch(e){
    res.status(200).json({ ok:false, erro:'falha no banco' });
  }finally{ try{ await c.end(); }catch(e){} }
};
