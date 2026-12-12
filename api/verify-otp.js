// Runtime Node (e não mais edge) para poder conferir os limites de tentativas no Postgres (api/_lib/limites.js).
const crypto = require('crypto');
const { Client } = require('pg');
const LIM = require('./_lib/limites.js');

function hmacSign(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

// comparação de tempo constante (não vaza, pela demora, quantos caracteres batem)
function iguaisTempoConstante(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

module.exports = async (req, res) => {
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') { res.status(200).end(); return; }
  if (req.method !== 'POST') { res.status(405).send('Method not allowed'); return; }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (!body || typeof body !== 'object') { res.status(400).send('Bad request'); return; }

  const { token, code } = body;

  if (!token || !code) {
    res.status(400).json({ error: 'Dados incompletos' });
    return;
  }

  const tok = String(token);
  const dotIdx = tok.indexOf('.');
  if (dotIdx < 0) {
    res.status(400).json({ error: 'Token inválido' });
    return;
  }

  const payloadB64 = tok.slice(0, dotIdx);
  const givenSig = tok.slice(dotIdx + 1);

  let payload;
  try { payload = JSON.parse(Buffer.from(payloadB64, 'base64').toString('utf8')); } catch (e) {
    res.status(400).json({ error: 'Token corrompido' });
    return;
  }
  if (!payload || typeof payload !== 'object') {
    res.status(400).json({ error: 'Token corrompido' });
    return;
  }

  // Check expiry
  if (typeof payload.exp !== 'number' || Date.now() > payload.exp) {
    res.status(400).json({ error: 'Código expirado. Solicite um novo.' });
    return;
  }

  // Verify signature — sem segredo fraco de reserva (ver send-otp.js)
  const secret = process.env.OTP_SECRET;
  if (!secret) { res.status(503).json({ error: 'verificação indisponível' }); return; }
  const expectedSig = hmacSign(payloadB64, secret);
  if (!iguaisTempoConstante(givenSig, expectedSig)) {
    res.status(400).json({ error: 'Token inválido' });
    return;
  }

  // Tokens antigos traziam o código em texto (campo `code`), sem `ch`. Recusa:
  // expiram em 10 min de qualquer jeito, e o código deles já pode ter sido lido.
  if (typeof payload.ch !== 'string' || !payload.phone) {
    res.status(400).json({ error: 'Código expirado. Solicite um novo.' });
    return;
  }

  // LIMITE DE TENTATIVAS (12/12/2026): 5 erradas por número em 15 min → bloqueio de 15 min e o token
  // em uso é queimado. Se o banco falhar, recusa (falha fechada).
  const cs = (process.env.RADAR_DB_DATABASE_URL || process.env.RADAR_DB);
  if (!cs) { res.status(503).json({ error: 'verificação indisponível, tente de novo em instantes' }); return; }
  const c = new Client({ connectionString: cs, ssl: { rejectUnauthorized: false } });
  try {
    await c.connect();
    // CONTA A TENTATIVA ANTES DE COMPARAR (atômico). Acima do limite: 429 sem comparar nada.
    const t = await LIM.iniciarTentativa(c, payload.phone, tok);
    if (!t.permitido) { res.status(429).json({ error: LIM.MSG_VERIF }); return; }

    // Check code: recalcula o ch com o código digitado e compara em tempo constante
    const esperadoCh = hmacSign(String(payload.phone) + ':' + String(code).trim() + ':' + payload.exp, secret);
    if (iguaisTempoConstante(payload.ch, esperadoCh)) {
      await LIM.acertou(c, payload.phone);
      const uid = 'u_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      res.status(200).json({ ok: true, uid });
      return;
    }

    const bloqueou = await LIM.errouTentativa(c, payload.phone, tok, t.n);
    if (bloqueou) { res.status(429).json({ error: LIM.MSG_VERIF }); return; }
    res.status(400).json({ error: 'Código incorreto. Tente novamente.' });
  } catch (e) {
    console.error('limites de verificação indisponíveis:', e.message);
    res.status(503).json({ error: 'verificação indisponível, tente de novo em instantes' });
  } finally {
    try { await c.end(); } catch (_) {}
  }
};
