// CRM de Vídeos do RADAR — Elias cola link do YouTube/Facebook, aparece no slide pra todos.
const { Client } = require('pg');

async function ensure(c){
  await c.query(`create table if not exists radar_videos(
    id serial primary key,
    url text,
    tipo text,
    titulo text,
    ativo boolean default true,
    criado_em timestamptz default now()
  )`);
}
// SEGURANÇA (XSS armazenado): link de vídeo e capa vão para href/src no app. Só aceita
// http(s) (bloqueia javascript:, data:, etc.). Capa também aceita caminho relativo
// que começa com "/" (não "//" nem "/\\", que viram URL de outro site).
function linkHttpSeguro(u){
  try{ var x=new URL(u); return x.protocol==='http:'||x.protocol==='https:'; }catch(_){ return false; }
}
function capaSegura(u){
  if(/^\/(?![\/\\])/.test(u)) return true;
  return linkHttpSeguro(u);
}
function detectar(url){
  var u=(url||'').toLowerCase();
  if(u.includes('youtube.com')||u.includes('youtu.be')) return 'youtube';
  if(u.includes('facebook.com')||u.includes('fb.watch')||u.includes('fb.me')) return 'facebook';
  return 'link';
}

// ===== PUSH (notificação com app fechado) =====
const EBD_TITULOS=['O CHAMADO PARA OS GENTIOS','A PORTA DA FÉ SE ABRE ENTRE OS GENTIOS','A GRAÇA QUE ALCANÇA TODAS AS NAÇÕES','O ESPÍRITO QUE NOS GUIA PARA ALÉM DAS FRONTEIRAS','CRISTO ENTRE OS FILÓSOFOS — O DEUS DESCONHECIDO SE REVELA','A SUFICIÊNCIA DA GRAÇA NA CIDADE DE CORINTO','QUANDO O ESPÍRITO SOPRA EM ÉFESO','DESPEDIDA EM ÉFESO ENTRE LÁGRIMAS E ALERTAS','CORAGEM PARA TESTEMUNHAR — PAULO DIANTE DA MULTIDÃO','UMA ESPERANÇA INABALÁVEL PERANTE OS PODEROSOS','ENTRE TEMPESTADES E PROMESSAS','O EVANGELHO CHEGA AO CORAÇÃO DO IMPÉRIO','A MISSÃO CONTINUA EM NÓS'];
function ebdInfo(){
  const sp=new Date(new Date().toLocaleString('en-US',{timeZone:'America/Sao_Paulo'}));
  sp.setHours(0,0,0,0);
  const start=new Date(2026,6,5); start.setHours(0,0,0,0);
  const dow=sp.getDay();
  const prox=new Date(sp); if(dow!==0) prox.setDate(sp.getDate()+(7-dow));
  const wk=Math.round((prox-start)/(7*86400000));
  const n=Math.max(1,wk+1);
  return {dow, n, titulo:(EBD_TITULOS[n-1]||'')};
}
async function ensurePush(c){
  await c.query(`create table if not exists push_subs(id bigserial primary key, endpoint text unique not null, p256dh text not null, auth text not null, criado_em timestamptz default now(), ultimo_ok timestamptz)`);
}
async function enviarPush(c, payload){
  const webpush=require('web-push');
  webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:radar@radar-atual.vercel.app', process.env.VAPID_PUBLIC, process.env.VAPID_PRIVATE);
  const subs=await c.query('select id,endpoint,p256dh,auth from push_subs');
  const data=JSON.stringify(payload);
  let ok=0, rm=0;
  for(const s of subs.rows){
    try{
      await webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}}, data);
      ok++;
    }catch(err){
      const sc=err&&err.statusCode;
      if(sc===404||sc===410){ await c.query('delete from push_subs where id=$1',[s.id]); rm++; }
    }
  }
  if(ok) await c.query('update push_subs set ultimo_ok=now()');
  return {enviados:ok, removidos:rm, total:subs.rows.length};
}

// ===== MÍDIAS DA COMUNIDADE (qualquer um publica) + CRM =====
async function ensureMidias(c){
  await c.query(`create table if not exists midias(
    id bigserial primary key, autor_nome text, autor_cargo text, autor_fone text,
    autor_cidade text, autor_bairro text, autor_igreja text, texto text,
    media_url text, media_tipo text, aprovado boolean default true, criado_em timestamptz default now())`);
  try{ await c.query('alter table midias add column if not exists data_evento date'); }catch(_){}
  try{ await c.query('alter table midias add column if not exists poster_url text'); }catch(_){}
  await c.query(`create table if not exists cadastros_crm(
    id bigserial primary key, fone text unique, nome text, cargo text, cidade text, bairro text, igreja text,
    criado_em timestamptz default now(), atualizado_em timestamptz default now())`);
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  if(req.method==='OPTIONS'){ res.status(200).end(); return; }

  const cs=(process.env.RADAR_DB_DATABASE_URL||process.env.RADAR_DB);
  if(!cs){ res.status(500).json({error:'db não configurado'}); return; }
  const c=new Client({connectionString:cs, ssl:{rejectUnauthorized:false}});
  try{
    await c.connect(); await ensure(c);
    const ADM=process.env.RADAR_ADMIN_TOKEN;

    if(req.method==='POST'){
      let b=req.body; if(typeof b==='string'){ try{ b=JSON.parse(b); }catch(e){ b={}; } }
      b=b||{};

      // === CURSO DE TEOLOGIA (área trancada a senha) ===
      // POST {acao:'curso', senha, curso?} -> se a senha bater, devolve módulos+aulas com os links.
      if(b.acao==='curso'){
        const SENHA=process.env.CURSO_SENHA||'__sem_senha_configurada__';
        const PIN=process.env.CURSO_PIN||'0607';
        const tent=(b.senha||'').toString().trim();
        if(tent!==SENHA && tent!==PIN){ res.status(403).json({ok:false,erro:'senha'}); return; }
        await c.query(`create table if not exists curso_aulas(
          id bigserial primary key, curso text not null default 'escatologia-ivan-santos',
          modulo_ordem int not null, modulo_nome text not null, aula_ordem int not null,
          titulo text not null, tipo text not null default 'video', blob_url text,
          tamanho_bytes bigint, criado_em timestamptz default now())`);
        // devolve TODOS os cursos (cada um com seus módulos/aulas) — o app lista vários cursos
        const rc=await c.query('select curso,modulo_ordem,modulo_nome,aula_ordem,titulo,tipo,blob_url,criado_em from curso_aulas where blob_url is not null order by curso,modulo_ordem,aula_ordem');
        const byCurso={};
        for(const row of rc.rows){
          const cs=row.curso||'escatologia-ivan-santos';
          if(!byCurso[cs]){ byCurso[cs]={curso:cs, modulos:[], idx:{}, total:0}; }
          const g=byCurso[cs];
          if(g.idx[row.modulo_ordem]===undefined){ g.idx[row.modulo_ordem]=g.modulos.length; g.modulos.push({ordem:row.modulo_ordem,nome:row.modulo_nome,aulas:[]}); }
          g.modulos[g.idx[row.modulo_ordem]].aulas.push({ordem:row.aula_ordem,titulo:row.titulo,tipo:row.tipo,url:row.blob_url,criado:row.criado_em});
          g.total++;
        }
        // ordem: escatologia primeiro, depois os demais (alfabético do slug)
        const cursos=Object.values(byCurso).map(g=>({curso:g.curso,total:g.total,modulos:g.modulos}));
        const first=cursos[0]||{curso:'',total:0,modulos:[]};
        res.status(200).json({ok:true, cursos, curso:first.curso, total:first.total, modulos:first.modulos});
        return;
      }

      // === ADMIN: cadastrar as aulas de um curso de uma vez (seed) ===
      // POST {acao:'curso-seed', token, curso, aulas:[{modulo_ordem,modulo_nome,aula_ordem,titulo,tipo?,blob_url}], substituir?}
      if(b.acao==='curso-seed'){
        if((b.token||'')!==ADM){ res.status(401).json({ok:false,erro:'token'}); return; }
        const curso=(b.curso||'').toString().trim();
        const aulas=Array.isArray(b.aulas)?b.aulas:[];
        if(!curso){ res.status(400).json({ok:false,erro:'faltam curso'}); return; }
        await c.query(`create table if not exists curso_aulas(
          id bigserial primary key, curso text not null default 'escatologia-ivan-santos',
          modulo_ordem int not null, modulo_nome text not null, aula_ordem int not null,
          titulo text not null, tipo text not null default 'video', blob_url text,
          tamanho_bytes bigint, criado_em timestamptz default now())`);
        if(b.substituir){ await c.query('delete from curso_aulas where curso=$1',[curso]); }
        if(!aulas.length){ res.status(200).json({ok:true, curso, inseridas:0, apagado:!!b.substituir}); return; }
        let n=0;
        for(const a of aulas){
          if(!a || !a.blob_url) continue;
          await c.query('insert into curso_aulas(curso,modulo_ordem,modulo_nome,aula_ordem,titulo,tipo,blob_url) values($1,$2,$3,$4,$5,$6,$7)',
            [curso, a.modulo_ordem|0, (a.modulo_nome||'').toString(), a.aula_ordem|0, (a.titulo||'').toString(), (a.tipo||'video').toString(), a.blob_url.toString()]);
          n++;
        }
        res.status(200).json({ok:true, curso, inseridas:n});
        return;
      }

      // === PROGRESSO POR PESSOA (perfil) — grava onde cada um parou (público) ===
      // POST {acao:'curso-prog', itens:[{curso,perfil,nome,aula,pos?,vista?}]}
      if(b.acao==='curso-prog'){
        const itens=Array.isArray(b.itens)?b.itens:[];
        await c.query(`create table if not exists curso_progresso(
          curso text not null, perfil text not null, nome text, aula text not null,
          pos int default 0, vista boolean default false, atualizado_em timestamptz default now(),
          primary key(curso,perfil,aula))`);
        let n=0;
        for(const it of itens){
          if(!it || !it.curso || !it.perfil || !it.aula) continue;
          const pos=(it.pos!=null)?(parseInt(it.pos,10)||0):null;
          const vista=(it.vista!=null)?(!!it.vista):null;
          await c.query(`insert into curso_progresso(curso,perfil,nome,aula,pos,vista,atualizado_em)
            values($1,$2,$3,$4,coalesce($5,0),coalesce($6,false),now())
            on conflict(curso,perfil,aula) do update set
              nome=coalesce(excluded.nome,curso_progresso.nome),
              pos=coalesce($5,curso_progresso.pos),
              vista=coalesce($6,curso_progresso.vista),
              atualizado_em=now()`,
            [it.curso.toString().slice(0,80), it.perfil.toString().slice(0,40), (it.nome||'').toString().slice(0,60), it.aula.toString().slice(0,40), pos, vista]);
          n++;
        }
        res.status(200).json({ok:true, gravados:n});
        return;
      }

      // === ADMIN: renomear um módulo — POST {acao:'curso-mod-nome', token, curso, modulo_ordem, nome} ===
      if(b.acao==='curso-mod-nome'){
        if((b.token||'')!==ADM){ res.status(401).json({ok:false,erro:'token'}); return; }
        const curso=(b.curso||'').toString().trim(); const ord=b.modulo_ordem|0; const nome=(b.nome||'').toString().trim();
        if(!curso||!ord||!nome){ res.status(400).json({ok:false,erro:'faltam campos'}); return; }
        const rd=await c.query('update curso_aulas set modulo_nome=$1 where curso=$2 and modulo_ordem=$3',[nome,curso,ord]);
        res.status(200).json({ok:true, atualizadas:rd.rowCount, nome});
        return;
      }

      // === ADMIN: apagar progresso (limpeza) — POST {acao:'curso-prog-del', token, curso, perfil?} ===
      if(b.acao==='curso-prog-del'){
        if((b.token||'')!==ADM){ res.status(401).json({ok:false,erro:'token'}); return; }
        const curso=(b.curso||'').toString().trim(); if(!curso){ res.status(400).json({ok:false,erro:'curso'}); return; }
        let rd;
        if(b.perfil){ rd=await c.query('delete from curso_progresso where curso=$1 and perfil=$2',[curso,(b.perfil||'').toString()]); }
        else if(b.perfilLike){ rd=await c.query('delete from curso_progresso where curso=$1 and perfil like $2',[curso,(b.perfilLike||'').toString()]); }
        else { rd=await c.query('delete from curso_progresso where curso=$1',[curso]); }
        res.status(200).json({ok:true, apagados:rd.rowCount});
        return;
      }

      // === QUEM ESTÁ ESTUDANDO — conta pessoas (perfis) + progresso de cada uma ===
      // POST {acao:'curso-quem', curso}
      if(b.acao==='curso-quem'){
        const curso=(b.curso||'').toString().trim();
        await c.query(`create table if not exists curso_progresso(
          curso text not null, perfil text not null, nome text, aula text not null,
          pos int default 0, vista boolean default false, atualizado_em timestamptz default now(),
          primary key(curso,perfil,aula))`);
        const r=await c.query(`select perfil, max(nome) as nome,
            count(*) filter (where vista) as vistas,
            max(atualizado_em) as ultima
          from curso_progresso where curso=$1 group by perfil order by ultima desc nulls last`,[curso]);
        const agora=Date.now();
        const pessoas=r.rows.map(x=>({nome:x.nome||'Alguém', vistas:parseInt(x.vistas,10)||0, ultima:x.ultima}));
        const online=pessoas.filter(p=>p.ultima && (agora-new Date(p.ultima).getTime())<5*60000).length;
        res.status(200).json({ok:true, total:pessoas.length, online, pessoas});
        return;
      }

      // === INSCREVER no push (qualquer pessoa que aceitar receber avisos) ===
      if(b.acao==='push-sub'){
        const sub=b.sub||{};
        if(!sub.endpoint||!sub.keys||!sub.keys.p256dh||!sub.keys.auth){ res.status(400).json({ok:false,erro:'sub'}); return; }
        await ensurePush(c);
        await c.query('insert into push_subs(endpoint,p256dh,auth) values($1,$2,$3) on conflict(endpoint) do update set p256dh=excluded.p256dh,auth=excluded.auth',[sub.endpoint,sub.keys.p256dh,sub.keys.auth]);
        res.status(200).json({ok:true});
        return;
      }

      // === PUBLICAR MÍDIA (qualquer pessoa) + vira CRM ===
      if(b.acao==='midia-sub'){
        const nome=(b.nome||'').toString().trim().slice(0,80);
        const fone=(b.fone||'').toString().trim().slice(0,30);
        if(!nome || !fone){ res.status(400).json({ok:false,erro:'Nome e telefone são obrigatórios'}); return; }
        await ensureMidias(c);
        // Valida o link ANTES de gravar qualquer coisa (inclusive a foto).
        const videoLinkIn=(b.videoLink||'').toString().trim().slice(0,500);
        const posterIn=(b.poster||'').toString().trim().slice(0,500);
        if(!b.imgBase64 && b.videoLink && videoLinkIn && !linkHttpSeguro(videoLinkIn)){ res.status(400).json({ok:false,erro:'Link inválido'}); return; }
        if(posterIn && !capaSegura(posterIn)){ res.status(400).json({ok:false,erro:'Link inválido'}); return; }
        let media_url=null, media_tipo=null;
        if(b.imgBase64){
          try{
            const m=(b.imgBase64||'').match(/^data:([^;]+);base64,(.*)$/);
            const mime = m? m[1] : 'image/jpeg';
            const data = m? m[2] : b.imgBase64;
            const buf = Buffer.from(data,'base64');
            if(buf.length > 5*1024*1024){ res.status(413).json({ok:false,erro:'Imagem muito grande (máx 5MB)'}); return; }
            // 05/12/2026: a foto fica no próprio banco do RADAR (Neon, ligado à Vercel). O Supabase antigo
            // pausou e o Blob da Vercel está cheio com os vídeos do curso. O app já manda a foto reduzida (~300 KB).
            if(!/^image\/(jpeg|png|webp)$/.test(mime)){ res.status(400).json({ok:false,erro:'Envie uma imagem JPG, PNG ou WEBP'}); return; }
            if(buf.length > 2*1024*1024){ res.status(413).json({ok:false,erro:'Imagem muito grande. Atualize o app e tente de novo.'}); return; }
            await c.query('create table if not exists midias_img(id bigserial primary key, mime text not null, dados bytea not null, criado_em timestamptz default now())');
            const im=await c.query('insert into midias_img(mime,dados) values($1,$2) returning id',[mime,buf]);
            media_url='/api/videos?acao=img&id='+im.rows[0].id; media_tipo='imagem';
          }catch(e){ res.status(200).json({ok:false,erro:'Falha no upload: '+String(e.message||e).slice(0,90)}); return; }
        } else if(b.videoLink){
          media_url=videoLinkIn; media_tipo='video';
        }
        let dataEv=null; const dm=(b.data||'').toString().match(/^(\d{4})-(\d{2})-(\d{2})$/); if(dm) dataEv=dm[0];
        const poster=posterIn||null;
        const ins=await c.query('insert into midias(autor_nome,autor_cargo,autor_fone,autor_cidade,autor_bairro,autor_igreja,texto,media_url,media_tipo,data_evento,poster_url) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id',
          [nome,(b.cargo||'').toString().slice(0,60),fone,(b.cidade||'').toString().slice(0,60),(b.bairro||'').toString().slice(0,60),(b.igreja||'').toString().slice(0,90),(b.texto||'').toString().slice(0,4000),media_url,media_tipo,dataEv,poster]);
        await c.query(`insert into cadastros_crm(fone,nome,cargo,cidade,bairro,igreja) values($1,$2,$3,$4,$5,$6)
          on conflict(fone) do update set nome=excluded.nome,cargo=excluded.cargo,cidade=excluded.cidade,bairro=excluded.bairro,igreja=excluded.igreja,atualizado_em=now()`,
          [fone,nome,(b.cargo||'').toString(),(b.cidade||'').toString(),(b.bairro||'').toString(),(b.igreja||'').toString()]);
        res.status(200).json({ok:true, id:ins.rows[0].id});
        return;
      }

      if((b.token||'')!==ADM){ res.status(401).json({error:'não autorizado'}); return; }
      const url=(b.url||'').trim();
      if(!url){ res.status(400).json({error:'sem link'}); return; }
      const titulo=(b.titulo||'').trim();
      const tipo=detectar(url);
      const r=await c.query('insert into radar_videos(url,tipo,titulo) values($1,$2,$3) returning id',[url,tipo,titulo]);
      res.json({ok:true, id:r.rows[0].id, tipo});
      return;
    }

    const q=req.query||{};

    // === FOTO de "Publicar mídia" guardada no banco (05/12/2026) — GET ?acao=img&id=N ===
    if(q.acao==='img'){
      const id=parseInt(q.id,10);
      if(!id){ res.status(400).end(); return; }
      const r=await c.query('select mime,dados from midias_img where id=$1',[id]).catch(()=>({rows:[]}));
      if(!r.rows.length){ res.status(404).end(); return; }
      res.setHeader('Content-Type', r.rows[0].mime);
      res.setHeader('Cache-Control','public, max-age=31536000, immutable');
      res.status(200).send(r.rows[0].dados);
      return;
    }
    const admin=(q.token||'')===ADM;

    // === NOVIDADES DO CURSO PARA O J.A.R.V.I.S. (08/12/2026): só títulos de aulas dos últimos 14 dias.
    // Protegido pelo mesmo segredo do cron (fica no servidor; o assistente chama por dentro do próprio site). ===
    if(q.acao==='curso-novas'){
      if((q.k||'')!==(process.env.PUSH_CRON_SECRET||'__x__')){ res.status(403).json({ok:false}); return; }
      try{
        const r=await c.query("select titulo,modulo_nome,tipo,criado_em from curso_aulas where blob_url is not null and criado_em>now()-interval '14 days' order by criado_em desc limit 10");
        res.status(200).json({ok:true,itens:r.rows.map(x=>({titulo:String(x.titulo||''),modulo:String(x.modulo_nome||''),tipo:x.tipo,criado:x.criado_em}))});
      }catch(e){ res.status(200).json({ok:false,itens:[]}); }
      return;
    }

    // === CRON: envia o aviso da EBD (chamado pelo Vercel no sábado/domingo) ===
    if(q.acao==='push-cron'){
      if((q.k||'')!==(process.env.PUSH_CRON_SECRET||'__x__')){ res.status(403).json({ok:false}); return; }
      await ensurePush(c);
      await c.query('create table if not exists push_estado(id int primary key default 1, ultimo_envio date)');
      try{ await c.query('alter table push_estado add column if not exists ultimo_agenda date'); }catch(_){}
      const hojeSP=new Date(new Date().toLocaleString('en-US',{timeZone:'America/Sao_Paulo'})); hojeSP.setHours(0,0,0,0);
      const hojeStr=hojeSP.toISOString().slice(0,10);
      const amanha=new Date(hojeSP); amanha.setDate(hojeSP.getDate()+1);
      const amanhaStr=amanha.toISOString().slice(0,10);
      const est0=await c.query('select ultimo_envio,ultimo_agenda from push_estado where id=1');
      const est=est0.rows[0]||{};
      const out={ok:true, hoje:hojeStr, amanha:amanhaStr};

      // ===== DESPERTADOR DA AGENDA — avisa 1 dia antes (todo dia) =====
      const jaAgenda = est.ultimo_agenda && new Date(est.ultimo_agenda).toISOString().slice(0,10)===hojeStr;
      if(!jaAgenda){
        let ev=[];
        try{ const q2=await c.query('select titulo,origem from agenda_eventos where data=$1 order by origem',[amanhaStr]); ev=q2.rows; }catch(_){}
        if(ev.length){
          const body = ev.length===1 ? (ev[0].titulo+' ('+ev[0].origem+')') : ('Amanhã: '+ev.map(r=>r.titulo).join(' · '));
          const ra=await enviarPush(c,{title:(ev.length>1?('🔔 Amanhã — '+ev.length+' eventos'):'🔔 Amanhã na agenda'), body:body, url:'/', tag:'agenda-'+amanhaStr});
          out.agenda={eventos:ev.length, ...ra};
        } else { out.agenda={eventos:0}; }
        await c.query('insert into push_estado(id,ultimo_agenda) values(1,$1) on conflict(id) do update set ultimo_agenda=excluded.ultimo_agenda',[hojeStr]);
      } else { out.agenda={pulou:'ja avisou hoje'}; }

      // ===== EBD — véspera (sáb) e dia (dom) =====
      const e=ebdInfo();
      const jaEbd = est.ultimo_envio && new Date(est.ultimo_envio).toISOString().slice(0,10)===hojeStr;
      if((e.dow===6 || e.dow===0) && !jaEbd){
        const quando=(e.dow===6)?'Amanhã tem EBD!':'Hoje tem EBD!';
        const body=(e.titulo?('Lição '+e.n+': '+e.titulo):('Lição '+e.n))+' — toque para abrir.';
        const rb=await enviarPush(c,{title:'🔔 '+quando, body:body, url:'/', tag:'ebd'});
        await c.query('insert into push_estado(id,ultimo_envio) values(1,$1) on conflict(id) do update set ultimo_envio=excluded.ultimo_envio',[hojeStr]);
        out.ebd={licao:e.n, ...rb};
      } else { out.ebd={pulou:true, dow:e.dow}; }

      // ===== AULAS NOVAS DO CURSO DE TEOLOGIA — avisa uma vez por lote (15/10/2026) =====
      try{
        await c.query('alter table push_estado add column if not exists curso_aviso timestamptz');
        const e2=(await c.query('select curso_aviso from push_estado where id=1')).rows[0]||{};
        const desde=e2.curso_aviso||new Date(Date.now()-24*3600*1000);
        const nv=await c.query("select modulo_nome,titulo,tipo from curso_aulas where criado_em>$1 and criado_em>now()-interval '3 days' and blob_url is not null order by criado_em",[desde]);
        if(nv.rows.length){
          const lim=(t)=>String(t||'').replace(/s*|s*Dr.?s*Wagner Cordeiros*$/i,'').trim();
          const body=nv.rows.length===1?(lim(nv.rows[0].titulo)):(nv.rows.length+' novidades: '+nv.rows.slice(0,3).map(r=>lim(r.titulo)).join(' · ')+(nv.rows.length>3?'…':''));
          const rn=await enviarPush(c,{title:nv.rows.length===1?(nv.rows[0].tipo==='texto'?'🆕 Nova apostila no curso':'🆕 Nova aula no curso'):'🆕 Novidades no curso de teologia', body:body, url:'/biblioteca/curso-teologia/', tag:'curso-novo'});
          await c.query('insert into push_estado(id,curso_aviso) values(1,now()) on conflict(id) do update set curso_aviso=excluded.curso_aviso');
          out.cursoNovo={aulas:nv.rows.length, ...rn};
        } else { out.cursoNovo={aulas:0}; await c.query('insert into push_estado(id,curso_aviso) values(1,now()) on conflict(id) do update set curso_aviso=excluded.curso_aviso'); }
      }catch(e){ out.cursoNovo={erro:String(e.message||e).slice(0,120)}; }

      res.status(200).json(out);
      return;
    }
    // debug (admin): ver os eventos de uma data (YYYY-MM-DD)
    if(q.acao==='agenda-check'){
      if(!admin){ res.status(403).json({ok:false}); return; }
      const d=(q.d||'').toString();
      const r=await c.query('select data,titulo,origem from agenda_eventos where data=$1 order by origem',[d]);
      res.status(200).json({ok:true, data:d, eventos:r.rows});
      return;
    }
    // === TESTE (só admin): dispara uma notificação agora pra todos os inscritos ===
    if(q.acao==='push-test'){
      if(!admin){ res.status(403).json({ok:false}); return; }
      await ensurePush(c);
      const r=await enviarPush(c,{title:'🔔 RADAR', body:'Teste de notificação — funcionando! 🎉', url:'/', tag:'teste'});
      res.status(200).json({ok:true, ...r});
      return;
    }
    // quantos inscritos (só admin)
    if(q.acao==='push-count'){
      if(!admin){ res.status(403).json({ok:false}); return; }
      await ensurePush(c);
      const r=await c.query('select count(*)::int n from push_subs');
      res.status(200).json({ok:true, inscritos:r.rows[0].n});
      return;
    }
    // lista pública das mídias publicadas pela comunidade
    if(q.acao==='midia-list'){
      await ensureMidias(c);
      // some sozinho após o prazo: só mostra sem data OU com data de hoje em diante (fuso SP)
      const r=await c.query("select id,autor_nome,autor_cargo,autor_igreja,autor_cidade,autor_bairro,texto,media_url,media_tipo,poster_url,to_char(data_evento,'YYYY-MM-DD') as data_evento,criado_em from midias where aprovado=true and (data_evento is null or data_evento >= (now() at time zone 'America/Sao_Paulo')::date) order by coalesce(data_evento, (criado_em at time zone 'America/Sao_Paulo')::date) asc limit 100");
      res.status(200).json({ok:true, midias:r.rows});
      return;
    }
    if(q.acao==='midia-del'){ if(!admin){ res.status(403).json({ok:false}); return; } await ensureMidias(c); await c.query('delete from midias where id=$1',[parseInt(q.id,10)||0]); res.status(200).json({ok:true}); return; }
    if(q.acao==='crm-list'){ if(!admin){ res.status(403).json({ok:false}); return; } await ensureMidias(c); const r=await c.query('select fone,nome,cargo,cidade,bairro,igreja,atualizado_em from cadastros_crm order by atualizado_em desc'); res.status(200).json({ok:true, total:r.rows.length, crm:r.rows}); return; }

    if(admin && q.del){
      const rd=await c.query('delete from radar_videos where id=$1',[parseInt(q.del,10)]);
      res.json({ok:true, apagados:rd.rowCount});
      return;
    }
    const r=await c.query('select id,url,tipo,titulo from radar_videos where ativo=true order by criado_em desc');
    res.json({total:r.rows.length, videos:r.rows});
  }catch(e){
    res.status(500).json({error:String(e && e.message || e)});
  }finally{ try{ await c.end(); }catch(_){} }
};
