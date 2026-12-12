// Runtime Node (e não mais edge) para poder conferir os limites de envio no Postgres (api/_lib/limites.js).
const crypto = require('crypto');
const { Client } = require('pg');
const LIM = require('./_lib/limites.js');

function hmacSign(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

// DDDs que existem no Brasil
const DDD_BR = new Set('11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99'.split(' '));
// Brasil sem o código do país: DDD válido + 8 dígitos (fixo) ou DDD + 9 + 8 dígitos (celular).
function pareceBrasil(d) {
  if (!/^\d+$/.test(d) || (d.length !== 10 && d.length !== 11)) return false;
  if (!DDD_BR.has(d.slice(0, 2))) return false;
  return d.length === 11 ? d[2] === '9' : true;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// IP do cliente: primeiro IP do x-forwarded-for (a Vercel põe o IP real ali).
function ipDe(req) {
  const h = req.headers || {};
  return String(h['x-forwarded-for'] || h['x-real-ip'] || (req.socket && req.socket.remoteAddress) || 'desconhecido')
    .split(',')[0].trim().slice(0, 64);
}

module.exports = async (req, res) => {
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') { res.status(200).end(); return; }
  if (req.method !== 'POST') { res.status(405).send('Method not allowed'); return; }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (!body || typeof body !== 'object') { res.status(400).send('Bad request'); return; }

  const { phone, nome } = body;
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  // `intl:true` = o app sabe que o número é de fora (a pessoa escolheu o país na lista ou digitou +).
  const intl = body.intl === true;

  // 8 a 15 dígitos — o mesmo que o app aceita, pra não barrar quem é de fora do
  // Brasil (Angola +244, Portugal +351...).
  if (!cleanPhone || cleanPhone.length < 8 || cleanPhone.length > 15) {
    res.status(400).json({ error: 'Número de WhatsApp inválido' });
    return;
  }
  // Pra ENTREGAR pelo Fonnte precisa do código do país. Só é Brasil quem TEM FORMATO de número
  // brasileiro (DDD válido e, com 11 dígitos, o 9 do celular). Se o app avisou que é de fora (intl),
  // nunca mexe no número.
  const alvoFonnte = (!intl && pareceBrasil(cleanPhone)) ? '55' + cleanPhone : cleanPhone;

  // SEM segredo fraco de reserva: sem OTP_SECRET forte, recusa.
  const secret = process.env.OTP_SECRET;
  if (!secret) { res.status(503).json({ error: 'verificação indisponível' }); return; }

  // LIMITES DE ENVIO (12/12/2026): conferido ANTES de chamar o Fonnte. Se o banco falhar, recusa
  // (falha fechada) para não virar spam.
  const cs = (process.env.RADAR_DB_DATABASE_URL || process.env.RADAR_DB);
  if (!cs) { res.status(503).json({ error: 'verificação indisponível, tente de novo em instantes' }); return; }
  const c = new Client({ connectionString: cs, ssl: { rejectUnauthorized: false } });
  try {
    await c.connect();
    const pode = await LIM.podeEnviar(c, cleanPhone, ipDe(req));
    if (!pode) { res.status(429).json({ error: LIM.MSG_ENVIO }); return; }
  } catch (e) {
    console.error('limites de envio indisponíveis:', e.message);
    res.status(503).json({ error: 'verificação indisponível, tente de novo em instantes' });
    return;
  } finally {
    try { await c.end(); } catch (_) {}
  }

  // Generate 6-digit OTP
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const exp = Date.now() + 10 * 60 * 1000; // 10 min

  // O CÓDIGO NÃO VAI NO TOKEN. O token leva só um "ch" = HMAC(OTP_SECRET, phone:code:exp).
  // Quem não tem o segredo não consegue montar nem testar códigos; a verificação recalcula o ch
  // com o código digitado.
  const ch = hmacSign(cleanPhone + ':' + code + ':' + exp, secret);
  // Token: base64(payload) + '.' + hmac(payload)
  const payloadB64 = Buffer.from(JSON.stringify({ phone: cleanPhone, exp, ch }), 'utf8').toString('base64');
  const sig = hmacSign(payloadB64, secret);
  const token = payloadB64 + '.' + sig;

  // Send via Fonnte WhatsApp API (setup: fonnte.com — connect your number → get token → set FONNTE_TOKEN env var)
  const FONNTE_TOKEN = process.env.FONNTE_TOKEN;
  if (FONNTE_TOKEN) {
    const saudacao = nome ? `, ${nome.split(' ')[0]}` : '';
    const msg = `🎯 *RADAR ATUAL — EBD*\n\nOlá${saudacao}! Seu código de verificação é:\n\n*${code}*\n\nVálido por 10 minutos.`;
    // Se o Fonnte diz que falhou, o app avisa na hora. Só conta como falha quando o Fonnte
    // responde erro de verdade (HTTP ruim ou status:false); resposta de formato desconhecido
    // continua valendo como enviada, pra não barrar quem está recebendo normal.
    let entregue = true;
    let motivo = '';   // razão devolvida pelo Fonnte (só aparece na resposta quando o pedido traz diag:true)
    try {
      const fr = await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        // O FONNTE NÃO LÊ CORPO EM JSON: ele espera formulário (form-urlencoded).
        // countryCode=0: o número já vai completo, com o código do país; sem isso o Fonnte pode
        // tentar "corrigir" o prefixo pelo país padrão dele.
        headers: { 'Authorization': FONNTE_TOKEN },
        body: new URLSearchParams({ target: alvoFonnte, message: msg, typing: 'false', delay: '1', countryCode: '0' })
      });
      const fj = await fr.json().catch(() => ({}));
      if (!fr.ok || (fj && (fj.status === false || fj.status === 'false'))) {
        entregue = false;
        motivo = String((fj && (fj.reason || fj.detail || fj.message)) || ('HTTP ' + fr.status)).slice(0, 160);
        console.error('Fonnte recusou o envio:', JSON.stringify(fj || {}).slice(0, 200));
      }
    } catch (e) {
      entregue = false;
      motivo = 'erro de rede: ' + String(e.message).slice(0, 100);
      console.error('Fonnte error:', e.message);
    }
    if (!entregue) {
      res.status(502).json({
        error: 'Não consegui entregar o código nesse WhatsApp. Confira o número — se for de fora do Brasil, escolha o país na lista — e tente de novo.',
        ...(body.diag === true ? { motivo } : {}),
      });
      return;
    }
  } else if (process.env.NODE_ENV !== 'production') {
    // DEV: sem FONNTE_TOKEN o código não sai de lugar nenhum. Só registra no log
    // fora de produção — em produção o código nunca vai para o log.
    console.log(`[DEV OTP] ${cleanPhone} → ${code}`);
  }

  res.status(200).json({ ok: true, token });
};
