// J.A.R.V.I.S. — ROTINA DA MANHÃ E DA NOITE + SAÚDE DO JARVIS (09/12/2026). Mora em api/dados.js (fn=jarvis-rotina).
// Aditivo: só cria a tabela jarvis_rotina e lê as tabelas que a fila das missões (jarvis-missoes.js) já usa.
//   POST /api/dados?fn=jarvis-rotina
//     {acao:'saude'}                      tablet (x-jarvis-chave)
//     {acao:'rotina', tipo:'manha'|'noite'} tablet (x-jarvis-chave)
//     {acao:'agenda_publicar', dias:[AAAA-MM-DD,...], itens:[{dia,hora,titulo}]}   ponte (x-ponte-chave), vale 48 h
//     {acao:'wpp_contagem_publicar', novas:N, de:[primeiro nome,...]}               ponte (x-ponte-chave), vale 12 h
// PRIVACIDADE: no servidor só títulos e horas da agenda, contagem e primeiro nome do WhatsApp. Nunca o texto das mensagens.
const { Client } = require('pg');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const HASH_TABLET = (process.env.JARVIS_CHAVE_HASH || '8b51af1d000d8925c562c786c8d52bcfed89fa20ef5e82912cb6312ebfedc53e').toLowerCase();
const HASH_PONTE = (process.env.JARVIS_PONTE_HASH || '98b40265e6effb5067d46e612e5f38d2c037db48586c939dde7cd49211c9ed2b').toLowerCase();

// Cidade do Elias para o tempo (Open-Meteo, grátis e sem chave). Para trocar, mude só aqui.
const CIDADE = { nome: 'São Luís', lat: -2.5307, lon: -44.3068, fuso: 'America/Fortaleza' };
const MIN = 60 * 1000, HORA = 60 * MIN, DIA = 24 * HORA;
const VALIDADE = { agenda: 48 * HORA, wpp: 12 * HORA };
const PC_VIVO = 2 * MIN;            // o PC do escritório fala com a fila a cada poucos segundos
const APP_VIVO = 2 * HORA;          // pulso de app mais velho que isso = sem sinal
const WPP_ESTADO_MAX = 3 * HORA;    // estado do WhatsApp mais velho que isso = desconhecido

// REMÉDIOS (10/12/2026): os NOMES não ficam neste arquivo (repositório público). Vêm do banco (jarvis_config,
// ligado à chave do aparelho). Sem nome no banco, a fala usa o genérico.
const falaRemedio = (nome, periodo) => (nome ? 'Hora da ' + nome + '.' : 'Hora do remédio da ' + periodo + '.');
const DESPEDIDAS = [
  'Boa noite, Elias. Que Deus te dê um sono tranquilo.',
  'Boa noite, Elias. Descanse em paz, o Senhor guarda a sua casa.',
  'Boa noite, Elias. Que a paz de Deus cubra a sua noite.',
  'Boa noite, Elias. Durma bem, que amanhã o Senhor renova as suas forças.',
];
const WMO = {
  0: 'céu limpo', 1: 'quase sem nuvens', 2: 'parcialmente nublado', 3: 'nublado', 45: 'com neblina', 48: 'com neblina',
  51: 'com garoa fraca', 53: 'com garoa', 55: 'com garoa forte', 61: 'com chuva fraca', 63: 'com chuva', 65: 'com chuva forte',
  80: 'com pancadas de chuva fracas', 81: 'com pancadas de chuva', 82: 'com pancadas fortes', 95: 'com trovoadas',
  96: 'com trovoadas e granizo', 99: 'com trovoadas fortes',
};
const NOMES_APP = { acorda: 'Jarvis Acorda', maos: 'Jarvis Mãos' };
const frasePonto = (t) => (/[.!?]$/.test(t) ? t : t + '.');
const horaFalada = (h) => { const [hh, mm] = h.split(':'); return Number(hh) + (mm === '00' ? 'h' : 'h' + mm); };

const sanitizar = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const soDia = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
const soHora = (v) => (/^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : '');
const idadeMs = (quando) => (quando ? Date.now() - new Date(quando).getTime() : Infinity);
function minutosTexto(ms) {
  if (!isFinite(ms)) return 'sem sinal';
  if (ms < HORA) return 'há ' + Math.max(1, Math.round(ms / MIN)) + ' min';
  if (ms < DIA) return 'há ' + Math.round(ms / HORA) + ' h';
  const d = Math.round(ms / DIA);
  return 'há ' + d + (d === 1 ? ' dia' : ' dias');
}
const dataDeHoje = (desloc = 0) => new Date(Date.now() + desloc * DIA).toLocaleDateString('en-CA', { timeZone: CIDADE.fuso });
const diaSemana = (desloc = 0) => (desloc === 0 ? 'hoje' : 'amanhã');
function dataExtensoBr(desloc = 0) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: CIDADE.fuso, weekday: 'long', day: 'numeric', month: 'long' })
    .format(new Date(Date.now() + desloc * DIA));
}
function listaFalada(itens) {
  const a = itens.filter(Boolean);
  if (a.length <= 1) return a[0] || '';
  return a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1];
}

// ───────── acesso ao banco (aditivo) ─────────
async function conectar() {
  const cs = (process.env.RADAR_DB_DATABASE_URL || process.env.RADAR_DB);
  if (!cs) throw new Error('db não configurado');
  const c = new Client({ connectionString: cs, ssl: { rejectUnauthorized: false } });
  await c.connect();
  await c.query(`create table if not exists jarvis_rotina(
    chave text primary key,
    dados jsonb not null default '{}'::jsonb,
    atualizado_em timestamptz default now()
  )`);
  return c;
}
async function lerLinha(c, tabela, sql) {
  try { const r = await c.query(sql); return r.rows[0] || null; } catch (e) { return null; }
}

// ───────── tempo (Open-Meteo) ─────────
async function comPrazo(url, ms) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); return r.ok ? await r.json() : null; }
  catch (e) { return null; } finally { clearTimeout(t); }
}
async function tempoDaCidade() {
  const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + CIDADE.lat + '&longitude=' + CIDADE.lon +
    '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=' + encodeURIComponent(CIDADE.fuso) + '&forecast_days=1';
  const j = await comPrazo(u, 6000);
  if (!j || !j.current || !j.daily) return null;
  const d = j.daily;
  return {
    temp: Math.round(j.current.temperature_2m),
    ceu: WMO[j.current.weather_code] || 'com tempo variado',
    max: Math.round(d.temperature_2m_max[0]),
    min: Math.round(d.temperature_2m_min[0]),
    chuva: Math.round(d.precipitation_probability_max[0] || 0),
  };
}

// ───────── versículo e lição (do próprio catálogo da EBD, em public/ebd/catalogo.json) ─────────
async function catalogoEbd(host) {
  if (!host) return null;
  const j = await comPrazo('https://' + host + '/ebd/catalogo.json', 6000);
  return j && j.turmas ? j : null;
}
function versiculoDoDia(cat) {
  const pool = [];
  const vistos = new Set();
  for (const lista of Object.values((cat && cat.turmas) || {})) {
    for (const l of (lista || [])) {
      if (l && l.aureo && !vistos.has(l.aureo)) { vistos.add(l.aureo); pool.push(l.aureo); }
    }
  }
  if (!pool.length) return null;
  const inicio = Date.parse('2026-01-01');
  const dia = Math.floor((Date.parse(dataDeHoje()) - inicio) / DIA);
  const bruto = pool[((dia % pool.length) + pool.length) % pool.length];
  const m = bruto.match(/^\s*[“"]?(.*?)[”"]?\s*\(\s*([^()]*\d[^()]*)\)\s*\.?\s*$/s);
  return m ? { texto: m[1].trim(), ref: m[2].trim(), cheio: bruto } : { texto: bruto.replace(/[“”"]/g, '').trim(), ref: '', cheio: bruto };
}
function licaoDaSemana(cat) {
  const hoje = dataDeHoje();
  const d = new Date(hoje + 'T12:00:00Z');
  const faltaAteDomingo = (7 - d.getUTCDay()) % 7;
  const proximo = new Date(d.getTime() + faltaAteDomingo * DIA).toISOString().slice(0, 10);
  for (const lista of Object.values((cat && cat.turmas) || {})) {
    const l = (lista || []).find((x) => x && x.domingo === proximo);
    if (l) return l;
  }
  return null;
}

// ───────── textos da rotina (funções puras: testáveis sem banco) ─────────
function agendaFalada(agenda, desloc) {
  if (!agenda) return { ok: false, texto: 'Ainda não tenho a agenda de ' + diaSemana(desloc) + '; ela entra quando o PC do escritório estiver ligado.', curto: 'sem agenda' };
  const dia = dataDeHoje(desloc);
  if (!agenda.dias.includes(dia)) return { ok: false, texto: 'Ainda não tenho a agenda de ' + diaSemana(desloc) + '.', curto: 'sem agenda' };
  const itens = agenda.itens.filter((x) => x.dia === dia).sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99'));
  if (!itens.length) return { ok: true, texto: 'Nenhum compromisso marcado para ' + diaSemana(desloc) + '.', curto: 'livre' };
  const lista = itens.slice(0, 5).map((x) => (x.hora ? 'às ' + horaFalada(x.hora) + ', ' : '') + x.titulo);
  const sobra = itens.length > 5 ? ' e mais ' + (itens.length - 5) : '';
  return { ok: true, texto: (desloc === 0 ? 'Hoje você tem: ' : 'Amanhã você tem: ') + lista.join('; ') + sobra + '.', curto: itens.length + ' compromisso' + (itens.length > 1 ? 's' : '') };
}
function mensagensFaladas(wpp) {
  if (!wpp || wpp.novas == null) return { ok: false, texto: '', curto: 'sem contagem (WhatsApp desconectado ou PC desligado)' };
  const n = Number(wpp.novas) || 0;
  if (n <= 0) return { ok: true, texto: '', curto: 'nenhuma nova' };
  const nomes = (wpp.de || []).filter(Boolean);
  const quem = nomes.length ? ', de ' + listaFalada(nomes) : '';
  return { ok: true, texto: 'Você tem ' + n + ' mensagen' + (n > 1 ? 's' : '') + ' nova' + (n > 1 ? 's' : '') + ' no WhatsApp' + quem + '.', curto: n + ' nova' + (n > 1 ? 's' : '') };
}
function tempoFalado(t) {
  if (!t) return { ok: false, texto: 'Não consegui ver o tempo agora.', curto: 'sem dados' };
  const chuva = t.chuva >= 30 ? ', com chance de chuva de ' + t.chuva + ' por cento' : '';
  return { ok: true, texto: 'Em ' + CIDADE.nome + ', agora ' + t.temp + ' graus, ' + t.ceu + '. Máxima de ' + t.max + ' e mínima de ' + t.min + chuva + '.', curto: t.temp + ' graus, ' + t.ceu };
}

// Saúde: junta o pulso dos apps, o PC e o WhatsApp. Devolve itens ok/erro e uma frase para a voz.
function montarSaude(d) {
  const itens = [];
  const agora = d.agora || Date.now();
  const apps = (d.apps || []);
  for (const nome of ['acorda', 'maos']) {
    const app = apps.find((x) => x.app === nome);
    const etiqueta = NOMES_APP[nome];
    if (!app) { itens.push({ nome: etiqueta, ok: false, fala: 'o ' + etiqueta + ' está sem sinal', texto: 'sem pulso' }); continue; }
    const dados = app.dados || {};
    const idade = agora - new Date(app.visto_em).getTime();
    const partes = [minutosTexto(idade)];
    if (dados.pareado === false) partes.push('não pareado');
    if (dados.escuta === false) partes.push('escuta parada');
    if (dados.ar === false) partes.push('ar não encontrado');
    if (typeof dados.alarmes === 'number') partes.push(dados.alarmes + ' alarme' + (dados.alarmes === 1 ? '' : 's'));
    if (dados.erro) partes.push('último erro: ' + sanitizar(dados.erro, 80));
    const ok = idade <= APP_VIVO && dados.pareado !== false && !dados.erro;
    itens.push({ nome: etiqueta, ok, fala: 'o ' + etiqueta + ' ' + (idade <= APP_VIVO ? 'não está respondendo bem' : 'está sem sinal'), texto: partes.join('; ') });
  }
  const pcVisto = d.pontePulso ? new Date(d.pontePulso).getTime() : 0;
  const pcIdade = pcVisto ? agora - pcVisto : Infinity;
  const pcLigado = pcIdade <= PC_VIVO;
  itens.push({ nome: 'PC do escritório', ok: pcLigado, fala: 'o PC do escritório está desligado', texto: pcLigado ? 'ligado' : 'desligado ou sem sinal ' + minutosTexto(pcIdade) });
  const estado = d.wppEstado;
  const wppIdade = d.wppEm ? agora - new Date(d.wppEm).getTime() : Infinity;
  let wppTexto, wppOk = false, wppFala = '';
  if (!estado || wppIdade > WPP_ESTADO_MAX) { wppTexto = 'desconhecido'; wppFala = 'o WhatsApp não tem estado confirmado'; }
  else if (estado === 'conectado') { wppTexto = 'conectado'; wppOk = true; }
  else { wppTexto = 'desconectado'; wppFala = 'o WhatsApp está desconectado'; }
  itens.push({ nome: 'WhatsApp', ok: wppOk, fala: wppFala, texto: wppTexto });
  const problemas = itens.filter((x) => !x.ok).map((x) => x.fala);
  const frase = problemas.length === 0 ? 'Está tudo certo, Elias.'
    : 'Está quase tudo certo, só que ' + listaFalada(problemas) + '.';
  return { ok: problemas.length === 0, itens: itens.map(({ nome, ok, texto }) => ({ nome, ok, texto })), frase };
}

// Monta o texto falado da manhã ou da noite, e os itens do cartão. Pura: quem chama lê o banco e a internet.
function montarRotina(tipo, d) {
  const cards = [];
  if (tipo === 'noite') {
    const ag = agendaFalada(d.agenda, 1);
    const rn = d.remedios && d.remedios.noite;
    cards.push({ nome: 'Remédio', ok: true, texto: rn ? rn + ', às 22h' : 'Remédio da noite, às 22h' });
    cards.push({ nome: 'Amanhã', ok: ag.ok, texto: ag.curto });
    const despedida = DESPEDIDAS[Number(dataDeHoje().slice(-2)) % DESPEDIDAS.length];
    return {
      tipo,
      fala: falaRemedio(rn, 'noite') + ' ' + ag.texto,
      pergunta: 'Quer que eu deixe o ar no modo dormir e apague a luz do painel?',
      despedida,
      itens: cards,
    };
  }
  // MANHÃ
  const saudacao = 'Bom dia, Elias. Hoje é ' + dataExtensoBr(0) + '.';
  const rm = d.remedios && d.remedios.manha;
  const remedio = falaRemedio(rm, 'manhã');
  const tempo = tempoFalado(d.tempo);
  const ag = agendaFalada(d.agenda, 0);
  const msg = mensagensFaladas(d.wpp);
  const licao = d.licao;
  const verso = d.verso;
  let versoFala = '';
  if (licao) versoFala = frasePonto('Esta semana, a lição é: ' + licao.titulo) + (verso ? ' Versículo áureo: ' + frasePonto(verso.texto) : '');
  else if (verso) versoFala = 'Versículo para hoje: ' + frasePonto(verso.texto);
  const saude = d.saude;
  const partes = [saudacao, remedio, tempo.texto, ag.texto, msg.texto, versoFala, saude.frase];
  const fala = partes.filter(Boolean).join(' ');
  cards.push({ nome: 'Remédio', ok: true, texto: rm ? rm + ', às 6h' : 'Remédio da manhã, às 6h' });
  cards.push({ nome: 'Tempo', ok: tempo.ok, texto: tempo.curto });
  cards.push({ nome: 'Agenda', ok: ag.ok, texto: ag.curto });
  cards.push({ nome: 'Mensagens', ok: msg.ok, texto: msg.curto });
  cards.push({ nome: 'Versículo', ok: !!verso, texto: verso ? (verso.ref || 'da lição da EBD') : 'sem versículo' });
  cards.push({ nome: 'Saúde', ok: saude.ok, texto: saude.ok ? 'tudo certo' : saude.itens.filter((x) => !x.ok).map((x) => x.nome).join(', ') });
  return { tipo, fala, pergunta: null, despedida: null, itens: cards, saude: saude.itens, verso: verso ? verso.cheio : null };
}

// ───────── rotas ─────────
function confere(valor, hash) {
  const v = String(valor || '').trim();
  if (!v) return false;
  const h = crypto.createHash('sha256').update(v).digest('hex');
  try { return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hash)); } catch (e) { return false; }
}

async function lerDadosSaude(c) {
  const apps = await c.query(`select app, dados, visto_em from jarvis_tablet order by app`).then((r) => r.rows).catch(() => []);
  const ponte = await lerLinha(c, 'jarvis_ponte', `select visto_em from jarvis_ponte where id=1`);
  const wpp = await lerLinha(c, 'jarvis_wpp', `select estado, atualizado_em from jarvis_wpp where id=1`);
  return { apps, pontePulso: ponte ? ponte.visto_em : null, wppEstado: wpp ? wpp.estado : null, wppEm: wpp ? wpp.atualizado_em : null };
}
// Nomes dos remédios (privados): jarvis_config ligado à chave do aparelho. Sem banco ou sem nome, devolve vazio.
async function lerRemedios(c) {
  await c.query(`create table if not exists jarvis_config(
    aparelho_hash text not null, nome text not null, valor text not null default '',
    atualizado_em timestamptz default now(), primary key(aparelho_hash, nome))`);
  const r = await c.query(`select nome, valor from jarvis_config where aparelho_hash=$1`, [HASH_TABLET]);
  const m = {}; r.rows.forEach((x) => { m[x.nome] = x.valor; });
  return { manha: m.remedio_manha || '', noite: m.remedio_noite || '' };
}
async function lerCache(c, chave) {
  const r = await lerLinha(c, 'jarvis_rotina', `select dados, atualizado_em from jarvis_rotina where chave='${chave}'`);
  return r ? { dados: r.dados || {}, em: r.atualizado_em } : null;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-jarvis-chave,x-ponte-chave');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(200).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ ok: false }); return; }

  const tablet = confere(req.headers['x-jarvis-chave'], HASH_TABLET);
  const ponte = confere(req.headers['x-ponte-chave'], HASH_PONTE);
  if (!tablet && !ponte) { res.status(401).json({ ok: false, erro: 'não autorizado' }); return; }

  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  const acao = String(b.acao || '');
  let c;
  try {
    c = await conectar();

    if (tablet && acao === 'saude') {
      const d = await lerDadosSaude(c);
      res.status(200).json({ ok: true, ...montarSaude(d) });
      return;
    }

    if (tablet && acao === 'rotina') {
      const tipo = String(b.tipo || '') === 'noite' ? 'noite' : 'manha';
      const host = req.headers.host;
      const [tempo, cat, agendaC, wppC, dados, remedios] = await Promise.all([
        tipo === 'manha' ? tempoDaCidade() : Promise.resolve(null),
        catalogoEbd(host),
        lerCache(c, 'agenda'),
        tipo === 'manha' ? lerCache(c, 'wpp') : Promise.resolve(null),
        lerDadosSaude(c).catch(() => ({ apps: [], pontePulso: null, wppEstado: null, wppEm: null })),
        lerRemedios(c).catch(() => ({ manha: '', noite: '' })),
      ]);
      const agenda = agendaC && idadeMs(agendaC.em) <= VALIDADE.agenda ? { dias: agendaC.dados.dias || [], itens: agendaC.dados.itens || [] } : null;
      const wpp = wppC && idadeMs(wppC.em) <= VALIDADE.wpp ? wppC.dados : null;
      const verso = versiculoDoDia(cat);
      const licao = tipo === 'manha' && [0, 6].includes(new Date(Date.now() - 3 * HORA).getUTCDay()) ? licaoDaSemana(cat) : null;
      const saude = montarSaude(dados);
      const r = montarRotina(tipo, { tempo, agenda, wpp, verso, licao, saude, remedios });
      res.status(200).json({ ok: true, ...r });
      return;
    }

    if (ponte && acao === 'agenda_publicar') {
      const dias = (Array.isArray(b.dias) ? b.dias : []).map(soDia).filter(Boolean).slice(0, 3);
      const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 60).map((x) => ({
        dia: soDia(x && x.dia), hora: soHora(x && x.hora), titulo: sanitizar(x && x.titulo, 80),
      })).filter((x) => x.dia && x.titulo);
      await c.query(`insert into jarvis_rotina(chave,dados,atualizado_em) values('agenda',$1::jsonb,now())
                     on conflict (chave) do update set dados=excluded.dados, atualizado_em=now()`,
        [JSON.stringify({ dias, itens })]);
      res.status(200).json({ ok: true, guardados: itens.length });
      return;
    }

    if (ponte && acao === 'wpp_contagem_publicar') {
      // novas = null quer dizer "não consegui contar" (WhatsApp fora): o tablet não fala nada e avisa no cartão
      const novas = (b.novas === null || b.novas === undefined) ? null : Math.max(0, Math.min(999, parseInt(b.novas, 10) || 0));
      const de = (Array.isArray(b.de) ? b.de : []).map((n) => sanitizar(n, 20).split(' ')[0]).filter(Boolean).slice(0, 5);
      await c.query(`insert into jarvis_rotina(chave,dados,atualizado_em) values('wpp',$1::jsonb,now())
                     on conflict (chave) do update set dados=excluded.dados, atualizado_em=now()`,
        [JSON.stringify({ novas, de })]);
      res.status(200).json({ ok: true });
      return;
    }

    res.status(400).json({ ok: false, erro: 'ação desconhecida' });
  } catch (e) {
    res.status(200).json({ ok: false, erro: sanitizar(e && e.message || e, 160) });
  } finally {
    try { if (c) await c.end(); } catch (e) {}
  }
};

// Exportadas para a bateria de testes (sem banco).
module.exports.montarSaude = montarSaude;
module.exports.montarRotina = montarRotina;
module.exports.versiculoDoDia = versiculoDoDia;
module.exports.DESPEDIDAS = DESPEDIDAS;
