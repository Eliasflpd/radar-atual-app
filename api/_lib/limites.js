// LIMITES DE TENTATIVAS (12/12/2026) — usado por send-otp, verify-otp e cadastros.
//
// • Envio do código: por número 3 a cada 10 min e 10 por dia; por IP 60 a cada 10 min (só pega abuso;
//   sem limite diário, porque igreja inteira pode sair do mesmo Wi-Fi/4G com CGNAT). Conferido ANTES
//   do Fonnte. Sem IP confiável (cabeçalho ausente) NÃO há limite por IP.
// • IP: só o cabeçalho x-vercel-forwarded-for, que a Vercel define (x-forwarded-for pode ser forjado
//   por quem chama; ver docs da Vercel "Request headers").
// • Verificação: a tentativa é CONTADA ANTES de comparar o código (um único insert ... on conflict
//   returning). Contagem > 5 → 429 sem comparar. Na 5ª errada: bloqueio do número por 15 min e o
//   token em uso fica queimado. Acerto zera o contador.
// • Só conta tentativa com assinatura de token válida (senão qualquer um bloquearia um número
//   só mandando lixo). Trade-off: quem tem um token válido do número da vítima (precisa ter pedido
//   o código, o que manda WhatsApp para a vítima e tem limite de 3 por 10 min) consegue travar aquele
//   número por 15 min.
// • Telefone e IP entram só como HMAC com OTP_SECRET. Telefone: tira zeros à esquerda (0 / 00) e
//   põe 55 em número brasileiro, para que 011..., 0011..., 11... e 5511... contem igual.
// • Falha de banco: quem chama recusa (falha fechada).
const crypto = require('crypto');

const MSG_VERIF = 'Muitas tentativas erradas. Peça um código novo daqui a alguns minutos.';
const MSG_ENVIO = 'Você já pediu vários códigos. Espere alguns minutos e tente de novo.';
const MAX_ERROS = 5;
const JANELA_ERRO_S = 15 * 60;   // as tentativas contam dentro de 15 min
const BLOQUEIO_S = 15 * 60;      // bloqueio do número por 15 min
const QUEIMADO_S = 60 * 60;      // token queimado fica recusado por 1 h (o código já expira em 10 min)
const MAX_IP_10MIN = 60;         // só pega abuso

const DDD_BR = new Set('11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99'.split(' '));
// Brasil = DDD válido + 8 dígitos (fixo) ou DDD + 9 + 8 dígitos (celular).
function pareceBrasil(d) {
  if (!/^\d+$/.test(d) || (d.length !== 10 && d.length !== 11)) return false;
  if (!DDD_BR.has(d.slice(0, 2))) return false;
  return d.length === 11 ? d[2] === '9' : true;
}
// Chave do número: sem zeros à esquerda; número brasileiro sempre com 55.
function telefoneNorm(d) {
  const x = String(d || '').replace(/\D/g, '').replace(/^0+/, '');
  return pareceBrasil(x) ? '55' + x : x;
}

// IP confiável do cliente, ou null (sem IP não há limite por IP).
function ipDoCliente(req) {
  const h = (req && req.headers) || {};
  const v = h['x-vercel-forwarded-for'];
  if (!v) return null;
  const ip = String(v).split(',')[0].trim().slice(0, 64);
  return ip || null;
}

function segredo() {
  const s = process.env.OTP_SECRET;
  if (!s) throw new Error('OTP_SECRET ausente');
  return s;
}
function hmac(tipo, valor) {
  return crypto.createHmac('sha256', segredo()).update(tipo + ':' + String(valor)).digest('hex');
}

// Assinatura do token (a mesma de send-otp) e número do token = número informado.
function tokenAssinado(token, telefone) {
  try {
    const tok = String(token || '');
    const i = tok.indexOf('.');
    if (i < 0) return false;
    const pb = tok.slice(0, i), sig = tok.slice(i + 1);
    const esp = crypto.createHmac('sha256', segredo()).update(pb).digest('hex');
    const a = Buffer.from(sig), b = Buffer.from(esp);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    const p = JSON.parse(Buffer.from(pb, 'base64').toString('utf8'));
    return !!p && p.phone !== undefined && telefoneNorm(p.phone) === telefoneNorm(telefone);
  } catch (_) { return false; }
}

let _pronto = false, _limpezaEm = 0;
async function garantirTabela(c) {
  if (_pronto) return;
  try {
    await c.query(`create table if not exists seguranca_limites(
      chave text not null, janela text not null, contagem int not null default 0,
      expira timestamptz not null, primary key(chave, janela))`);
  } catch (e) {
    // Duas requisições criando a tabela ao mesmo tempo: a segunda cai em duplicidade. Ignora.
    if (!['23505', '42P07'].includes(e && e.code)) throw e;
  }
  _pronto = true;
}
// Limpeza das linhas já vencidas, no máximo a cada 10 min por instância.
async function limpar(c) {
  if (Date.now() - _limpezaEm < 10 * 60e3) return;
  _limpezaEm = Date.now();
  try { await c.query('delete from seguranca_limites where expira < now()'); } catch (_) {}
}
async function preparar(c) {
  await garantirTabela(c);
  await limpar(c);
}

// Soma 1 na janela (fixa: começa na 1ª tentativa e dura `segundos`). Devolve a contagem atual.
// Atômico: um único insert ... on conflict do update ... returning.
async function contar(c, chave, janela, segundos) {
  const r = await c.query(
    `insert into seguranca_limites(chave, janela, contagem, expira)
       values($1, $2, 1, now() + make_interval(secs => $3::double precision))
     on conflict(chave, janela) do update set
       contagem = case when seguranca_limites.expira <= now() then 1 else seguranca_limites.contagem + 1 end,
       expira = case when seguranca_limites.expira <= now()
                     then now() + make_interval(secs => $3::double precision)
                     else seguranca_limites.expira end
     returning contagem`,
    [chave, janela, segundos]);
  return Number(r.rows[0].contagem);
}

// ───── ENVIO ─────
// true = pode mandar o código (já contou); false = estourou algum limite.
async function podeEnviar(c, telefone, ip) {
  await preparar(c);
  const ht = 'env-tel:' + hmac('tel', telefoneNorm(telefone));
  const regras = [
    [ht, '10min', 600, 3],
    [ht, 'dia', 86400, 10],
  ];
  if (ip) regras.push(['env-ip:' + hmac('ip', ip), '10min', 600, MAX_IP_10MIN]);
  for (const [chave, janela, seg, max] of regras) {
    const n = await contar(c, chave, janela, seg);
    if (n > max) return false;
  }
  return true;
}

// ───── VERIFICAÇÃO ─────
const chaveErro = (tel) => 'erro:' + hmac('tel', telefoneNorm(tel));
const chaveBloq = (tel) => 'bloq:' + hmac('tel', telefoneNorm(tel));
const chaveTok = (tok) => 'tok:' + hmac('token', String(tok));

// ANTES de comparar: conta a tentativa de forma atômica. Devolve {permitido, n}.
// permitido=false → responder 429 SEM comparar o código.
// Ordem: CONTA primeiro (cada tentativa recebe um n único); depois vê se há bloqueio/token queimado.
// Assim só as tentativas com n em 1..5 podem comparar, mesmo numa rajada paralela.
async function iniciarTentativa(c, telefone, token) {
  await preparar(c);
  const n = await contar(c, chaveErro(telefone), 'verif', JANELA_ERRO_S);
  if (n > MAX_ERROS) return { permitido: false, n };
  const bl = await c.query(
    `select 1 from seguranca_limites
      where expira > now() and ((chave = $1 and janela = 'verif') or (chave = $2 and janela = 'queimado'))
      limit 1`,
    [chaveBloq(telefone), chaveTok(token)]);
  if (bl.rows.length) return { permitido: false, n };
  return { permitido: true, n };
}

// Chamado depois de uma comparação errada, com o n que iniciarTentativa devolveu.
// Na 5ª: bloqueia o número e queima o token. O contador NÃO é apagado (apagar deixaria uma corrida reabrir a janela).
// Devolve true se bloqueou agora.
async function errouTentativa(c, telefone, token, n) {
  if (n < MAX_ERROS) return false;
  await c.query(
    `insert into seguranca_limites(chave, janela, contagem, expira)
       values($1, 'verif', 1, now() + make_interval(secs => $2::double precision))
     on conflict(chave, janela) do update set expira = excluded.expira`,
    [chaveBloq(telefone), BLOQUEIO_S]);
  await c.query(
    `insert into seguranca_limites(chave, janela, contagem, expira)
       values($1, 'queimado', 1, now() + make_interval(secs => $2::double precision))
     on conflict(chave, janela) do update set expira = excluded.expira`,
    [chaveTok(token), QUEIMADO_S]);
  return true;
}

// Acerto: zera as tentativas deste número.
async function acertou(c, telefone) {
  await preparar(c);
  await c.query(`delete from seguranca_limites where chave = $1 and janela = 'verif'`, [chaveErro(telefone)]);
}

module.exports = {
  MSG_VERIF, MSG_ENVIO, MAX_ERROS, MAX_IP_10MIN,
  telefoneNorm, ipDoCliente, tokenAssinado,
  podeEnviar, iniciarTentativa, errouTentativa, acertou,
  // usados também por api/_lib/fotos-pastor.js (contador genérico por chave e janela)
  preparar, contar,
};
