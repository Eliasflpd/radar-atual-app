// MISSÕES DO J.A.R.V.I.S. (06/12/2026) — a fila entre o tablet do Elias e a PONTE no PC dele.
// O tablet cria a missão (depois de o Elias confirmar por voz); a ponte (D:\JARVIS-PONTE, fora do repo)
// pega, entrega ao Claude Code do PC, e devolve o resultado; o Jarvis fala o resumo.
// Duas travas, cada uma só com o SHA-256 aqui (as chaves nunca entram no repositório):
//   x-jarvis-chave → o tablet (o mesmo hash de api/_lib/jarvis.js)
//   x-ponte-chave  → o PC
// POST /api/dados?fn=jarvis-missao  {acao:'criar'|'ver'|'lista'|'cancelar'}            (tablet)
//                                   {acao:'pegar'|'progresso'|'concluir'|'pulso'}       (ponte)
const { Client } = require('pg');
const crypto = require('crypto');

const HASH_TABLET = (process.env.JARVIS_CHAVE_HASH || '8b51af1d000d8925c562c786c8d52bcfed89fa20ef5e82912cb6312ebfedc53e').toLowerCase();
const HASH_PONTE  = (process.env.JARVIS_PONTE_HASH || '98b40265e6effb5067d46e612e5f38d2c037db48586c939dde7cd49211c9ed2b').toLowerCase();

function confere(valor, hash){
  const v = String(valor || '').trim();
  if(!v) return false;
  const h = crypto.createHash('sha256').update(v).digest('hex');
  try{ return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hash)); }catch(e){ return false; }
}

async function ensure(c){
  await c.query(`create table if not exists jarvis_missoes(
    id serial primary key,
    pedido text not null,
    status text not null default 'nova',
    etapa text default '',
    resultado text default '',
    resumo text default '',
    criado_em timestamptz default now(),
    atualizado_em timestamptz default now()
  )`);
  // 09/12 (VALIDADE): missão [MAOS] que ficou 'nova' por mais de 2 min expira. Sem isso, um app que volta a pegar a fila
  // executaria de uma vez comandos antigos (ex.: ligar, desligar e temperatura em sequência).
  await c.query(`update jarvis_missoes set status='erro', resumo='expirou sem ser executada', etapa='', atualizado_em=now()
                 where status='nova' and pedido like '[MAOS]%' and criado_em < now() - interval '2 minutes'`);
  // 07/12: o que cada agente da equipe fez (uma linha por passo) e um arquivo para o tablet ver (imagem ou PDF)
  await c.query(`alter table jarvis_missoes add column if not exists passos text default ''`);
  await c.query(`alter table jarvis_missoes add column if not exists anexo_nome text default ''`);
  await c.query(`alter table jarvis_missoes add column if not exists anexo_tipo text default ''`);
  await c.query(`alter table jarvis_missoes add column if not exists anexo_b64 text default ''`);
  // PRIVACIDADE (norma do Elias, 07/12/2026): livros, PDFs e pesquisas são SÓ do PC e do tablet. O servidor é só
  // passagem: o arquivo é apagado assim que o tablet recebe e, se ninguém buscar, em 24 h.
  await c.query(`update jarvis_missoes set anexo_b64='' where anexo_b64<>'' and atualizado_em < now() - interval '24 hours'`);
  await c.query(`create table if not exists jarvis_ponte(
    id int primary key default 1,
    visto_em timestamptz default now(),
    info text default ''
  )`);
  // WHATSAPP (08/12/2026): estado da ligação e o QR que a ponte mostra no tablet. O QR só existe enquanto o Elias pede
  // "conecta o WhatsApp"; vale 2 min e some quando conecta.
  await c.query(`create table if not exists jarvis_wpp(
    id int primary key default 1,
    estado text default 'desligado',
    png text default '',
    atualizado_em timestamptz default now()
  )`);
  // 10/12/2026 (aditivo): diagnóstico sem chave, código de pareamento e configuração privada (nomes dos remédios)
  await c.query(`create table if not exists jarvis_diag(
    id_instalacao text primary key,
    dados jsonb not null default '{}'::jsonb,
    visto_em timestamptz default now()
  )`);
  await c.query(`create table if not exists jarvis_codigos(
    codigo text primary key,
    chave text not null,
    expira_em timestamptz not null
  )`);
  await c.query(`create table if not exists jarvis_codigo_erros(
    id serial primary key,
    em timestamptz default now()
  )`);
  await c.query(`create table if not exists jarvis_config(
    aparelho_hash text not null,
    nome text not null,
    valor text not null default '',
    atualizado_em timestamptz default now(),
    primary key(aparelho_hash, nome)
  )`);
  // TELEMETRIA (09/12/2026, aditiva): cada app do tablet (acorda, maos) grava o seu pulso aqui. A ponte lê com tablet_estado.
  await c.query(`create table if not exists jarvis_tablet(
    app text primary key,
    dados jsonb not null default '{}'::jsonb,
    visto_em timestamptz default now()
  )`);
}

// DIAGNÓSTICO SEM CHAVE (10/12/2026, aditivo): o app sem pareamento ainda não tem a chave, então manda o diagnóstico
// sem autenticação. Só guarda a ÚLTIMA linha por id_instalacao (UUID do app), 1 por minuto por id, no máximo 50 linhas.
// Nenhuma chave entra aqui: campos com chave/senha/token/segredo são descartados.
// PAREAMENTO POR CÓDIGO (aditivo): o tablet gera um código de 6 dígitos (5 min) e o app digita; sem chave, troca o código
// pela chave UMA vez. Erros de código contam para um limite global (30 em 10 min).
async function semChave(req, res, b, acao){
  const cs = (process.env.RADAR_DB_DATABASE_URL || process.env.RADAR_DB);
  if(!cs){ res.status(200).json({ ok:false, erro:'db não configurado' }); return; }
  const c = new Client({ connectionString: cs, ssl:{ rejectUnauthorized:false } });
  try{
    await c.connect(); await ensure(c);

    if(acao === 'tablet_diag'){
      const id = String(b.id_instalacao || '');
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)){ res.status(400).json({ ok:false, erro:'id inválido' }); return; }
      let d = b.dados; if(typeof d === 'string'){ try{ d = JSON.parse(d); }catch(e){ d = null; } }
      if(!d || typeof d !== 'object' || Array.isArray(d)){ res.status(400).json({ ok:false, erro:'dados inválidos' }); return; }
      const limpo = {};
      for(const k of Object.keys(d)){ if(!DIAG_CHAVES_PROIBIDAS.test(k)) limpo[k] = d[k]; }
      const txt = JSON.stringify(limpo);
      if(txt.length > 4096){ res.status(413).json({ ok:false, erro:'diagnóstico grande demais' }); return; }
      const antes = await c.query(`select visto_em from jarvis_diag where id_instalacao=$1`, [id]);
      if(antes.rows[0] && Date.now() - new Date(antes.rows[0].visto_em).getTime() < 60000){ res.json({ ok:true, limitado:true }); return; }
      await c.query(`insert into jarvis_diag(id_instalacao,dados,visto_em) values($1,$2::jsonb,now())
                     on conflict (id_instalacao) do update set dados=excluded.dados, visto_em=now()`, [id, txt]);
      await c.query(`delete from jarvis_diag where id_instalacao not in (select id_instalacao from jarvis_diag order by visto_em desc limit 50)`);
      res.json({ ok:true }); return;
    }

    if(acao === 'parear_codigo_usar'){
      const cod = String(b.codigo || '').replace(/\D/g, '');
      if(!/^\d{6}$/.test(cod)){ res.json({ ok:false, erro:'O código tem 6 números.' }); return; }
      await c.query(`delete from jarvis_codigo_erros where em < now() - interval '1 day'`);
      const falhas = await c.query(`select count(*)::int as n from jarvis_codigo_erros where em > now() - interval '10 minutes'`);
      if(falhas.rows[0].n >= 30){ res.json({ ok:false, erro:'Muitas tentativas. Espere 10 minutos e gere um código novo no Chrome.' }); return; }
      await c.query(`delete from jarvis_codigos where expira_em < now()`);
      // apaga o código ao usar (uma vez só)
      const r = await c.query(`delete from jarvis_codigos where codigo=$1 and expira_em > now() returning chave`, [cod]);
      if(!r.rows[0]){
        await c.query(`insert into jarvis_codigo_erros(em) values(now())`);
        res.json({ ok:false, erro:'Código errado ou vencido. Gere um código novo na página do Jarvis no Chrome.' }); return;
      }
      res.json({ ok:true, chave: r.rows[0].chave }); return;
    }
    res.status(400).json({ ok:false, erro:'ação desconhecida' });
  }catch(e){
    res.status(200).json({ ok:false, erro:String(e.message || e).slice(0, 200) });
  }finally{
    try{ await c.end(); }catch(e){}
  }
}

// Nomes dos remédios: ficam SÓ no banco (jarvis_config, ligados à chave do aparelho). Sem nome, o app usa o genérico.
async function lerConfig(c){
  const r = await c.query(`select nome, valor from jarvis_config where aparelho_hash=$1`, [HASH_TABLET]);
  const o = {}; r.rows.forEach((x) => { o[x.nome] = x.valor; });
  return o;
}
const DIAG_CHAVES_PROIBIDAS = /chave|senha|token|key|segredo/i;

module.exports = async (req, res) => {
  // (ver comentário no topo: ações tablet_pulso e tablet_estado são aditivas)
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-jarvis-chave,x-ponte-chave');
  res.setHeader('Cache-Control', 'no-store');
  if(req.method === 'OPTIONS'){ res.status(200).end(); return; }
  if(req.method !== 'POST'){ res.status(405).json({ ok:false }); return; }

  // Ações sem chave (diagnóstico e troca do código de pareamento): tratadas antes da trava.
  let pre = req.body; if(typeof pre === 'string'){ try{ pre = JSON.parse(pre); }catch(e){ pre = {}; } }
  const acaoPre = String((pre && pre.acao) || '');
  if(acaoPre === 'tablet_diag' || acaoPre === 'parear_codigo_usar'){ await semChave(req, res, pre || {}, acaoPre); return; }

  const tablet = confere(req.headers['x-jarvis-chave'], HASH_TABLET);
  const ponte  = confere(req.headers['x-ponte-chave'], HASH_PONTE);
  if(!tablet && !ponte){ res.status(401).json({ ok:false, erro:'não autorizado' }); return; }

  let b = req.body; if(typeof b === 'string'){ try{ b = JSON.parse(b); }catch(e){ b = {}; } }
  b = b || {};
  const acao = String(b.acao || '');
  const cs = (process.env.RADAR_DB_DATABASE_URL || process.env.RADAR_DB);
  if(!cs){ res.status(200).json({ ok:false, erro:'db não configurado' }); return; }
  const c = new Client({ connectionString: cs, ssl:{ rejectUnauthorized:false } });
  try{
    await c.connect(); await ensure(c);
    const id = parseInt(b.id, 10) || 0;

    if((tablet || ponte) && acao === 'criar'){
      const pedido = String(b.pedido || '').trim().slice(0, 4000);
      if(!pedido){ res.json({ ok:false, erro:'missão vazia' }); return; }
      const r = await c.query(`insert into jarvis_missoes(pedido) values($1) returning id,status,criado_em`, [pedido]);
      res.json({ ok:true, missao:r.rows[0] }); return;
    }
    if((tablet || ponte) && acao === 'ver'){
      const r = await c.query(`select id,pedido,status,etapa,resumo,resultado,passos,anexo_nome,anexo_tipo,${b.anexo ? 'anexo_b64,' : ''}criado_em,atualizado_em from jarvis_missoes where id=$1`, [id]);
      const p = await c.query(`select visto_em from jarvis_ponte where id=1`);
      // entregue ao tablet = apagado do servidor (o tablet guarda a cópia dele)
      if(b.anexo && tablet && r.rows[0] && r.rows[0].anexo_b64) await c.query(`update jarvis_missoes set anexo_b64='' where id=$1`, [id]);
      res.json({ ok:true, missao:r.rows[0] || null, ponte_visto_em: p.rows[0] ? p.rows[0].visto_em : null }); return;
    }
    if((tablet || ponte) && acao === 'lista'){
      const r = await c.query(`select id,pedido,status,etapa,resumo,right(passos,600) as passos,anexo_nome,criado_em,atualizado_em from jarvis_missoes order by id desc limit 20`);
      const p = await c.query(`select visto_em from jarvis_ponte where id=1`);
      res.json({ ok:true, missoes:r.rows, ponte_visto_em: p.rows[0] ? p.rows[0].visto_em : null }); return;
    }
    if(tablet && acao === 'cancelar'){
      await c.query(`update jarvis_missoes set status='cancelada', atualizado_em=now() where id=$1 and status in ('nova')`, [id]);
      res.json({ ok:true }); return;
    }
    // JARVIS MÃOS (08/12/2026): o app do tablet pega SÓ as missões [MAOS]; a ponte do PC não pega essas.
    if(tablet && acao === 'maos_pegar'){
      const r = await c.query(`update jarvis_missoes set status='rodando', etapa='no tablet', atualizado_em=now()
                               where id=$1 and status='nova' and pedido like '[MAOS]%' and criado_em > now() - interval '2 minutes'
                               returning id,pedido,criado_em`, [id]);
      res.json({ ok:true, missao:r.rows[0] || null }); return;
    }
    if(tablet && acao === 'maos_concluir'){
      const st = b.status === 'erro' ? 'erro' : 'feita';
      await c.query(`update jarvis_missoes set status=$2, resumo=$3, resultado=$4, etapa='', atualizado_em=now()
                     where id=$1 and status='rodando' and pedido like '[MAOS]%'`,
        [id, st, String(b.resumo || '').slice(0, 2000), String(b.resultado || '').slice(0, 4000)]);
      res.json({ ok:true }); return;
    }
    // WHATSAPP: o tablet pergunta o estado e, se estiver pedindo a conexão, pega o QR (some em 2 min)
    if((tablet || ponte) && acao === 'wpp_ver'){
      const r = await c.query(`select estado,png,atualizado_em from jarvis_wpp where id=1`);
      let w = r.rows[0] || { estado:'desligado', png:'', atualizado_em:null };
      if(w.estado === 'qr' && Date.now() - new Date(w.atualizado_em).getTime() > 120000) w = { estado:'expirado', png:'' };
      res.json({ ok:true, estado:w.estado, png: w.estado === 'qr' ? w.png : '' }); return;
    }

    // TELEMETRIA: o tablet manda o pulso de cada app (chave do tablet); a ponte lê tudo (chave da ponte).
    if(tablet && acao === 'tablet_pulso'){
      const app = String(b.app || '').toLowerCase().replace(/[^a-z_]/g, '').slice(0, 20);
      if(!app){ res.json({ ok:false, erro:'app' }); return; }
      let d = b.dados; if(typeof d === 'string'){ try{ d = JSON.parse(d); }catch(e){ d = {}; } }
      let txt = JSON.stringify(d && typeof d === 'object' ? d : {});
      if(txt.length > 12000) txt = JSON.stringify({ truncado:true, tamanho:txt.length });
      await c.query(`insert into jarvis_tablet(app,dados,visto_em) values($1,$2::jsonb,now())
                     on conflict (app) do update set dados=excluded.dados, visto_em=now()`, [app, txt]);
      res.json({ ok:true }); return;
    }
    // PAREAMENTO POR CÓDIGO: o tablet (com a chave) gera o código de 6 dígitos, válido por 5 min, ligado a esta chave
    if(tablet && acao === 'parear_codigo_criar'){
      const chaveAtual = String(req.headers['x-jarvis-chave'] || '').trim();
      await c.query(`delete from jarvis_codigos where expira_em < now() or chave=$1`, [chaveAtual]);
      let codigo = '';
      for(let i = 0; i < 20 && !codigo; i++){
        const cand = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
        const q = await c.query(`select 1 from jarvis_codigos where codigo=$1`, [cand]);
        if(!q.rows.length) codigo = cand;
      }
      if(!codigo){ res.json({ ok:false, erro:'tente de novo' }); return; }
      await c.query(`insert into jarvis_codigos(codigo,chave,expira_em) values($1,$2,now() + interval '5 minutes')`, [codigo, chaveAtual]);
      res.json({ ok:true, codigo, validade_min:5 }); return;
    }
    // CONFIGURAÇÃO PRIVADA: o app (com a chave) lê os nomes dos remédios; a ponte grava (script local, fora do repositório)
    if(tablet && acao === 'config_ver'){
      res.json({ ok:true, config: await lerConfig(c) }); return;
    }
    if(ponte && acao === 'config_gravar'){
      const nome = String(b.nome || '');
      if(!['remedio_manha','remedio_noite'].includes(nome)){ res.json({ ok:false, erro:'nome desconhecido' }); return; }
      const valor = String(b.valor || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
      if(!valor){ await c.query(`delete from jarvis_config where aparelho_hash=$1 and nome=$2`, [HASH_TABLET, nome]); }
      else{
        await c.query(`insert into jarvis_config(aparelho_hash,nome,valor,atualizado_em) values($1,$2,$3,now())
                       on conflict (aparelho_hash,nome) do update set valor=excluded.valor, atualizado_em=now()`, [HASH_TABLET, nome, valor]);
      }
      res.json({ ok:true }); return;
    }

    // limpeza (ponte): apaga a linha de diagnostico de um aparelho (usado para apagar linhas de teste)
    if(ponte && acao === 'tablet_diag_apagar'){
      await c.query(`delete from jarvis_diag where id_instalacao=$1`, [String(b.id_instalacao || '')]);
      res.json({ ok:true }); return;
    }
    if(ponte && (acao === 'tablet_estado' || acao === 'tablet_diag_ver')){
      const r = await c.query(`select app,dados,visto_em from jarvis_tablet order by app`);
      const d = await c.query(`select id_instalacao,dados,visto_em from jarvis_diag order by visto_em desc limit 50`);
      res.json({ ok:true, apps:r.rows, diag:d.rows }); return;
    }

    if(ponte){
      await c.query(`insert into jarvis_ponte(id,visto_em,info) values(1,now(),$1)
                     on conflict (id) do update set visto_em=now(), info=excluded.info`, [String(b.info || '').slice(0, 300)]);
      if(acao === 'pulso'){ res.json({ ok:true }); return; }
      if(acao === 'wpp_publicar'){
        const est = ['qr','iniciando','conectado'].includes(String(b.estado)) ? String(b.estado) : 'iniciando';
        const png = est === 'qr' ? String(b.png || '').slice(0, 300000) : '';
        if(est === 'qr' && !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(png)){ res.json({ ok:false, erro:'qr inválido' }); return; }
        await c.query(`insert into jarvis_wpp(id,estado,png,atualizado_em) values(1,$1,$2,now())
                       on conflict (id) do update set estado=excluded.estado, png=excluded.png, atualizado_em=now()`, [est, png]);
        res.json({ ok:true }); return;
      }
      if(acao === 'pegar'){
        // missão esquecida em 'rodando' por mais de 40 min (PC desligou no meio) volta a ser marcada como erro
        await c.query(`update jarvis_missoes set status='erro', resumo='A ponte parou no meio desta missão (o PC desligou ou reiniciou).', atualizado_em=now()
                       where status='rodando' and atualizado_em < now() - interval '40 minutes'`);
        const r = await c.query(`update jarvis_missoes set status='rodando', etapa='começando', atualizado_em=now()
                                 where id = (select id from jarvis_missoes where status='nova' and pedido not like '[MAOS]%' order by id limit 1 for update skip locked)
                                 returning id,pedido,criado_em`);
        res.json({ ok:true, missao:r.rows[0] || null }); return;
      }
      if(acao === 'progresso'){
        const et = String(b.etapa || '').slice(0, 300);
        await c.query(`update jarvis_missoes set etapa=$2, passos=right(coalesce(passos,'') || to_char(now() at time zone 'America/Sao_Paulo','HH24:MI') || ' ' || $2 || E'\n', 6000), atualizado_em=now() where id=$1 and status='rodando'`, [id, et]);
        res.json({ ok:true }); return;
      }
      if(acao === 'concluir'){
        const st = b.status === 'erro' ? 'erro' : 'feita';
        const b64 = String(b.anexo_b64 || '');
        await c.query(`update jarvis_missoes set status=$2, resumo=$3, resultado=$4, etapa='', anexo_nome=$5, anexo_tipo=$6, anexo_b64=$7, atualizado_em=now() where id=$1`,
          [id, st, String(b.resumo || '').slice(0, 2000), String(b.resultado || '').slice(0, 20000),
           b64.length <= 6000000 ? String(b.anexo_nome || '').slice(0, 200) : '', b64.length <= 6000000 ? String(b.anexo_tipo || '').slice(0, 60) : '', b64.length <= 6000000 ? b64 : '']);
        res.json({ ok:true }); return;
      }
    }
    res.status(400).json({ ok:false, erro:'ação desconhecida' });
  }catch(e){
    res.status(200).json({ ok:false, erro:String(e.message || e).slice(0, 200) });
  }finally{
    try{ await c.end(); }catch(e){}
  }
};
