'use strict';

/**
 * ============================================================================
 *  ASSINATURAS — INTEGRAÇÃO COM GOOGLE PLAY BILLING (A IMPLEMENTAR)
 * ============================================================================
 *
 * Modelo comercial aprovado (desenho de 2026-12-19, híbrido de 2026-12-21):
 * - Plano gratuito: 5 análises por dia (ver lib/usage.js) no modelo
 *   HÍBRIDO — a primeira análise de ativo distinto do dia (a "degustação")
 *   vem COMPLETA; da 2ª à 5ª, o conteúdo é PARCIAL (preço, nota com
 *   justificativa curta, resumo em 30 segundos, indicadores principais e
 *   pontos resumidos); e anúncios leves (slots AdMob — ver server.js).
 * - Plano pago (Bolsavê Pro): assinatura vendida DENTRO do app Android
 *   pela Play Store (Google Play Billing), com 7 dias de teste grátis
 *   configurados na oferta da assinatura no Google Play Console.
 * - Preços: R$ 9,90/mês para os 500 primeiros assinantes (preço de
 *   fundador, travado enquanto a assinatura estiver ativa) e
 *   R$ 19,90/mês (preço cheio) depois disso. No Play Console isso NÃO é
 *   oferta introdutória (que expira em até 52 cobranças): é um plano base
 *   mensal único nascendo a R$ 9,90; ao bater os 500, o preço do plano
 *   base sobe para R$ 19,90 só para compras novas e os fundadores ficam
 *   na coorte legada a R$ 9,90 (nunca migrar essa coorte).
 * - Benefícios do Pro: análises ilimitadas, conteúdo completo (o que
 *   faria a nota mudar, detalhes completos da nota, painel completo de
 *   FIIs), comparador de 2 ativos e NENHUM anúncio.
 * - Quem decide o que cada plano recebe é o SERVIDOR: lib/gating.js
 *   recorta a análise conforme isSubscriber() daqui, e a rota
 *   /api/compare recusa não-assinantes. O cliente nunca é a fonte da
 *   verdade do plano.
 *
 * Como a integração deve funcionar quando o app Android (TWA) for publicado:
 *
 * 1. No app Android (TWA), a compra usa a Digital Goods API
 *    (window.getDigitalGoodsService('https://play.google.com/billing')) e a
 *    Payment Request API com o SKU da assinatura criado no Play Console.
 *    O teste grátis de 7 dias é uma "oferta" (offer) da assinatura base no
 *    Play Console — quem concede o trial é a própria Play Store.
 *
 * 2. Após a compra, o cliente envia ao servidor o `purchaseToken` recebido.
 *    O servidor DEVE validar esse token na Google Play Developer API:
 *      GET https://androidpublisher.googleapis.com/androidpublisher/v3/
 *          applications/{GOOGLE_PLAY_PACKAGE_NAME}/purchases/
 *          subscriptionsv2/tokens/{purchaseToken}
 *    autenticado com a conta de serviço (GOOGLE_PLAY_SERVICE_ACCOUNT_JSON).
 *    Só considere assinante quem tiver subscriptionState ativo
 *    (SUBSCRIPTION_STATE_ACTIVE ou em período de carência) e lineItems com
 *    expiryTime no futuro. Depois, confirme (acknowledge) a compra.
 *
 * 3. Vincule a assinatura ao usuário/dispositivo (hoje: X-Device-Id; no
 *    futuro: conta do usuário) e guarde o estado num banco de dados.
 *    Revalide periodicamente e também via Real-time Developer Notifications
 *    (RTDN/Pub/Sub) para cancelamentos, falhas de cobrança e fim do trial.
 *
 * ENQUANTO A INTEGRAÇÃO NÃO EXISTE:
 * - isSubscriber() retorna sempre false (ninguém é assinante).
 * - O endpoint POST /api/subscription/verify responde 501 com
 *   { type: 'play_billing_not_configured' }.
 * - NÃO libere o plano pago por atalhos no cliente: a fonte da verdade é
 *   sempre esta verificação no servidor.
 * ============================================================================
 */

const PACKAGE_NAME = process.env.GOOGLE_PLAY_PACKAGE_NAME || '';
const SERVICE_ACCOUNT_JSON = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON || '';

function playBillingConfigured() {
  return Boolean(PACKAGE_NAME && SERVICE_ACCOUNT_JSON);
}

/**
 * Diz se a identidade (usuário/dispositivo) tem assinatura ativa.
 * TODO(Play Billing): consultar o banco de assinaturas validadas via
 * Google Play Developer API (ver cabeçalho deste arquivo).
 */
async function isSubscriber(_identity) {
  if (!playBillingConfigured()) return false;
  // TODO(Play Billing): implementar a consulta real aqui.
  return false;
}

/**
 * Verifica um purchaseToken enviado pelo app Android.
 * TODO(Play Billing): chamar purchases.subscriptionsv2.get, validar o
 * estado, salvar a assinatura vinculada à identidade e acknowledge.
 */
async function verifyPurchase(_identity, _purchaseToken) {
  if (!playBillingConfigured()) {
    const err = new Error(
      'Verificação de assinatura ainda não configurada (Google Play Billing).'
    );
    err.type = 'play_billing_not_configured';
    err.status = 501;
    throw err;
  }
  // TODO(Play Billing): implementar a verificação real aqui.
  const err = new Error('Verificação de assinatura não implementada.');
  err.type = 'play_billing_not_configured';
  err.status = 501;
  throw err;
}

module.exports = { isSubscriber, verifyPurchase, playBillingConfigured };
