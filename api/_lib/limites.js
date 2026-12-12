// LIMITES DE TENTATIVAS (12/12/2026) — usado por send-otp, verify-otp e cadastros.
//
// • Envio do código: por número 3 a cada 10 min e 10 por dia; por IP 10 a cada 10 min e 30 por dia.
//   Conferido ANTES de chamar o Fonnte. Estourou → 429 e nada sai.
// • Verificação do código: 5 erradas por número (em 15 min) → o número fica bloqueado por 15 min e o
//   código que estava em uso é queimado (um token queimado nunca mais é aceito). Acerto zera o contador.
// • Guardado na tabela seguranca_limites. Telefone e IP entram só como HMAC com OTP_SECRET (nunca em claro).
// • Falha de banco: quem chama deve FALHAR FECHADO (recusar). Este arquivo só lança o erro.
const crypto = require('crypto');

const MSG_VERIF = 'Muitas tentativas erradas. Peça um código novo daqui a alguns minutos.';
const MSG_ENVIO = 'Você já pediu vários códigos. Espere alguns minutos e tente de novo.';
const MAX_ERROS = 5;
const JANELA_ERRO_S = 15 * 60;   // as erradas contam dentro de 15 min
const BLOQUEIO_S = 15 * 60;      // bloqueio do número por 15 min
const QUEIMADO_S = 60 * 60;      // token queimado fica recusado por 1 h (o código já expira em 10 min)

const DDD_BR = new Set('11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99'.split(' '));
// Brasil = DDD válido + 8 dígitos (fixo) ou DDD + 9 + 8 dígitos (celular). Mesma regra de send-otp/cadastros.
function pareceBrasil(d) {
  if (!/^\d+$/.test(d) || (d.length !== 10 && d.length !== 11)) return false;
  if (!DDD_BR.has(d.slice(0, 2))) return false;
  return d.length === 11 ? d[2] === '9' : true;
}
// Mesmo número com ou sem o 55 cai na mesma chave (senão dava para contornar o limite trocando o formato).
function telefoneNorm(d) {
  const x = String(d || '').replace(/\D/g, '');
  return pareceBrasil(x) ? '55' + x : x;
}

function hmac(tipo, valor) {
  const secret = process.env.OTP_SECRET;
  if (!secret) throw new Error('OTP_SECRET ausente');
  return crypto.createHmac('sha256', secret).update(tipo + ':' + String(valor)).digest('hex');
}

let _pronto = false, _limpezaEm = 0;
async function garantirTabela(c) {
  if (_pronto) return;
  await c.query(`create table if not exists seguranca_limites(
    chave text not null, janela text not null, contagem int not null default 0,
    expira timestamptz not null, primary key(chave, janela))`);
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
// Atômico: um único insert ... on conflict do update.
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
// Devolve true se pode mandar o código (já contou a tentativa); false se estourou algum limite.
async function podeEnviar(c, telefone, ip) {
  await preparar(c);
  const ht = 'env-tel:' + hmac('tel', telefoneNorm(telefone));
  const hi = 'env-ip:' + hmac('ip', String(ip || 'desconhecido'));
  const regras = [
    [ht, '10min', 600, 3],
    [ht, 'dia', 86400, 10],
    [hi, '10min', 600, 10],
    [hi, 'dia', 86400, 30],
  ];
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

// true se o número está bloqueado OU se este token já foi queimado.
async function verifBloqueado(c, telefone, token) {
  await preparar(c);
  const r = await c.query(
    `select 1 from seguranca_limites
      where expira > now() and ((chave = $1 and janela = 'verif') or (chave = $2 and janela = 'queimado'))
      limit 1`,
    [chaveBloq(telefone), chaveTok(token)]);
  return r.rows.length > 0;
}

// Registra uma errada. Na 5ª: bloqueia o número por 15 min, zera o contador e queima o token.
// Devolve true se acabou de bloquear.
async function verifErrou(c, telefone, token) {
  await preparar(c);
  const n = await contar(c, chaveErro(telefone), 'verif', JANELA_ERRO_S);
  if (n < MAX_ERROS) return false;
  await c.query(
    `insert into seguranca_limites(chave, janela, contagem, expira)
       values($1, 'verif', 1, now() + make_interval(secs => $2::double precision))
     on conflict(chave, janela) do update set expira = excluded.expira`,
    [chaveBloq(telefone), BLOQUEIO_S]);
  await c.query(`delete from seguranca_limites where chave = $1 and janela = 'verif'`, [chaveErro(telefone)]);
  await c.query(
    `insert into seguranca_limites(chave, janela, contagem, expira)
       values($1, 'queimado', 1, now() + make_interval(secs => $2::double precision))
     on conflict(chave, janela) do update set expira = excluded.expira`,
    [chaveTok(token), QUEIMADO_S]);
  return true;
}

// Acerto: zera as erradas deste número.
async function verifAcertou(c, telefone) {
  await preparar(c);
  await c.query(`delete from seguranca_limites where chave = $1 and janela = 'verif'`, [chaveErro(telefone)]);
}

module.exports = {
  MSG_VERIF, MSG_ENVIO, telefoneNorm, podeEnviar, verifBloqueado, verifErrou, verifAcertou,
};
