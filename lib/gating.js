'use strict';

/**
 * Recorte de conteúdo por plano (freemium) — APLICADO NO SERVIDOR.
 *
 * O servidor é a fonte da verdade do que é Premium: a análise completa é
 * montada e guardada no cache SEMPRE completa, e este módulo produz, por
 * requisição, a cópia que o cliente pode ver conforme o plano de quem pede
 * (assinante ou não, segundo lib/subscription.js). Nunca confie no cliente
 * para esconder conteúdo pago — o que é pago simplesmente NÃO é enviado
 * (ou vai apenas com o marcador `locked: true`, sem os dados).
 *
 * Modelo HÍBRIDO aprovado (2026-12-21), sobre o desenho de 2026-12-19:
 *
 * GRÁTIS (5 análises/dia por ativo distinto — ver lib/usage.js):
 * - a PRIMEIRA análise de ativo distinto do dia é a DEGUSTAÇÃO: vem
 *   COMPLETA, igual à do assinante (applyPlanGating com { tasting: true }
 *   devolve o payload integral, com plan 'free' e tasting: true);
 * - da 2ª à 5ª análise do dia, o conteúdo é PARCIAL:
 *   - preço, nota com justificativa curta (score.summary) e cobertura;
 *   - "Resumo em 30 segundos";
 *   - indicadores principais;
 *   - pontos a favor/contra/atenção RESUMIDOS (no máximo 2/2/1 itens);
 *   - anúncios leves (slots AdMob — ver server.js /api/config).
 * - da 6ª em diante, a rota responde paywall (nem chega neste módulo).
 *
 * PREMIUM (assinatura):
 * - análises ilimitadas;
 * - "O que faria a nota mudar" (score.whatMoves);
 * - detalhes completos da nota (critérios com pontos + listas completas);
 * - painel completo de FIIs (fiiPanel: carteira, tipo, fontes/datas e
 *   campos avançados) — incluindo a CARTEIRA DETALHADA do fundo
 *   (fiiPortfolio: composição do informe trimestral da CVM, com
 *   alocação por classe, imóveis, CRIs e fundos investidos);
 * - comparador de 2 ativos (a rota /api/compare recusa não-assinantes);
 * - sem anúncios.
 *
 * No plano gratuito, os indicadores de FII que pertencem ao painel
 * completo (ativos na carteira e tipo de fundo) também saem da lista de
 * indicadores principais — eles fazem parte do bloco bloqueado.
 */

// Quantos itens de cada lista o plano gratuito recebe (versão resumida).
const FREE_PROS = 2;
const FREE_CONS = 2;
const FREE_WARNINGS = 1;

// Indicadores que, em FIIs, pertencem ao painel completo (Premium).
const FII_PANEL_INDICATORS = [
  'assetsCount',
  'fundType',
  'navPerShare',
  'equity',
  'totalInvestors',
  'consistency',
];

/**
 * Aplica o recorte do plano sobre uma cópia profunda do payload completo.
 * O payload original (o que fica no cache) NUNCA é mutado.
 *
 * @param {object} payload   análise completa (a que fica no cache)
 * @param {boolean} subscriber  assinante Premium (lib/subscription.js)
 * @param {object} [options]
 * @param {boolean} [options.tasting]  true quando este ativo é a
 *   DEGUSTAÇÃO do dia deste visitante gratuito (o primeiro distinto —
 *   ver lib/usage.js): nesse caso o payload vai INTEGRAL, sem recorte.
 *
 * Retorna o payload com:
 * - plan: 'free' | 'pro'
 * - tasting: true somente na degustação do dia (plano free completo);
 *   false nas demais respostas
 * - locked: { whatMoves, scoreDetails, fiiPanel, fiiPortfolio, compare }
 *   (só no free parcial; no Pro e na degustação, locked é null)
 * - no free parcial: score.whatMoves = null, score.criteria = [],
 *   score.detailsLocked = true, listas cortadas, fiiPanel = { locked: true }
 *   e fiiPortfolio = null (a carteira detalhada NÃO é enviada)
 */
function applyPlanGating(payload, subscriber, options = {}) {
  const out = structuredClone(payload);

  if (subscriber) {
    out.plan = 'pro';
    out.locked = null;
    out.tasting = false;
    return out;
  }

  if (options.tasting) {
    // Degustação diária do plano gratuito: conteúdo COMPLETO, sem recorte.
    out.plan = 'free';
    out.locked = null;
    out.tasting = true;
    return out;
  }

  out.plan = 'free';
  out.tasting = false;
  out.locked = {
    whatMoves: true,
    scoreDetails: true,
    fiiPanel: Boolean(out.isFii),
    fiiPortfolio: Boolean(out.isFii),
    compare: true,
  };

  if (out.score) {
    out.score.whatMoves = null;
    out.score.criteria = [];
    out.score.detailsLocked = true;
    if (Array.isArray(out.score.pros)) out.score.pros = out.score.pros.slice(0, FREE_PROS);
    if (Array.isArray(out.score.cons)) out.score.cons = out.score.cons.slice(0, FREE_CONS);
    if (Array.isArray(out.score.warnings)) out.score.warnings = out.score.warnings.slice(0, FREE_WARNINGS);
  }

  if (out.isFii) {
    // Painel completo vira só o marcador de bloqueio — sem nenhum dado.
    out.fiiPanel = { locked: true };
    // Carteira detalhada faz parte do painel completo: não é enviada.
    out.fiiPortfolio = null;
    // E os campos do painel saem também da lista de indicadores.
    if (Array.isArray(out.indicators)) {
      out.indicators = out.indicators.filter((i) => !FII_PANEL_INDICATORS.includes(i.key));
    }
  }

  return out;
}

module.exports = { applyPlanGating, FREE_PROS, FREE_CONS, FREE_WARNINGS };
