// PLANO DE LEITURA BÍBLICA do RADAR — progresso por usuário (capítulos lidos), config de plano e streak.
// Persistência em Postgres (Supabase). Segue o mesmo padrão dos outros endpoints (pg + RADAR_DB).
// Ações:
//   GET  /api/leitura?user=<chave>                    -> { ok, config, progresso:[{livro,capitulo,lido_em}], total_lidos }
//   POST /api/leitura  { user, acao:'marcar',   livro, capitulo }
//   POST /api/leitura  { user, acao:'desmarcar',livro, capitulo }
//   POST /api/leitura  { user, acao:'marcar_lote', itens:[{livro,capitulo}] }   (migra progresso local)
//   POST /api/leitura  { user, acao:'plano', plano:'livre'|'ano'|'cronologico', meta_dia? }   (app antigo)
//   POST /api/leitura  { user, acao:'cfg', cfg:{ id, escopo, ordem, dias, inicio, base, pos, marcador_add, marcador_del } }
//
// PLANOS V2 (30/11/2026): vários planos (90 dias, 6 meses, 1 ano, 2 anos, NT,
// Salmos e Provérbios, PERSONALIZADO com o tempo que a pessoa escolher), posição
// onde parou e marcadores — tudo salvo no servidor pra continuar em qualquer
// aparelho. SEM TABELA NOVA E SEM COLUNA NOVA: o plano v2 vira um JSON pequeno
// (< 12 KB) guardado na MESMA coluna `plano` (texto) de leitura_config. O GET
// devolve `config.plano` no formato antigo ('livre'|'ano'|'cronologico') pra o
// app que ainda estiver em cache não quebrar, e `config.plano2` com o objeto.
const { Client } = require('pg');
// A TRAVA POR PESSOA. Até 23/09/2026 esta rota era a única por pessoa SEM
// trava nenhuma: com o WhatsApp de alguém dava pra ler o plano de leitura dela
// e, pior, APAGAR capítulo por capítulo o ano inteiro de leitura bíblica —
// sem backup e sem confirmação. Ver api/_lib/chave.js.
const CHAVE = require('./chave.js');

async function ensure(c){
  await c.query(`create table if not exists leitura_progresso(
    id serial primary key,
    user_key text not null,
    livro text not null,
    capitulo int not null,
    lido_em timestamptz default now(),
    unique(user_key,livro,capitulo)
  )`);
  await c.query(`create index if not exists idx_leitura_prog_user on leitura_progresso(user_key)`);
  await c.query(`create table if not exists leitura_config(
    user_key text primary key,
    plano text not null default 'livre',
    iniciado_em date default current_date,
    meta_dia int not null default 1,
    atualizado_em timestamptz default now()
  )`);
}

// MESMA regra de api/dados.js, chave.js, globo-memoria.js e voz.js.
// Antes esta cópia só tirava espaco: o mesmo pastor virava DUAS identidades
// (11999999999 aqui, (11)99999-9999 ali) e o painel mostrava 0 capitulos
// lidos pra quem le todo dia. Agora e a regra unica: CHAVE.chaveDe.
function normKey(v){ return CHAVE.chaveDe(v); }
function normLivro(v){ return (v||'').toString().toLowerCase().trim().slice(0,12); }
function planoValido(p){ return ['livre','ano','cronologico'].includes(p) ? p : 'livre'; }


// ─── PLANOS V2 ───────────────────────────────────────────────────────────────
const ESCOPOS = ['biblia','at','nt','evang','slpv'];
const MAX_MARC = 60;
function lerPlano2(txt){
  if(typeof txt==='string' && txt.charAt(0)==='{'){ try{ const o=JSON.parse(txt); if(o && o.v===2) return o; }catch(e){} }
  return null;
}
function dataOk(v){ v=(v||'').toString().slice(0,10); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null; }
function dataDe(v){ if(!v) return null; if(v instanceof Date){ return v.toISOString().slice(0,10); } return dataOk(v); }
function txtCurto(v,n){ return (v==null?'':String(v)).replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,n); }
// o plano do app antigo vira um plano v2 equivalente
function deLegado(cfg){
  const ini = dataDe(cfg && cfg.iniciado_em) || new Date().toISOString().slice(0,10);
  const p = cfg && cfg.plano;
  if(p==='ano')         return { v:2, id:'1ano',  escopo:'biblia', ordem:'canonica',    dias:365, inicio:ini, base:0, marcadores:[] };
  if(p==='cronologico') return { v:2, id:'crono', escopo:'biblia', ordem:'cronologica', dias:365, inicio:ini, base:0, marcadores:[] };
  return { v:2, id:'livre', escopo:'biblia', ordem:'canonica', dias:0, inicio:ini, base:0, marcadores:[] };
}
function marcadorLimpo(m){
  if(!m) return null;
  const lv=normLivro(m.lv); const c=parseInt(m.c,10); const v=parseInt(m.v,10);
  if(!lv || !(c>0)) return null;
  return { lv, c, v:(v>0?v:0), t:txtCurto(m.t,90), em:new Date().toISOString().slice(0,10) };
}
// junta o que veio do aparelho com o que já estava salvo. Só mexe no que veio.
function juntarPlano2(atual, cfg){
  const o = Object.assign({ marcadores:[] }, atual || {});
  o.v = 2;
  if(cfg.id!=null)     o.id = txtCurto(cfg.id,20).replace(/[^a-z0-9_]/gi,'') || 'livre';
  if(cfg.escopo!=null) o.escopo = ESCOPOS.includes(cfg.escopo) ? cfg.escopo : 'biblia';
  if(cfg.ordem!=null)  o.ordem = cfg.ordem==='cronologica' ? 'cronologica' : 'canonica';
  if(cfg.dias!=null)   o.dias = Math.max(0, Math.min(3650, parseInt(cfg.dias,10)||0));
  if(cfg.inicio!=null) o.inicio = dataOk(cfg.inicio) || o.inicio;
  if(cfg.base!=null)   o.base = Math.max(0, Math.min(1189, parseInt(cfg.base,10)||0));
  if(cfg.pos){
    const lv=normLivro(cfg.pos.lv); const c=parseInt(cfg.pos.c,10);
    if(lv && c>0) o.pos = { lv, c, em:new Date().toISOString() };
  }
  if(!Array.isArray(o.marcadores)) o.marcadores = [];
  if(cfg.marcador_del){
    const d = cfg.marcador_del;
    o.marcadores = o.marcadores.filter(m => !(m.lv===normLivro(d.lv) && m.c===parseInt(d.c,10) && (m.v||0)===(parseInt(d.v,10)||0)));
  }
  if(cfg.marcador_add){
    const m = marcadorLimpo(cfg.marcador_add);
    if(m){
      o.marcadores = o.marcadores.filter(x => !(x.lv===m.lv && x.c===m.c && (x.v||0)===m.v));
      o.marcadores.unshift(m);
      o.marcadores = o.marcadores.slice(0, MAX_MARC);
    }
  }
  if(!o.inicio) o.inicio = new Date().toISOString().slice(0,10);
  return o;
}
// o que o app ANTIGO entende, pra não quebrar quem ainda está com ele em cache
function planoLegado(o){
  if(!o) return 'livre';
  if(o.ordem==='cronologica') return 'cronologico';
  return o.dias>0 ? 'ano' : 'livre';
}
function cfgParaApp(row){
  const p2 = lerPlano2(row.plano) || deLegado(row);
  return { user_key:row.user_key, plano:planoLegado(p2), iniciado_em:row.iniciado_em, meta_dia:row.meta_dia, plano2:p2 };
}

async function pegarConfig(c, user){
  let r = await c.query('select user_key,plano,iniciado_em,meta_dia from leitura_config where user_key=$1',[user]);
  if(!r.rows.length){
    await c.query(`insert into leitura_config(user_key,plano,iniciado_em,meta_dia,atualizado_em)
      values($1,'livre',current_date,1,now()) on conflict(user_key) do nothing`,[user]);
    r = await c.query('select user_key,plano,iniciado_em,meta_dia from leitura_config where user_key=$1',[user]);
  }
  return r.rows[0];
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type, x-radar-chave');
  if(req.method==='OPTIONS'){ res.status(200).end(); return; }

  const cs=(process.env.RADAR_DB_DATABASE_URL||process.env.RADAR_DB);
  if(!cs){ res.status(200).json({ok:false, off:true, err:'db não configurado'}); return; }
  const c=new Client({connectionString:cs, ssl:{rejectUnauthorized:false}});
  try{
    await c.connect(); await ensure(c);

    // ── A TRAVA POR PESSOA ────────────────────────────────────────────────
    // Recusa NAO trava a tela: devolve o plano vazio, igual a quem nunca leu.
    // Quem desenha a tela so mostra o que vier; nada de erro na cara do pastor.
    let _b = req.body;
    if(typeof _b === 'string'){ try{ _b = JSON.parse(_b); }catch(e){ _b = {}; } }
    _b = _b || {};
    const _dono = normKey(req.method==='POST' ? _b.user : (req.query||{}).user);
    if(_dono){
      const porte = await CHAVE.conferir(c, _dono, CHAVE.daRequisicao(req, _b));
      if(!porte.ok){
        res.status(200).json({ ok:true, lidos:[], total:0, precisa_chave:true, motivo:porte.motivo });
        return;
      }
    }

    if(req.method==='POST'){
      let b=req.body; if(typeof b==='string'){ try{ b=JSON.parse(b); }catch(e){ b={}; } }
      b=b||{};
      const user=normKey(b.user);
      const acao=(b.acao||'').toString();
      if(!user){ res.status(400).json({ok:false, err:'sem user'}); return; }

      if(acao==='marcar'){
        const livro=normLivro(b.livro); const cap=parseInt(b.capitulo,10);
        if(!livro || !(cap>0)){ res.status(400).json({ok:false, err:'livro/capitulo inválido'}); return; }
        await c.query(`insert into leitura_progresso(user_key,livro,capitulo,lido_em)
          values($1,$2,$3,now())
          on conflict(user_key,livro,capitulo) do update set lido_em=now()`,[user,livro,cap]);
        res.json({ok:true, marcado:{livro,capitulo:cap}}); return;
      }

      if(acao==='desmarcar'){
        const livro=normLivro(b.livro); const cap=parseInt(b.capitulo,10);
        if(!livro || !(cap>0)){ res.status(400).json({ok:false, err:'livro/capitulo inválido'}); return; }
        const r=await c.query('delete from leitura_progresso where user_key=$1 and livro=$2 and capitulo=$3',[user,livro,cap]);
        res.json({ok:true, removidos:r.rowCount}); return;
      }

      if(acao==='marcar_lote'){
        const itens=Array.isArray(b.itens)?b.itens.slice(0,2000):[];
        let n=0;
        for(const it of itens){
          const livro=normLivro(it.livro); const cap=parseInt(it.capitulo,10);
          if(!livro || !(cap>0)) continue;
          await c.query(`insert into leitura_progresso(user_key,livro,capitulo,lido_em)
            values($1,$2,$3,now()) on conflict(user_key,livro,capitulo) do nothing`,[user,livro,cap]);
          n++;
        }
        res.json({ok:true, inseridos:n}); return;
      }

      if(acao==='plano'){
        const plano=planoValido(b.plano);
        const meta=Math.max(1, Math.min(20, parseInt(b.meta_dia,10)||1));
        // App antigo trocando o plano: se a pessoa já tem plano v2, NÃO apaga
        // marcadores nem posição — só troca o tipo de plano dentro do JSON.
        const atual=await pegarConfig(c,user);
        const p2=lerPlano2(atual.plano);
        let guardar=plano;
        if(p2){
          const leg=deLegado({plano, iniciado_em:new Date()});
          guardar=JSON.stringify(Object.assign({}, p2, { id:leg.id, escopo:'biblia', ordem:leg.ordem, dias:leg.dias, inicio:leg.inicio, base:0 }));
        }
        await c.query(`insert into leitura_config(user_key,plano,iniciado_em,meta_dia,atualizado_em)
          values($1,$2,current_date,$3,now())
          on conflict(user_key) do update set plano=excluded.plano, meta_dia=excluded.meta_dia, atualizado_em=now()`,
          [user,guardar,meta]);
        const cfg=await pegarConfig(c,user);
        res.json({ok:true, config:cfgParaApp(cfg)}); return;
      }

      if(acao==='cfg'){
        const pedido=(b.cfg && typeof b.cfg==='object') ? b.cfg : {};
        const atual=await pegarConfig(c,user);
        const p2=juntarPlano2(lerPlano2(atual.plano) || deLegado(atual), pedido);
        const txt=JSON.stringify(p2);
        if(txt.length>12000){ res.status(400).json({ok:false, err:'plano grande demais'}); return; }
        // meta_dia: o ritmo aproximado, pra quem lê esta tabela por fora (painel, app antigo)
        const meta=Math.max(1, Math.min(20, parseInt(b.meta_dia,10)||atual.meta_dia||1));
        await c.query(`update leitura_config set plano=$2, iniciado_em=$3::date, meta_dia=$4, atualizado_em=now() where user_key=$1`,
          [user, txt, p2.inicio, meta]);
        const cfg=await pegarConfig(c,user);
        res.json({ok:true, config:cfgParaApp(cfg)}); return;
      }

      res.status(400).json({ok:false, err:'ação desconhecida'}); return;
    }

    // GET — progresso + config
    const user=normKey((req.query||{}).user);
    if(!user){ res.status(400).json({ok:false, err:'sem user'}); return; }
    const cfg=await pegarConfig(c,user);
    const pr=await c.query('select livro,capitulo,lido_em from leitura_progresso where user_key=$1 order by lido_em',[user]);
    res.json({ ok:true, config:cfgParaApp(cfg), progresso:pr.rows, total_lidos:pr.rows.length });
  }catch(e){
    res.status(200).json({ok:false, err:String(e && e.message || e).slice(0,180)});
  }finally{ try{ await c.end(); }catch(_){} }
};
