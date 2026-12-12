// ═══════════════════════════════════════════════════════════════════════════════
// INTERRUPTOR DA COBRANÇA DO RADAR (12/12/2026).
// Pedido do Elias: "a questão do pix quero que remova pra pessoa usar sem ter
// limites enquanto a gente terminar tudo, não podemos cobrar".
//
// COBRANCA_ATIVA = 'true' (variável da Vercel) liga a cobrança como era:
// PIX pelo Asaas, trava dos 30 dias e liberação pelo webhook.
// Qualquer outro valor, OU a variável ausente, deixa a cobrança DESLIGADA:
// ninguém é bloqueado por pagamento, plano ou vencimento.
//
// Este interruptor cuida SÓ de cobrança. Segurança (login, PIN, crachá do
// aparelho, painel do admin, conteúdo particular) e lições travadas por data
// NÃO passam por aqui.
//
// Lido a cada chamada (não fica em cache), então basta mudar a variável na
// Vercel e refazer o deploy para religar ou desligar.
// ═══════════════════════════════════════════════════════════════════════════════
function cobrancaAtiva() {
  return process.env.COBRANCA_ATIVA === 'true';
}

module.exports = { cobrancaAtiva };
