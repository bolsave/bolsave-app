'use strict';

/**
 * Carteira DETALHADA de FIIs — composição oficial declarada à CVM.
 *
 * Fontes (brapi Pro, API v2 — o plano já assinado inclui estas rotas):
 * - GET {BRAPI_BASE_URL}/v2/fii/properties?symbols=TICKER
 *     Imóveis físicos do informe trimestral da CVM: endereço, área,
 *     classe, unidades, vacância e inadimplência POR IMÓVEL e a
 *     participação de cada um na receita do fundo, com um `summary`
 *     (quantidade, área total, vacância ponderada do fundo).
 * - GET {BRAPI_BASE_URL}/v2/fii/portfolio?symbols=TICKER
 *     Composição da carteira do informe trimestral da CVM:
 *     `allocations` por classe de ativo (imóveis, CRIs, LCIs, caixa,
 *     cotas de outros FIIs...), `financialAssets` (nos fundos de papel,
 *     os CRIs com emissor e valor), `fundHoldings` (nos fundos de
 *     fundos, as cotas de outros FIIs), `properties` (mesma lista da
 *     rota de imóveis), `lands`, `rights` e o `summary` com os totais.
 * - GET {BRAPI_BASE_URL}/v2/fii/indicators?symbols=TICKER
 *     Indicadores atuais do fundo (fetchFiiIndicators): P/VP
 *     (`priceToNav`), dividend yield de 12 meses (`dividendYield12m`,
 *     fração decimal), valor patrimonial por cota (`navPerShare`),
 *     patrimônio líquido (`equity`), ativo total (`totalAssets`),
 *     cotistas (`totalInvestors`), cotas emitidas (`sharesOutstanding`),
 *     tipo (`segmentType`) e segmento de atuação (`segmentoAtuacao`).
 *     É a fonte que CONFIRMA que um ativo é FII quando a cotação não
 *     traz nenhum campo próprio de fundo (caso real: CPTS11, cuja
 *     cotação só denuncia o fundo pelo setor "Fundos Imobiliários").
 *
 * Regras de confiança (as mesmas do restante do pacote):
 * - A chave viaja SÓ no cabeçalho Authorization — nunca na URL.
 * - TRAVA ANTI-BUG também aqui: só aproveitamos a resposta se o item
 *   devolvido tiver `symbol` EXATAMENTE igual ao pedido. Símbolo
 *   divergente, resposta vazia ou erro de rede/HTTP significam apenas
 *   "sem detalhe" (retornamos null ou o que a outra rota entregou) —
 *   NUNCA quebramos a análise principal por causa do detalhe.
 * - Campo ausente/null na fonte continua ausente/null aqui (o front
 *   exibe "não informado pela fonte"). Ausência NUNCA vira zero:
 *   repare que a própria fonte entrega `value: null` para a classe
 *   "imóveis" em `allocations` (imóvel não tem valor declarado no
 *   informe) — o percentual dessa classe é null, não 0%.
 * - Taxas da fonte (vacância, inadimplência, participação na receita)
 *   são FRAÇÕES decimais (0,0543 = 5,43%); convertemos para % na
 *   normalização.
 *
 * O bloco normalizado (`fiiPortfolio`) faz parte do PAINEL COMPLETO de
 * FIIs: fica no cache junto da análise integral e lib/gating.js o
 * remove (null) nas respostas parciais do plano gratuito.
 */

const { fmtNum, fmtPct, fmtMoney, isNum } = require('./score');

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// Teto defensivo por lista (há fundos com 100+ CRIs; o informe real do
// MXRF11, por exemplo, traz 112 ativos financeiros).
const MAX_ITEMS = 200;

/**
 * Rótulos em linguagem simples para as classes de ativo do informe.
 * Classe desconhecida NÃO ganha tradução inventada: devolvemos o
 * código bruto da fonte.
 */
const ASSET_CLASS_LABELS = {
  cri: 'CRIs (recebíveis imobiliários)',
  lci: 'LCIs (letras de crédito imobiliário)',
  cra: 'CRAs (recebíveis do agronegócio)',
  lca: 'LCAs (letras de crédito do agronegócio)',
  real_estate: 'Imóveis',
  real_estate_company: 'Participações em empresas imobiliárias',
  fii: 'Cotas de outros FIIs',
  fund_share: 'Cotas de fundos de investimento',
  land: 'Terrenos',
  lands: 'Terrenos',
  rights: 'Direitos',
  cash: 'Caixa e equivalentes',
  receivables: 'Recebíveis',
  public_bonds: 'Títulos públicos',
  private_bonds: 'Títulos privados',
};

function assetClassLabel(assetClass) {
  if (typeof assetClass !== 'string' || !assetClass.trim()) return null;
  return ASSET_CLASS_LABELS[assetClass] || assetClass;
}

/** Fração decimal da fonte (0,0543) -> percentual (5,43). null fica null. */
function fracToPct(frac) {
  return isNum(frac) ? frac * 100 : null;
}

function pctDisplay(pct) {
  return isNum(pct) ? fmtPct(pct) : null;
}

/** '2026-09-30' -> 'set/2026'. Qualquer outro formato -> null. */
function refDisplay(referenceDate) {
  if (typeof referenceDate !== 'string') return null;
  const m = referenceDate.trim().match(/^(\d{4})-(\d{1,2})/);
  if (!m) return null;
  const month = parseInt(m[2], 10);
  if (month < 1 || month > 12) return null;
  return `${MONTHS_SHORT[month - 1]}/${m[1]}`;
}

/**
 * Busca UMA rota v2 e devolve o item do fundo pedido — ou null.
 * Nunca lança: qualquer falha (rede, HTTP, JSON, símbolo divergente,
 * lista vazia) vira null, ou seja, "esta rota não entregou detalhe".
 * Uma falha de transporte (rede/timeout/HTTP) ganha UMA nova tentativa
 * após uma pausa curta — a fonte oscila às vezes, e o detalhe é um
 * recurso central do painel completo. Resposta válida sem o fundo
 * (lista vazia ou símbolo divergente) NÃO é retentada: é definitiva.
 */
async function fetchFiiRoute(url, ticker, token, timeoutMs) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 600));

    let res;
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      continue; // falha de transporte: tenta de novo (uma vez)
    }
    if (!res || !res.ok) continue;

    const data = await res.json().catch(() => null);
    const list = data && Array.isArray(data.fiis) ? data.fiis : null;
    if (!list || list.length === 0) return null;

    // TRAVA ANTI-BUG: só o item de símbolo EXATAMENTE igual ao pedido.
    const entry = list.find(
      (f) => f && (f.symbol || '').toString().toUpperCase().trim() === ticker
    );
    return entry || null;
  }
  return null;
}

function normAllocations(entry) {
  const allocs = Array.isArray(entry.allocations) ? entry.allocations : [];
  // A base dos percentuais é a soma dos valores declarados das classes
  // (confere com summary.declaredValue na fonte). Classes sem valor
  // (ex.: imóveis) ficam com percentual null — nunca 0%.
  const total = allocs.reduce((sum, a) => sum + (a && isNum(a.value) ? a.value : 0), 0);
  return allocs
    .filter((a) => a && typeof a === 'object')
    .map((a) => {
      const value = isNum(a.value) ? a.value : null;
      const pct = value != null && total > 0 ? (value / total) * 100 : null;
      return {
        assetClass: typeof a.assetClass === 'string' ? a.assetClass : null,
        label: assetClassLabel(a.assetClass),
        count: isNum(a.count) ? a.count : null,
        value,
        valueDisplay: value != null ? fmtMoney(value) : null,
        pct,
        pctDisplay: pctDisplay(pct),
      };
    });
}

function normProperty(p) {
  const vacancy = fracToPct(p.vacancyRate);
  const delinquency = fracToPct(p.delinquencyRate);
  const revenueShare = fracToPct(p.revenueShare);
  return {
    name: typeof p.name === 'string' && p.name.trim() ? p.name : null,
    address: typeof p.address === 'string' && p.address.trim() ? p.address : null,
    propertyClass: typeof p.propertyClass === 'string' && p.propertyClass.trim() ? p.propertyClass : null,
    area: isNum(p.area) ? p.area : null,
    areaDisplay: isNum(p.area) ? `${fmtNum(p.area)} m²` : null,
    unitCount: isNum(p.unitCount) ? p.unitCount : null,
    vacancy,
    vacancyDisplay: pctDisplay(vacancy),
    delinquency,
    delinquencyDisplay: pctDisplay(delinquency),
    revenueShare,
    revenueShareDisplay: pctDisplay(revenueShare),
  };
}

function normProperties(list) {
  const items = (Array.isArray(list) ? list : [])
    .filter((p) => p && typeof p === 'object')
    .map(normProperty);
  // Maior participação na receita primeiro; sem dado vai para o fim.
  items.sort((a, b) => (b.revenueShare ?? -1) - (a.revenueShare ?? -1));
  return items.slice(0, MAX_ITEMS);
}

function normFinancialAsset(a, baseValue) {
  const value = isNum(a.value) ? a.value : null;
  const pct = value != null && isNum(baseValue) && baseValue > 0 ? (value / baseValue) * 100 : null;
  const name =
    (typeof a.name === 'string' && a.name.trim() && a.name) ||
    (typeof a.issuer === 'string' && a.issuer.trim() && a.issuer) ||
    null;
  return {
    assetClass: typeof a.assetClass === 'string' ? a.assetClass : null,
    label: assetClassLabel(a.assetClass),
    name,
    issuer: typeof a.issuer === 'string' && a.issuer.trim() ? a.issuer : null,
    value,
    valueDisplay: value != null ? fmtMoney(value) : null,
    pct,
    pctDisplay: pctDisplay(pct),
    maturityDate: typeof a.maturityDate === 'string' && a.maturityDate.trim() ? a.maturityDate : null,
  };
}

function normAssetList(list, baseValue) {
  const items = (Array.isArray(list) ? list : [])
    .filter((a) => a && typeof a === 'object')
    .map((a) => normFinancialAsset(a, baseValue));
  items.sort((x, y) => (y.value ?? -1) - (x.value ?? -1));
  return items.slice(0, MAX_ITEMS);
}

/** Terrenos/direitos: o informe pode variar — normalização genérica e honesta. */
function normGenericList(list, baseValue) {
  return normAssetList(list, baseValue);
}

/**
 * Busca a carteira detalhada do FII nas duas rotas v2 e devolve o bloco
 * normalizado — ou null quando nenhuma das rotas entrega o fundo pedido.
 *
 * Além do detalhe, esta busca é a ETAPA 4 da classificação de fundos
 * em server.js: a cobertura da carteira é MAIOR que a da rota de
 * indicadores — há fundos (a maioria dos FIAGROs e até FIIs comuns
 * como o BTCI11) que o /v2/fii/indicators não devolve, mas cujo
 * informe da CVM existe aqui. Carteira com totalItems > 0 confirma
 * que o ativo é um fundo; server.js reaproveita este mesmo resultado
 * no payload, sem buscar a carteira duas vezes.
 *
 * @param {string} ticker  símbolo já validado pela análise principal
 * @param {object} opts    { baseUrl, token, timeoutMs? }
 */
async function fetchFiiPortfolio(ticker, opts) {
  const baseUrl = (opts.baseUrl || '').replace(/\/$/, '');
  const token = opts.token || '';
  const timeoutMs = opts.timeoutMs || 15000;
  const qs = `symbols=${encodeURIComponent(ticker)}`;

  const [propsEntry, portfolioEntry] = await Promise.all([
    fetchFiiRoute(`${baseUrl}/v2/fii/properties?${qs}&sortBy=revenueShare&sortOrder=desc`, ticker, token, timeoutMs),
    fetchFiiRoute(`${baseUrl}/v2/fii/portfolio?${qs}`, ticker, token, timeoutMs),
  ]);

  if (!propsEntry && !portfolioEntry) return null;

  const summary = (portfolioEntry && portfolioEntry.summary) || {};
  const declaredValue = isNum(summary.declaredValue) ? summary.declaredValue : null;

  const allocations = portfolioEntry ? normAllocations(portfolioEntry) : [];
  // Base dos percentuais dos itens: o total declarado; sem ele, a soma
  // das alocações com valor.
  const allocTotal = allocations.reduce((s, a) => s + (a.value || 0), 0);
  const baseValue = declaredValue != null && declaredValue > 0 ? declaredValue : allocTotal > 0 ? allocTotal : null;

  // Imóveis: a rota dedicada (/properties) é a fonte preferencial; se ela
  // falhar ou divergir, usamos a lista que vem dentro da carteira.
  const rawProperties =
    propsEntry && Array.isArray(propsEntry.properties) && propsEntry.properties.length > 0
      ? propsEntry.properties
      : portfolioEntry && Array.isArray(portfolioEntry.properties)
        ? portfolioEntry.properties
        : [];
  const properties = normProperties(rawProperties);

  const financialAssets = portfolioEntry ? normAssetList(portfolioEntry.financialAssets, baseValue) : [];

  // Fundos investidos (FoF): fora os que já viessem repetidos em
  // financialAssets (mesmo identificador), para não listar duas vezes.
  let fundHoldings = [];
  if (portfolioEntry && Array.isArray(portfolioEntry.fundHoldings)) {
    const seen = new Set(
      (Array.isArray(portfolioEntry.financialAssets) ? portfolioEntry.financialAssets : [])
        .map((a) => a && a.identifier)
        .filter(Boolean)
    );
    fundHoldings = normAssetList(
      portfolioEntry.fundHoldings.filter((a) => !(a && a.identifier && seen.has(a.identifier))),
      baseValue
    );
  }

  const lands = portfolioEntry ? normGenericList(portfolioEntry.lands, baseValue) : [];
  const rights = portfolioEntry ? normGenericList(portfolioEntry.rights, baseValue) : [];

  const referenceDate =
    (portfolioEntry && typeof portfolioEntry.referenceDate === 'string' && portfolioEntry.referenceDate) ||
    (propsEntry && typeof propsEntry.referenceDate === 'string' && propsEntry.referenceDate) ||
    null;

  const propsSummary = (propsEntry && propsEntry.summary) || (summary && summary.properties) || null;

  // Vacância consolidada do fundo (ponderada, do summary da rota de
  // imóveis ou do bloco de imóveis da carteira), já em %. Serve para
  // preencher o indicador de vacância da análise quando a COTAÇÃO não
  // o traz — ausência continua null, nunca zero.
  const summaryVacancy = fracToPct(propsSummary && propsSummary.vacancyRate);

  return {
    referenceDate,
    referenceDisplay: refDisplay(referenceDate),
    source: 'brapi.dev · informe trimestral da CVM',
    totalItems: isNum(summary.totalItems) ? summary.totalItems : null,
    declaredValue,
    declaredValueDisplay: declaredValue != null ? fmtMoney(declaredValue) : null,
    summaryVacancy,
    summaryVacancyDisplay: pctDisplay(summaryVacancy),
    propertiesCount: propsSummary && isNum(propsSummary.count) ? propsSummary.count : properties.length || null,
    totalArea: propsSummary && isNum(propsSummary.totalArea) ? propsSummary.totalArea : null,
    totalAreaDisplay:
      propsSummary && isNum(propsSummary.totalArea) ? `${fmtNum(propsSummary.totalArea)} m²` : null,
    allocations,
    properties,
    financialAssets,
    fundHoldings,
    lands,
    rights,
  };
}

/**
 * Busca os INDICADORES atuais do FII na rota v2 e devolve o bloco
 * normalizado — ou null quando a rota não entrega o fundo pedido.
 *
 * Papel na análise (server.js): CONFIRMAR a classificação de FII e
 * preencher os indicadores próprios do fundo que a cotação não trouxe.
 * Há FIIs cuja cotação não carrega NENHUM campo de fundo (caso real:
 * CPTS11) — sem esta rota, eles seriam tratados como ação, com a nota
 * calculada pelos critérios errados e o painel da carteira vazio.
 *
 * Mesmas regras de confiança das demais rotas: chave só no cabeçalho,
 * trava anti-bug de símbolo exato (via fetchFiiRoute), nunca lança —
 * qualquer falha vira null e a análise segue com o que a cotação deu.
 *
 * Campos numéricos ausentes na fonte voltam null. O dividend yield de
 * 12 meses vem como FRAÇÃO decimal (0,101 = 10,1%) e é convertido
 * para percentual (`dy`), como as demais taxas deste módulo.
 *
 * @param {string} ticker  símbolo já validado pela análise principal
 * @param {object} opts    { baseUrl, token, timeoutMs? }
 */
async function fetchFiiIndicators(ticker, opts) {
  const baseUrl = (opts.baseUrl || '').replace(/\/$/, '');
  const token = opts.token || '';
  const timeoutMs = opts.timeoutMs || 15000;
  const qs = `symbols=${encodeURIComponent(ticker)}`;

  const entry = await fetchFiiRoute(`${baseUrl}/v2/fii/indicators?${qs}`, ticker, token, timeoutMs);
  if (!entry) return null;

  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return {
    pvp: isNum(entry.priceToNav) ? entry.priceToNav : null,
    dy: fracToPct(entry.dividendYield12m),
    navPerShare: isNum(entry.navPerShare) ? entry.navPerShare : null,
    equity: isNum(entry.equity) ? entry.equity : null,
    totalAssets: isNum(entry.totalAssets) ? entry.totalAssets : null,
    totalInvestors: isNum(entry.totalInvestors) ? entry.totalInvestors : null,
    sharesOutstanding: isNum(entry.sharesOutstanding) ? entry.sharesOutstanding : null,
    segmentType: str(entry.segmentType),
    segmentArea: str(entry.segmentoAtuacao),
    asOfDate: str(entry.asOfDate),
  };
}

module.exports = { fetchFiiPortfolio, fetchFiiIndicators, assetClassLabel };
