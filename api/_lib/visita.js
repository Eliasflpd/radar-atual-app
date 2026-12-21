// CONTADOR DE VISITAS POR DIA — anônimo, por APARELHO (não por pessoa).
// Responde ao roteador api/dados.js em duas chaves:
//   fn=visita   GET ou POST /api/visita?a=<id do aparelho>&p=<caminho da página>
//               público (o app registra sozinho). Grava 1 linha por (dia, aparelho, página).
//   fn=visitas  GET /api/dados?fn=visitas&token=<RADAR_ADMIN_TOKEN>
//               protegido: o painel do pastor. Hoje, últimos 14 dias e páginas de hoje.
// O aparelho é um id aleatório (crypto.randomUUID) guardado no localStorage do celular.
// NÃO guardamos IP, nome nem telefone. Quem abre o link num grupo de WhatsApp sem
// cadastro também entra aqui, porque o id é do aparelho e não da pessoa.
// Erro de banco NUNCA pode travar a página: a rota pública responde ok:false em silêncio.
const { Client } = require('pg');

const DIA_BR = "(now() at time zone 'America/Sao_Paulo')::date";
const RE_APARELHO = /^[A-Za-z0-9_-]{8,64}$/;
let tabelaPronta = false;   // cria a tabela só na primeira chamada de cada instância

async function garantir(c){
  if(tabelaPronta) return;
  await c.query(`create table if not exists radar_visitas(
    dia date not null,
    aparelho text not null,
    pagina text not null,
    primeiro timestamptz not null default now(),
    primary key (dia, aparelho, pagina)
  )`);
  tabelaPronta = true;
}

function conectar(){
  const cs = (process.env.RADAR_DB_DATABASE_URL||process.env.RADAR_DB);
  if(!cs) return null;
  return new Client({ connectionString: cs, ssl:{ rejectUnauthorized:false } });
}

// Caminho da página: sem query, sem #, começa com /, até 120 caracteres.
function limpaPagina(v){
  let p = String(v==null ? '' : v).split('?')[0].split('#')[0].trim();
  if(!p) return '/';
  if(p[0] !== '/') p = '/' + p;
  return p.slice(0, 120);
}

// ── fn=visita (público) ──────────────────────────────────────────────────────
async function registrar(req, res){
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  res.setHeader('Cache-Control','no-store');
  if(req.method === 'OPTIONS'){ res.status(200).end(); return; }

  const q = req.query || {};
  const a = String(q.a == null ? '' : q.a).trim();
  if(!RE_APARELHO.test(a)){ res.status(400).json({ ok:false, err:'aparelho' }); return; }
  const pagina = limpaPagina(q.p);

  const c = conectar();
  if(!c){ res.status(200).json({ ok:false, off:true }); return; }
  try{
    await c.connect();
    await garantir(c);
    await c.query(
      `insert into radar_visitas(dia, aparelho, pagina, primeiro)
       values(${DIA_BR}, $1, $2, now())
       on conflict do nothing`,
      [a, pagina]);
    res.status(200).json({ ok:true });
  }catch(e){
    res.status(200).json({ ok:false, err:String(e).slice(0,120) });   // nunca quebra o app
  }finally{
    try{ await c.end(); }catch(_){}
  }
}

// ── fn=visitas (painel, protegido por RADAR_ADMIN_TOKEN) ─────────────────────
async function painel(req, res){
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Methods','GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');
  res.setHeader('Cache-Control','no-store');
  if(req.method === 'OPTIONS'){ res.status(200).end(); return; }

  const q = req.query || {};
  const ADM = process.env.RADAR_ADMIN_TOKEN;
  if(!ADM || q.token !== ADM){ res.status(403).json({ ok:false, err:'token' }); return; }

  const c = conectar();
  if(!c){ res.status(200).json({ ok:false, off:true, err:'db não configurado' }); return; }
  try{
    await c.connect();
    await garantir(c);

    // 1) aparelhos e visitas por dia (últimos 14 dias, incluindo hoje)
    const dias = await c.query(
      `select to_char(dia,'YYYY-MM-DD') as dia,
              count(distinct aparelho)::int as aparelhos,
              count(*)::int                 as paginas
         from radar_visitas
        where dia >= ${DIA_BR} - 13
        group by dia
        order by dia desc`);

    // 2) páginas mais abertas hoje (aparelhos distintos por página)
    const paginas = await c.query(
      `select pagina,
              count(distinct aparelho)::int as aparelhos
         from radar_visitas
        where dia = ${DIA_BR}
        group by pagina
        order by aparelhos desc, pagina asc
        limit 25`);

    // 3) totais de hoje e de 14 dias (aparelhos únicos, sem somar dias)
    const tot = await c.query(
      `select count(distinct aparelho) filter (where dia = ${DIA_BR})::int as hoje,
              count(distinct aparelho)::int                              as periodo
         from radar_visitas
        where dia >= ${DIA_BR} - 13`);

    const hoje = await c.query(`select to_char(${DIA_BR},'YYYY-MM-DD') as d`);

    res.status(200).json({
      ok: true,
      gerado_em: new Date().toISOString(),
      hoje: hoje.rows[0].d,
      total_hoje: (tot.rows[0] && tot.rows[0].hoje) || 0,
      total_14_dias: (tot.rows[0] && tot.rows[0].periodo) || 0,
      dias: dias.rows,
      paginas_hoje: paginas.rows
    });
  }catch(e){
    res.status(200).json({ ok:false, err:String(e).slice(0,120) });
  }finally{
    try{ await c.end(); }catch(_){}
  }
}

module.exports = { registrar, painel };
