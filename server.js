'use strict';

/**
 * Bolsavê — servidor.
 *
 * - Serve o front-end estático de ./public
 * - GET  /                           -> página institucional (public/index.html)
 * - GET  /app                        -> o aplicativo (public/app.html + app.js)
 * - GET  /privacidade.html           -> política de privacidade
 * - GET  /api/analyze?ticker=PETR4   -> análise fundamentalista (brapi via servidor)
 * - GET  /api/compare?a=PETR4&b=VALE3 -> comparador de 2 ativos (SÓ Premium)
 * - GET  /api/usage                  -> uso do plano gratuito do dispositivo
 * - GET  /api/config                 -> config pública do front (slots de anúncio)
 * - GET  /api/subscription/status    -> estado da assinatura (Play Billing: stub)
 * - POST /api/subscription/verify    -> verificação de compra (Play Billing: stub)
 *
 * RECORTE POR PLANO: o servidor é a fonte da verdade do que é Premium.
 * A análise completa fica no cache; quem não é assinante recebe a cópia
 * recortada por lib/gating.js (sem "o que faria a nota mudar", sem os
 * detalhes completos da nota e sem o painel completo de FIIs) — o conteúdo
 * pago não é apenas escondido no cliente, ele não é enviado.
 *
 * MODELO HÍBRIDO (2026-12-21): a primeira análise de ativo distinto do dia
 * do visitante gratuito é a DEGUSTAÇÃO — entregue completa, sem recorte.
 * lib/usage.js registra qual foi esse ativo; da 2ª à 5ª vale o recorte
 * parcial, da 6ª em diante paywall. Revisitar o ativo da degustação no
 * mesmo dia continua entregando a análise completa.
 *
 * ACESSO DO PROPRIETÁRIO: se a variável OWNER_UNLOCK_CODE estiver
 * definida, o aparelho que enviar esse código no cabeçalho X-Owner-Code
 * é tratado como assinante (Premium) por isPremium() — sem consumir a
 * cota gratuita. Sem a variável, o cabeçalho é ignorado. O código nunca
 * aparece em respostas nem em logs. Ver lib/subscription.js.
 *
 * A chave da brapi fica SOMENTE aqui, na variável de ambiente BRAPI_TOKEN,
 * e viaja apenas no cabeçalho Authorization: Bearer — nunca na URL e nunca
 * é enviada ao cliente.
 *
 * TRAVA ANTI-BUG: a resposta só é montada se o símbolo devolvido pela brapi
 * for EXATAMENTE o pedido e houver preço válido. Sem chave configurada, a
 * API responde o erro tipado "server_not_configured". Nunca exibimos dados
 * de outro ativo no lugar do pedido.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const { scoreStock, scoreFii, fmtNum, fmtPct, fmtMoney, fmtPrice, isNum } = require('./lib/score');
const { fetchFiiPortfolio, fetchFiiIndicators } = require('./lib/fii-detail');
const usage = require('./lib/usage');
const subscription = require('./lib/subscription');
const { applyPlanGating } = require('./lib/gating');

const PORT = parseInt(process.env.PORT || '3000', 10);
const BRAPI_TOKEN = (process.env.BRAPI_TOKEN || '').trim();
const BRAPI_BASE_URL = (process.env.BRAPI_BASE_URL || 'https://brapi.dev/api').replace(/\/$/, '');
const CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutos
const PUBLIC_DIR = path.join(__dirname, 'public');

/* ------------------------- anúncios (AdMob) ----------------------------- */
/*
 * Anúncios LEVES, só no plano gratuito (Premium é sem anúncios):
 * um banner no rodapé da tela de busca e um banner ao final da análise.
 * NADA de intersticial.
 *
 * Nesta fase os slots ficam DESLIGADOS por padrão (ADMOB_ENABLED != 'true')
 * e o front não renderiza nada — nenhum placeholder visível. Quando ligados,
 * o front cria os contêineres vazios marcados com data-ad-unit; o
 * preenchimento real acontece na versão Android/TWA (AdMob nativo no
 * wrapper) — ver a seção de anúncios no README.
 */
const ADS_ENABLED = /^(1|true|yes)$/i.test((process.env.ADMOB_ENABLED || '').trim());
const ADS_SLOTS = {
  search: (process.env.ADMOB_SLOT_SEARCH || '').trim(),
  result: (process.env.ADMOB_SLOT_RESULT || '').trim(),
};

/* --------------------------------- cache -------------------------------- */

/*
 * VERSIONAMENTO do cache: a chave leva um namespace com versão
 * (ANALYSIS_CACHE_NS). Ao subir uma correção que muda o FORMATO ou a
 * CLASSIFICAÇÃO do payload (ex.: a correção de 2026-12-21 que passou a
 * classificar o CPTS11 como FII), incremente a versão — os payloads
 * antigos ficam órfãos sob o namespace velho e são abandonados NA HORA,
 * sem esperar o TTL de 20 minutos expirar.
 */
const ANALYSIS_CACHE_NS = 'bolsave-analysis:v7';

const cache = new Map(); // `${ANALYSIS_CACHE_NS}:${ticker}` -> { at, payload }

function cacheKey(ticker) {
  return `${ANALYSIS_CACHE_NS}:${ticker}`;
}

function cacheGet(ticker) {
  const key = cacheKey(ticker);
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.payload;
}

function cacheSet(ticker, payload) {
  cache.set(cacheKey(ticker), { at: Date.now(), payload });
}

/* ------------------------------ erros tipados ---------------------------- */

function apiError(type, message, status) {
  const err = new Error(message);
  err.type = type;
  err.status = status;
  return err;
}

/* ------------------------------- identidade ------------------------------ */

/** Identidade do usuário/dispositivo para o contador freemium. */
function identityOf(req) {
  const deviceId = (req.headers['x-device-id'] || '').toString().trim();
  if (deviceId && deviceId.length <= 128) return `device:${deviceId}`;
  // Sem device id, usa IP (precisão menor, mas mantém a regra funcionando).
  return `ip:${req.socket.remoteAddress || 'unknown'}`;
}

/** Código de acesso do proprietário enviado pelo aparelho, se houver. */
function ownerCodeOf(req) {
  return (req.headers['x-owner-code'] || '').toString();
}

/**
 * Este visitante recebe o plano Premium? Sim em dois casos, decididos
 * AQUI no servidor: (1) é o PROPRIETÁRIO — o cabeçalho X-Owner-Code
 * confere com a variável OWNER_UNLOCK_CODE (ver lib/subscription.js;
 * sem a variável, o cabeçalho é ignorado); ou (2) é assinante pelo
 * Google Play Billing (lib/subscription.js). Nos dois casos vale o
 * MESMO caminho de gating — não há um segundo sistema de planos.
 */
async function isPremium(req, identity) {
  if (subscription.isOwnerCode(ownerCodeOf(req))) return true;
  return subscription.isSubscriber(identity);
}

/* --------------------------------- brapi --------------------------------- */

async function fetchBrapiQuote(ticker) {
  const url =
    `${BRAPI_BASE_URL}/quote/${encodeURIComponent(ticker)}` +
    `?fundamental=true&dividends=true` +
    `&modules=summaryProfile,defaultKeyStatistics,financialData,balanceSheetHistory`;

  let res;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${BRAPI_TOKEN}` },
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    throw apiError('upstream_unreachable', 'Não foi possível falar com a fonte de dados agora. Tente de novo em instantes.', 502);
  }

  if (res.status === 401 || res.status === 403) {
    throw apiError('upstream_unauthorized', 'A fonte de dados recusou a chave do servidor. Avise o suporte do Bolsavê.', 502);
  }
  if (res.status === 404) {
    throw apiError('not_found', `Não encontrei o ativo ${ticker} na fonte de dados. Confira o código e tente de novo.`, 404);
  }
  if (!res.ok) {
    throw apiError('upstream_error', 'A fonte de dados retornou um erro inesperado. Tente de novo em instantes.', 502);
  }

  const data = await res.json().catch(() => null);
  const result = data && Array.isArray(data.results) ? data.results[0] : null;
  if (!result) {
    throw apiError('not_found', `Não encontrei o ativo ${ticker} na fonte de dados. Confira o código e tente de novo.`, 404);
  }
  return result;
}

/* ----------------------------- normalização ------------------------------ */

function pickNum(...values) {
  for (const v of values) {
    if (isNum(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  }
  return null;
}

function deepFind(obj, keys, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 4) return null;
  for (const key of keys) {
    if (isNum(obj[key])) return obj[key];
  }
  for (const value of Object.values(obj)) {
    const found = deepFind(value, keys, depth + 1);
    if (isNum(found)) return found;
  }
  return null;
}

function toPct(fractionOrPct) {
  // brapi costuma entregar frações (0.15 = 15%) em financialData.
  if (!isNum(fractionOrPct)) return null;
  return Math.abs(fractionOrPct) <= 2 ? fractionOrPct * 100 : fractionOrPct;
}

function normalize(ticker, r) {
  const ks = r.defaultKeyStatistics || {};
  const fin = r.financialData || {};
  const profile = r.summaryProfile || r.assetProfile || {};

  const price = pickNum(r.regularMarketPrice);
  const changePercent = pickNum(r.regularMarketChangePercent);
  const name = r.longName || r.shortName || ticker;
  const sector = profile.sector || profile.industry || null;
  const description = profile.longBusinessSummary || null;

  // Dívida/PL da brapi pode vir "em centenas" (ex.: 85.3 = 0,85x).
  let debtToEquity = pickNum(fin.debtToEquity, ks.debtToEquity);
  if (isNum(debtToEquity) && debtToEquity > 10) debtToEquity = debtToEquity / 100;

  // Dividend yield: primeiro os campos diretos da cotação. Sem eles,
  // estimamos a partir dos dividendos pagos nos últimos 12 meses —
  // estimativa marcada com dyFromDividends, porque o indicador OFICIAL
  // da rota v2 de FIIs (dividendYield12m) tem prioridade sobre ela na
  // mesclagem de analyze() (mas NUNCA sobre o campo direto da cotação).
  let dy = toPct(pickNum(ks.dividendYield, fin.dividendYield, r.dividendYield));
  let dyFromDividends = false;
  // Consistência dos rendimentos (informativa, não entra na nota):
  // quantos pagamentos o ativo fez nos últimos 12 meses.
  let consistencyPayments = null;
  if (Array.isArray(r.dividendsData && r.dividendsData.cashDividends)) {
    const oneYearAgo = Date.now() - 365 * 24 * 3600 * 1000;
    const recent = r.dividendsData.cashDividends.filter(
      (d) => new Date(d.paymentDate || d.approvedOn).getTime() > oneYearAgo
    );
    if (recent.length > 0) consistencyPayments = recent.length;
    if (!isNum(dy)) {
      const total = recent.reduce((sum, d) => sum + (Number(d.rate) || 0), 0);
      if (total > 0 && isNum(price) && price > 0) {
        dy = (total / price) * 100;
        dyFromDividends = true;
      }
    }
  }

  // Liquidez (volume financeiro diário, em R$). CAMINHO PRIMÁRIO,
  // inalterado: os campos de volume médio da cotação
  // (averageDailyVolume10Day/3Month, no topo do resultado) ou um
  // campo de liquidez em reais onde a fonte o aninhe. Quem já tem
  // liquidez por aqui produz EXATAMENTE o mesmo valor de antes —
  // o fallback abaixo só roda quando este caminho resulta null.
  let liquidity = pickNum(
    r.averageDailyVolume10Day,
    r.averageDailyVolume3Month,
    deepFind(r, ['liquidity', 'averageDailyLiquidity'])
  );
  if (!isNum(liquidity)) {
    // ETAPA 5 — fallback de liquidez (correção de 2026-12-21, medida
    // nos payloads reais de produção): os 53 fundos classificados
    // pelas etapas 3–4 (BTCI11, VGIA11, RURA11 e demais FIAGROs e
    // fundos de papel) NÃO trazem NENHUM dos campos do caminho
    // primário na cotação — a nota deles ficava suprimida com
    // cobertura 2/5 (só P/VP + DY), embora negociem todo dia. A
    // cotação da brapi NÃO traz campo de volume financeiro em
    // reais: o único volume é `regularMarketVolume`, em COTAS
    // negociadas no dia (a fonte espelha os campos de cotação do
    // Yahoo Finance). Se algum dia a fonte passar a entregar o
    // volume financeiro em reais, ele tem PRIORIDADE sobre o
    // cálculo (financialVolume / regularMarketFinancialVolume /
    // volumeFinanceiro, onde estiverem aninhados); sem ele, o
    // último recurso é derivar o volume financeiro do dia: cotas
    // negociadas × preço atual. Volume ausente ou ZERO não vira
    // liquidez (ausência nunca vira número): o indicador segue
    // null e a cobertura decide a nota honestamente.
    const financialVolume = deepFind(r, ['financialVolume', 'regularMarketFinancialVolume', 'volumeFinanceiro']);
    if (isNum(financialVolume) && financialVolume > 0) {
      liquidity = financialVolume;
    } else {
      const tradedUnits = pickNum(r.regularMarketVolume);
      if (isNum(tradedUnits) && tradedUnits > 0 && isNum(price) && price > 0) {
        liquidity = tradedUnits * price;
      }
    }
  }

  const indicators = {
    pl: pickNum(r.priceEarnings, ks.forwardPE, ks.trailingPE),
    roe: toPct(pickNum(fin.returnOnEquity)),
    dy,
    pvp: pickNum(r.priceToBook, ks.priceToBook),
    netMargin: toPct(pickNum(fin.profitMargins)),
    debtToEquity,
    // Campos específicos de FII (só existem quando a fonte os entrega):
    vacancy: toPct(deepFind(r, ['vacancyRate', 'vacancy', 'vacancia'])),
    defaultRate: toPct(deepFind(r, ['defaultRate', 'inadimplencia', 'delinquencyRate'])),
    leverage: toPct(deepFind(r, ['leverage', 'alavancagem', 'debtRatio'])),
    liquidity,
    fundType: deepFindStr(r, ['fundType', 'fundCategory', 'segment']),
    assetsCount: pickNum(deepFind(r, ['assetsCount', 'numberOfAssets', 'propertiesCount'])),
    // Preenchidos depois, na mesclagem com a rota v2 de indicadores de
    // FII (analyze): a cotação não traz estes campos.
    navPerShare: null,
    equity: null,
    totalInvestors: null,
    consistencyPayments,
  };

  // Classificação de FII — ETAPA 1 (só a cotação): é FII se a cotação
  // entregar algum dado próprio de fundo. ISTO NÃO BASTA: há FIIs cuja
  // cotação não traz NENHUM desses campos (caso real: CPTS11, fundo de
  // fundos — os dados dele vivem nas rotas v2). As ETAPAS 2, 3 e 4, em
  // analyze(), usam o sinal do setor ("Fundos Imobiliários"), a sonda
  // pelo perfil do ticker (sufixo 11), a confirmação/indicadores da
  // rota /v2/fii/indicators e a sonda pela carteira do informe da CVM
  // (/v2/fii/portfolio). Esgotadas as sondas, a ETAPA 6 usa o nome
  // oficial do fundo na própria cotação (fundNameSignal).
  const isFii =
    indicators.fundType != null ||
    isNum(indicators.vacancy) ||
    isNum(indicators.defaultRate) ||
    isNum(indicators.assetsCount);

  // Fonte/data dos dados do fundo (relatório gerencial), quando a fonte dá.
  const fundSource = isFii ? fundSourceText(r) : null;

  return { price, changePercent, name, sector, description, indicators, isFii, fundSource, dyFromDividends };
}

function deepFindStr(obj, keys, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 4) return null;
  for (const key of keys) {
    if (typeof obj[key] === 'string' && obj[key].trim()) return obj[key];
  }
  for (const value of Object.values(obj)) {
    const found = deepFindStr(value, keys, depth + 1);
    if (found) return found;
  }
  return null;
}

/** Como deepFind, mas devolve o valor bruto (string ou número), sem filtrar. */
function deepFindRaw(obj, keys, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 5) return null;
  for (const key of keys) {
    const v = obj[key];
    if ((typeof v === 'string' && v.trim()) || isNum(v)) return v;
  }
  for (const value of Object.values(obj)) {
    const found = deepFindRaw(value, keys, depth + 1);
    if (found != null) return found;
  }
  return null;
}

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/**
 * Tenta descobrir a data do relatório gerencial do fundo na resposta da
 * fonte (campos como reportDate / referenceDate / updatedAt). Devolve um
 * rótulo legível — "relatório gerencial de out/2026" — ou null quando a
 * fonte não informa data nenhuma. NUNCA inventamos uma data.
 */
function findReportLabel(raw) {
  const v = deepFindRaw(raw, [
    'reportDate', 'lastReportDate', 'referenceDate', 'reportMonth',
    'managerReportDate', 'updatedAt', 'lastUpdate',
  ]);
  if (v == null) return null;

  let date = null;
  if (isNum(v)) {
    // Epoch em segundos ou milissegundos.
    date = new Date(v > 1e12 ? v : v * 1000);
  } else if (typeof v === 'string') {
    const s = v.trim();
    const ym = s.match(/^(\d{4})[-/](\d{1,2})/); // 2026-10 ou 2026/10
    if (ym) {
      const month = parseInt(ym[2], 10);
      if (month >= 1 && month <= 12) return `relatório gerencial de ${MONTHS_SHORT[month - 1]}/${ym[1]}`;
    }
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (date && !Number.isNaN(date.getTime())) {
    return `relatório gerencial de ${MONTHS_SHORT[date.getMonth()]}/${date.getFullYear()}`;
  }
  return null;
}

/**
 * Texto de fonte exibido ao lado de cada dado próprio do fundo.
 * Com data do relatório: "brapi.dev · relatório gerencial de out/2026".
 * Sem data: só a fonte — não inventamos data.
 */
function fundSourceText(raw) {
  const label = findReportLabel(raw);
  return label ? `brapi.dev · ${label}` : 'brapi.dev';
}

/* --------------------- classificação/mesclagem de FII -------------------- */

const FII_SEGMENT_LABELS = {
  tijolo: 'Tijolo',
  papel: 'Papel',
  fof: 'Fundo de fundos',
  hibrido: 'Híbrido',
  'híbrido': 'Híbrido',
};

/** Rótulo do tipo de fundo a partir da rota v2 (segmentType + atuação). */
function fiiTypeFromIndicators(fiiInd) {
  if (!fiiInd.segmentType) return null;
  const label = FII_SEGMENT_LABELS[fiiInd.segmentType.trim().toLowerCase()] || fiiInd.segmentType.trim();
  if (fiiInd.segmentArea && !label.toLowerCase().includes(fiiInd.segmentArea.toLowerCase())) {
    return `${label} — ${fiiInd.segmentArea}`;
  }
  return label;
}

/**
 * ETAPA 6 da classificação — o sinal do NOME OFICIAL do fundo, lido do
 * longName/shortName do resultado bruto da cotação. O nome registral
 * de um fundo negociado em bolsa é regulado pela CVM e contém a forma
 * do fundo: "Fundo de Investimento Imobiliário", "Fiagro" (ou a forma
 * completa, "Fundo de Investimento nas Cadeias Produtivas
 * Agroindustriais") ou o token "FII". Devolve { type } quando o nome
 * denuncia um fundo — type 'Fiagro' quando o nome é inequivocamente
 * de FIAGRO, null nos demais casos (tipo nunca inventado) — ou null
 * quando o nome NÃO denuncia fundo nenhum.
 *
 * ETAPA 6.1 (ajuste de 2026-12-21, medido em produção): os fundos
 * novos, pela Resolução CVM 175, trocam o "Fundo" pela "Classe" no
 * nome registral — "Classe de Investimento Imobiliário", "Classe de
 * Investimento nas/em Cadeias Produtivas Agroindustriais", "Classe
 * Fiagro", "Classe de Investimento Fiagro". Foi o caso real do
 * MAGM11, cujo nome oficial é "MAG Multiestrategia CLASSE De
 * Investimento Imobiliario Responsabilidade Limitada": sem "Fundo",
 * sem o token "FII" — a etapa 6 original não o reconhecia. As formas
 * de "Classe" entram com o MESMO rigor das de "Fundo" (expressões
 * completas, sem acento/caixa). E o que NÃO é FII/FIAGRO segue fora:
 * "Classe de Investimento em Direitos Creditórios" é FIDC (outro
 * regime, fora de escopo) e nenhuma expressão acima casa com ela;
 * "Classe de Índice" é ETF, idem "Fundo de Índice".
 *
 * Segurança contra falso positivo: só casam as expressões registrais
 * COMPLETAS ou tokens DELIMITADOS (\b), nunca substring solta. Por
 * isso "Fundo de Índice" (BOVA11 e demais ETFs) não classifica — não
 * é nenhuma das expressões — e uma incorporadora com "Imobiliária"
 * no nome social também não: falta o "Fundo de Investimento ..." e
 * falta o token. A comparação ignora acentos e caixa (a fonte ora
 * entrega "Imobiliário", ora "Imobiliario"). O FIAGRO é testado
 * ANTES do imobiliário porque o nome dele pode conter os dois
 * ("...Fiagro Imobiliário") — e o tipo certo é Fiagro.
 */
function fundNameSignal(raw) {
  const names = [raw.longName, raw.shortName]
    .filter((v) => typeof v === 'string' && v.trim())
    .join(' ');
  if (!names) return null;
  const norm = names
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (
    /\bfiagro\b/.test(norm) ||
    norm.includes('fundo de investimento nas cadeias produtivas agroindustriais') ||
    norm.includes('classe de investimento nas cadeias produtivas agroindustriais') ||
    norm.includes('classe de investimento em cadeias produtivas agroindustriais') ||
    norm.includes('classe de investimento fiagro') ||
    norm.includes('classe fiagro')
  ) {
    return { type: 'Fiagro' };
  }
  if (
    norm.includes('fundo de investimento imobiliario') ||
    norm.includes('classe de investimento imobiliario') ||
    /\bfii\b/.test(norm)
  ) {
    return { type: null };
  }
  return null;
}

/**
 * Mescla os indicadores da rota /v2/fii/indicators no conjunto vindo da
 * cotação, SEM duplicar e SEM sobrescrever o que a cotação já trouxe —
 * a cotação continua a fonte primária, então os fundos que já eram
 * classificados e pontuados pela cotação não mudam de comportamento.
 * Única exceção: o dividend yield ESTIMADO a partir dos dividendos
 * pagos (dyFromDividends) perde para o dividendYield12m oficial da
 * rota v2. O que nem assim vier continua null ("não informado pela
 * fonte") — ex.: a vacância de um fundo de fundos pode legitimamente
 * faltar; a cobertura e o teto da nota tratam disso.
 */
function mergeFiiIndicators(ind, fiiInd, dyFromDividends) {
  if (!isNum(ind.pvp) && isNum(fiiInd.pvp)) ind.pvp = fiiInd.pvp;
  if (isNum(fiiInd.dy) && (!isNum(ind.dy) || dyFromDividends)) ind.dy = fiiInd.dy;
  if (!isNum(ind.leverage) && isNum(fiiInd.totalAssets) && isNum(fiiInd.equity) && fiiInd.equity > 0) {
    // Alavancagem derivada da identidade contábil (ativo total =
    // patrimônio + obrigações): alavancagem = (ativo/patrimônio) − 1,
    // em %. Ativo menor que o patrimônio seria dado inconsistente da
    // fonte — tratamos como ausente, nunca como número.
    const levPct = (fiiInd.totalAssets / fiiInd.equity - 1) * 100;
    if (levPct >= 0) ind.leverage = levPct;
  }
  if (!ind.fundType) ind.fundType = fiiTypeFromIndicators(fiiInd);
  if (!isNum(ind.navPerShare)) ind.navPerShare = fiiInd.navPerShare;
  if (!isNum(ind.equity)) ind.equity = fiiInd.equity;
  if (!isNum(ind.totalInvestors)) ind.totalInvestors = fiiInd.totalInvestors;
}

function fmtInt(v) {
  return Math.round(v).toLocaleString('pt-BR');
}

/** Consistência dos rendimentos: "12 pagamentos em 12 meses" (ou null). */
function consistencyDisplay(payments) {
  if (!isNum(payments) || payments <= 0) return null;
  return payments === 1 ? '1 pagamento em 12 meses' : `${payments} pagamentos em 12 meses`;
}

/* ------------------------------- análise --------------------------------- */

async function analyze(ticker) {
  const cached = cacheGet(ticker);
  if (cached) return { ...cached, cached: true };

  const raw = await fetchBrapiQuote(ticker);

  // ---- TRAVA ANTI-BUG: símbolo exato + preço válido, ou nada feito. ----
  const returnedSymbol = (raw.symbol || '').toString().toUpperCase().trim();
  const price = pickNum(raw.regularMarketPrice);
  if (returnedSymbol !== ticker || !isNum(price) || price <= 0) {
    throw apiError(
      'symbol_mismatch',
      'A fonte de dados devolveu informações inconsistentes para este código. Por segurança, não exibimos dados de outro ativo.',
      502
    );
  }

  const n = normalize(ticker, raw);
  const ind = { ...n.indicators };
  let isFii = n.isFii;
  let fundSource = n.fundSource;

  // ---- Classificação de FII, ETAPAS 2 e 3 (rotas v2) + mesclagem ----
  // A etapa 1 (normalize) só enxerga a cotação. Quando ela já classifica
  // como FII OU o setor da cotação é "Fundos Imobiliários" (ETAPA 2),
  // consultamos a rota /v2/fii/indicators: se ela devolver o fundo
  // (símbolo exato — a trava anti-bug vale lá também), o ativo É um
  // FII, e os indicadores próprios que a cotação não trouxe são
  // preenchidos a partir dela. Sem a etapa 2, um fundo de fundos como o
  // CPTS11 (cuja cotação não traz NENHUM campo de fundo) era tratado
  // como AÇÃO: nota calculada com os critérios errados (cobertura
  // baixa → nota suprimida), sem painel do fundo e sem a carteira.
  //
  // ETAPA 3 (varredura completa de 2026-12-21: 2.341 ativos, 83 fundos
  // FII/FIAGRO escapando das etapas 1–2): há fundos cuja cotação não
  // traz NEM o setor (casos reais: BTCI11, RURA11 e boa parte dos
  // FIAGROs) — nenhum sinal resta na cotação. Para esses, o gatilho é
  // o próprio ticker: fundo negociado em bolsa usa o sufixo 11. Se o
  // ativo ainda não foi classificado e o ticker tem esse perfil, a
  // sonda à rota v2 acontece do mesmo jeito; se ela devolver o fundo,
  // ele É FII e a mesclagem é idêntica à da etapa 2. Ações comuns (sem
  // sufixo 11) NUNCA pagam essa consulta extra — cota e tempo de
  // resposta delas ficam intactos. Tickers 11 que não são FII (ETFs,
  // units) pagam uma única consulta que volta vazia e seguem
  // exatamente como antes, sem erro. E quando nem a rota de
  // indicadores conhece o fundo, ainda resta a ETAPA 4 — a sonda
  // pela carteira do informe da CVM — logo abaixo.
  const sectorSaysFii =
    typeof n.sector === 'string' && /fundos imobili[aá]rios/i.test(n.sector);
  const fundTickerProfile = /11$/.test(ticker);
  if (isFii || sectorSaysFii || fundTickerProfile) {
    const fiiInd = await fetchFiiIndicators(ticker, {
      baseUrl: BRAPI_BASE_URL,
      token: BRAPI_TOKEN,
    });
    if (fiiInd) {
      isFii = true;
      if (!fundSource) fundSource = fundSourceText(raw);
      // Fonte dos dados v2: sem data de relatório na cotação, usamos a
      // data de referência dos indicadores quando ela vem como
      // AAAA-MM... — sem inventar formato que a fonte não entregou.
      if (fundSource === 'brapi.dev' && fiiInd.asOfDate) {
        const ym = fiiInd.asOfDate.match(/^(\d{4})-(\d{1,2})/);
        if (ym) {
          const month = parseInt(ym[2], 10);
          if (month >= 1 && month <= 12) {
            fundSource = `brapi.dev · dados de ${MONTHS_SHORT[month - 1]}/${ym[1]}`;
          }
        }
      }
      mergeFiiIndicators(ind, fiiInd, n.dyFromDividends);
    }
  }

  // ---- Classificação de FII, ETAPA 4 (sonda pela CARTEIRA) ----
  // Reteste em produção após a etapa 3 (139 fundos não reconhecidos):
  // 59 corrigidos, mas 80 restaram — 34 FIAGROs, 19 FI-Infra, 13 FIP
  // e até FIIs comuns como o BTCI11. A rota /v2/fii/indicators NÃO
  // cobre esses fundos, mas a rota da CARTEIRA cobre: o informe
  // trimestral que o fundo declara à CVM existe para o BTCI11 (59
  // itens, 82% em CRIs) mesmo sem ele constar dos indicadores. Então,
  // para o ticker com perfil de fundo que NENHUMA etapa anterior
  // classificou, sondamos a carteira: se o informe existir e tiver
  // itens (totalItems > 0), o ativo É um fundo — ação e ETF não têm
  // informe de FII na CVM, então a sonda deles volta vazia e eles
  // seguem exatamente como antes, sem erro. A carteira da sonda é
  // REAPROVEITADA no payload (bloco seguinte): nada de buscar 2 vezes.
  let fiiPortfolio = null;
  if (!isFii && fundTickerProfile) {
    const probePortfolio = await fetchFiiPortfolio(ticker, {
      baseUrl: BRAPI_BASE_URL,
      token: BRAPI_TOKEN,
    });
    if (probePortfolio && isNum(probePortfolio.totalItems) && probePortfolio.totalItems > 0) {
      isFii = true;
      fiiPortfolio = probePortfolio;
      if (!fundSource) {
        // A fonte destes dados é o próprio informe: usamos a
        // referência dele (ex.: "set/2026") — nunca uma data inventada.
        fundSource = probePortfolio.referenceDisplay
          ? `brapi.dev · informe trimestral de ${probePortfolio.referenceDisplay}`
          : fundSourceText(raw);
      }
    }
  }

  // Carteira detalhada (informe trimestral da CVM) — buscada ANTES de
  // montar o payload porque ela também preenche dois indicadores do
  // painel quando a cotação não os traz: o nº de ativos
  // (summary.totalItems da carteira) e a vacância consolidada do fundo
  // (summary da rota de imóveis). Se a ETAPA 4 já a buscou na sonda,
  // ela é reaproveitada aqui — a rota não é chamada de novo. Nunca
  // lança: falha vira null e a análise principal segue intacta.
  if (isFii) {
    if (!fiiPortfolio) {
      fiiPortfolio = await fetchFiiPortfolio(ticker, {
        baseUrl: BRAPI_BASE_URL,
        token: BRAPI_TOKEN,
      });
    }
    if (fiiPortfolio) {
      if (!isNum(ind.assetsCount) && isNum(fiiPortfolio.totalItems)) {
        ind.assetsCount = fiiPortfolio.totalItems;
      }
      if (!isNum(ind.vacancy) && isNum(fiiPortfolio.summaryVacancy)) {
        ind.vacancy = fiiPortfolio.summaryVacancy;
      }
    }
  }

  // ---- Classificação de FII, ETAPA 6 (o NOME OFICIAL do fundo) ----
  // Medição de 2026-12-21 sobre os 40 fundos fora da cobertura: 32
  // são FI-Infra/FIP que nem o Status Invest cobre — limite da
  // fonte, sem conserto honesto. Mas STAY11, MAGM11 e RJDA11 são
  // FIIs de verdade, que o Status Invest exibe completos (DY, P/VP,
  // valor patrimonial, liquidez) a partir dos dados de MERCADO — e a
  // cotação da brapi deles traz esses mesmos dados. Eles só não eram
  // classificados porque NENHUMA sonda os reconhece: sem setor, sem
  // campo de fundo, fora do /v2/fii/indicators e sem carteira no
  // /v2/fii/portfolio. Resta um sinal que está na própria cotação e
  // é regulado pela CVM: o NOME OFICIAL do fundo (fundNameSignal).
  // É a última etapa e só roda para o ticker com perfil de fundo
  // (sufixo 11) que nenhuma etapa anterior classificou — depois do
  // bloco da carteira, de propósito: a sonda da etapa 4 já rodou
  // para esses tickers e voltou vazia, então NÃO há segunda busca;
  // fiiPortfolio segue null e vacância/inadimplência/carteira ficam
  // honestamente "não informado" no painel, porque as rotas da CVM
  // da brapi não cobrem esses fundos. Os indicadores são os da
  // cotação (incl. o fallback de liquidez da etapa 5) e a nota sai
  // pela cobertura deles (P/VP + DY + liquidez = 3/5, com teto).
  if (!isFii && fundTickerProfile) {
    const nameSignal = fundNameSignal(raw);
    if (nameSignal) {
      isFii = true;
      if (!fundSource) fundSource = fundSourceText(raw);
      // Tipo a partir do nome, só quando inequívoco (Fiagro); nos
      // demais casos segue null — nunca inventado.
      if (nameSignal.type && !ind.fundType) ind.fundType = nameSignal.type;
    }
  }

  // Valor patrimonial por cota a partir da COTAÇÃO: o `bookValue` das
  // estatísticas é o valor patrimonial por cota que a fonte exibe
  // (é o "VP" do BTCI11 em produção). Só alimenta o navPerShare de
  // ativo classificado como FII e só quando ele está ausente — o
  // valor da rota v2 (informe) tem prioridade, porque a mesclagem
  // das etapas 2–3 roda antes deste ponto. Para os fundos da ETAPA 6,
  // é este campo que preenche o "Valor patrimonial por cota" do
  // painel.
  if (isFii && !isNum(ind.navPerShare)) {
    const bookValue = pickNum((raw.defaultKeyStatistics || {}).bookValue);
    if (isNum(bookValue) && bookValue > 0) ind.navPerShare = bookValue;
  }

  const indicatorList = [];
  const addInd = (key, label, display, source) => {
    if (display != null) {
      const entry = { key, label, display };
      // Dados próprios do fundo carregam a fonte (e a data do relatório,
      // quando a fonte informa) para exibição ao lado do valor.
      if (source) entry.source = source;
      indicatorList.push(entry);
    }
  };

  if (isFii) {
    addInd('pvp', 'P/VP', isNum(ind.pvp) ? fmtNum(ind.pvp) : null);
    addInd('dy', 'Dividend Yield', isNum(ind.dy) ? fmtPct(ind.dy) : null);
    addInd('navPerShare', 'Valor patrimonial por cota', isNum(ind.navPerShare) ? fmtPrice(ind.navPerShare) : null, fundSource);
    addInd('vacancy', 'Vacância', isNum(ind.vacancy) ? fmtPct(ind.vacancy) : null, fundSource);
    addInd('defaultRate', 'Inadimplência', isNum(ind.defaultRate) ? fmtPct(ind.defaultRate) : null, fundSource);
    addInd('leverage', 'Alavancagem', isNum(ind.leverage) ? fmtPct(ind.leverage) : null, fundSource);
    addInd('liquidity', 'Liquidez (vol. médio/dia)', isNum(ind.liquidity) ? fmtMoney(ind.liquidity) : null);
    addInd('equity', 'Patrimônio líquido', isNum(ind.equity) ? fmtMoney(ind.equity) : null, fundSource);
    addInd('totalInvestors', 'Cotistas', isNum(ind.totalInvestors) ? fmtInt(ind.totalInvestors) : null, fundSource);
    addInd('consistency', 'Consistência dos rendimentos', consistencyDisplay(ind.consistencyPayments));
    addInd('assetsCount', 'Ativos na carteira', isNum(ind.assetsCount) ? String(Math.round(ind.assetsCount)) : null, fundSource);
    addInd('fundType', 'Tipo de fundo', ind.fundType || null, fundSource);
  } else {
    addInd('pl', 'P/L', isNum(ind.pl) ? fmtNum(ind.pl) : null);
    addInd('roe', 'ROE', isNum(ind.roe) ? fmtPct(ind.roe) : null);
    addInd('dy', 'Dividend Yield', isNum(ind.dy) ? fmtPct(ind.dy) : null);
    addInd('pvp', 'P/VP', isNum(ind.pvp) ? fmtNum(ind.pvp) : null);
    addInd('margin', 'Margem líquida', isNum(ind.netMargin) ? fmtPct(ind.netMargin) : null);
    addInd('debt', 'Dívida / PL', isNum(ind.debtToEquity) ? `${fmtNum(ind.debtToEquity)}x` : null);
  }

  const scoring = isFii ? scoreFii(ind) : scoreStock(ind);

  const payload = {
    symbol: ticker,
    name: n.name,
    sector: n.sector,
    description: n.description,
    isFii,
    price: n.price,
    // Preço de cotação SEMPRE com centavos (fmtPrice, 2 casas) — o
    // fmtMoney arredondado é só para valores grandes (patrimônio,
    // liquidez, carteira), nunca para o preço da cota.
    priceDisplay: fmtPrice(n.price),
    changePercent: n.changePercent,
    indicators: indicatorList,
    // Painel do FII: cada campo é { display, source } — display null quando
    // a fonte NÃO informou o dado (o front mostra "não informado pela
    // fonte"; ausência nunca vira zero). source traz a fonte e, quando a
    // fonte fornece, a data do relatório gerencial.
    fiiPanel: isFii
      ? {
          fundType: { display: ind.fundType || null, source: fundSource },
          vacancy: { display: isNum(ind.vacancy) ? fmtPct(ind.vacancy) : null, source: fundSource },
          defaultRate: { display: isNum(ind.defaultRate) ? fmtPct(ind.defaultRate) : null, source: fundSource },
          assetsCount: { display: isNum(ind.assetsCount) ? String(Math.round(ind.assetsCount)) : null, source: fundSource },
          pvp: { display: isNum(ind.pvp) ? fmtNum(ind.pvp) : null, source: null },
          dy: { display: isNum(ind.dy) ? fmtPct(ind.dy) : null, source: null },
          navPerShare: { display: isNum(ind.navPerShare) ? fmtPrice(ind.navPerShare) : null, source: fundSource },
          equity: { display: isNum(ind.equity) ? fmtMoney(ind.equity) : null, source: fundSource },
          totalInvestors: { display: isNum(ind.totalInvestors) ? fmtInt(ind.totalInvestors) : null, source: fundSource },
          consistency: { display: consistencyDisplay(ind.consistencyPayments), source: null },
          leverage: { display: isNum(ind.leverage) ? fmtPct(ind.leverage) : null, source: fundSource },
          liquidity: { display: isNum(ind.liquidity) ? fmtMoney(ind.liquidity) : null, source: null },
        }
      : null,
    // Carteira DETALHADA do FII (informe trimestral da CVM via rotas v2
    // da brapi — ver lib/fii-detail.js): alocação por classe, imóveis,
    // CRIs e fundos investidos. Faz parte do PAINEL COMPLETO: fica no
    // cache junto da análise integral e lib/gating.js o remove (null)
    // nas respostas parciais do gratuito. null também quando a fonte
    // não entrega o detalhe deste fundo — a análise segue sem ele.
    fiiPortfolio,
    score: scoring,
    cached: false,
    fetchedAt: new Date().toISOString(),
  };

  cacheSet(ticker, payload);
  return payload;
}

/* ------------------------------- HTTP utils ------------------------------ */

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res, urlPath) {
  // Rotas das páginas: '/' é a INSTITUCIONAL (vitrine) e '/app' é o
  // APLICATIVO. O manifest PWA aponta start_url/scope para /app, então o
  // app instalado (TWA) abre direto no aplicativo; quem chega pelo
  // Instagram/WhatsApp cai na vitrine e entra pelo botão "Abrir o app".
  const pageFile =
    urlPath === '/' ? 'index.html'
    : urlPath === '/app' || urlPath === '/app/' ? 'app.html'
    : urlPath;
  let filePath = path.join(PUBLIC_DIR, pageFile);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      // SPA: rotas desconhecidas caem no index.
      if (path.extname(urlPath) === '') {
        return fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, index) => {
          if (e2) { res.writeHead(404); return res.end('Not found'); }
          res.writeHead(200, { 'Content-Type': MIME['.html'] });
          res.end(index);
        });
      }
      res.writeHead(404);
      return res.end('Not found');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1e6) reject(new Error('body too large'));
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

/* --------------------------------- rotas --------------------------------- */

async function handleAnalyze(req, res, url) {
  const identity = identityOf(req);
  const ticker = (url.searchParams.get('ticker') || '').toUpperCase().trim();

  if (!/^[A-Z0-9]{4,7}$/.test(ticker)) {
    return sendJson(res, 400, {
      error: { type: 'invalid_ticker', message: 'Digite um código válido, como PETR4 ou HGLG11.' },
    });
  }

  if (!BRAPI_TOKEN) {
    return sendJson(res, 503, {
      error: {
        type: 'server_not_configured',
        message: 'Servidor de dados não configurado. A chave da fonte de dados ainda não foi definida no servidor.',
      },
    });
  }

  const subscriber = await isPremium(req, identity);
  // Freemium por ATIVO DISTINTO: repetir um ativo já analisado hoje não
  // consome vaga nova (canAnalyze libera); ativo novo exige vaga restante.
  if (!subscriber && !usage.canAnalyze(identity, ticker)) {
    const u = usage.getUsage(identity);
    return sendJson(res, 402, {
      error: {
        type: 'paywall',
        message: 'Você atingiu o limite de análises gratuitas de hoje.',
        limit: u.limit,
        used: u.used,
      },
    });
  }

  try {
    const payload = await analyze(ticker);
    const u = subscriber
      ? { plan: 'pro', used: null, limit: null, remaining: null, tastingSymbol: null, tastingUsed: false }
      : usage.registerAnalysis(identity, ticker);
    // Modelo híbrido: se este ativo é a degustação do dia do visitante
    // (o primeiro distinto — registrado por lib/usage.js), a análise vai
    // COMPLETA; senão, vale o recorte por plano de lib/gating.js. O cache
    // guarda sempre a análise completa; o recorte é por requisição.
    const isTasting = !subscriber && u.tastingSymbol === ticker;
    const gated = applyPlanGating(payload, subscriber, { tasting: isTasting });
    return sendJson(res, 200, { ...gated, usage: u });
  } catch (err) {
    return sendJson(res, err.status || 500, {
      error: { type: err.type || 'internal_error', message: err.message || 'Erro inesperado.' },
    });
  }
}

/**
 * Comparador de 2 ativos lado a lado — recurso PREMIUM (inteiro).
 *
 * Quem não é assinante recebe 402 paywall (feature: 'compare') antes de
 * qualquer busca — o comparador não consome análises gratuitas, ele
 * simplesmente não existe no plano gratuito.
 *
 * Para assinantes, usa a MESMA rota de análise (analyze) para os dois
 * códigos — portanto valem o cache de 20 min e a TRAVA ANTI-BUG (símbolo
 * exato + preço válido) para cada um deles.
 */
async function handleCompare(req, res, url) {
  const identity = identityOf(req);
  const a = (url.searchParams.get('a') || '').toUpperCase().trim();
  const b = (url.searchParams.get('b') || '').toUpperCase().trim();
  const tickerRe = /^[A-Z0-9]{4,7}$/;

  if (!tickerRe.test(a) || !tickerRe.test(b)) {
    return sendJson(res, 400, {
      error: { type: 'invalid_ticker', message: 'Digite dois códigos válidos, como PETR4 e VALE3.' },
    });
  }
  if (a === b) {
    return sendJson(res, 400, {
      error: { type: 'invalid_ticker', message: 'Escolha dois códigos diferentes para comparar.' },
    });
  }

  if (!BRAPI_TOKEN) {
    return sendJson(res, 503, {
      error: {
        type: 'server_not_configured',
        message: 'Servidor de dados não configurado. A chave da fonte de dados ainda não foi definida no servidor.',
      },
    });
  }

  const subscriber = await isPremium(req, identity);
  if (!subscriber) {
    const u = usage.getUsage(identity);
    return sendJson(res, 402, {
      error: {
        type: 'paywall',
        feature: 'compare',
        message: 'O comparador de ativos é um recurso do Bolsavê Pro.',
        limit: u.limit,
        used: u.used,
      },
    });
  }

  try {
    const assets = await Promise.all([analyze(a), analyze(b)]);
    const gated = assets.map((p) => applyPlanGating(p, true));
    return sendJson(res, 200, {
      assets: gated,
      usage: { plan: 'pro', used: null, limit: null, remaining: null, tastingSymbol: null, tastingUsed: false },
    });
  } catch (err) {
    return sendJson(res, err.status || 500, {
      error: { type: err.type || 'internal_error', message: err.message || 'Erro inesperado.' },
    });
  }
}

/**
 * Configuração pública que o front precisa conhecer (sem segredos):
 * hoje, apenas os slots de anúncio. Os IDs de bloco do AdMob só são
 * expostos quando os anúncios estão ligados (ADMOB_ENABLED=true).
 */
function handleConfig(req, res) {
  return sendJson(res, 200, {
    ads: {
      enabled: ADS_ENABLED,
      slots: ADS_ENABLED ? ADS_SLOTS : { search: '', result: '' },
    },
  });
}

async function handleUsage(req, res) {
  const identity = identityOf(req);
  const subscriber = await isPremium(req, identity);
  if (subscriber) {
    return sendJson(res, 200, { plan: 'pro', used: null, limit: null, remaining: null, tastingSymbol: null, tastingUsed: false });
  }
  return sendJson(res, 200, usage.getUsage(identity));
}

async function handleSubscriptionStatus(req, res) {
  const identity = identityOf(req);
  const subscriber = await isPremium(req, identity);
  return sendJson(res, 200, {
    plan: subscriber ? 'pro' : 'free',
    playBillingConfigured: subscription.playBillingConfigured(),
    trialDays: 7,
  });
}

async function handleSubscriptionVerify(req, res) {
  const identity = identityOf(req);
  try {
    const body = JSON.parse((await readBody(req)) || '{}');
    const result = await subscription.verifyPurchase(identity, body.purchaseToken);
    return sendJson(res, 200, result);
  } catch (err) {
    return sendJson(res, err.status || 400, {
      error: { type: err.type || 'invalid_request', message: err.message },
    });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (url.pathname === '/api/analyze' && req.method === 'GET') return await handleAnalyze(req, res, url);
    if (url.pathname === '/api/compare' && req.method === 'GET') return await handleCompare(req, res, url);
    if (url.pathname === '/api/usage' && req.method === 'GET') return await handleUsage(req, res);
    if (url.pathname === '/api/config' && req.method === 'GET') return handleConfig(req, res);
    if (url.pathname === '/api/subscription/status' && req.method === 'GET') return await handleSubscriptionStatus(req, res);
    if (url.pathname === '/api/subscription/verify' && req.method === 'POST') return await handleSubscriptionVerify(req, res);
    if (url.pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: { type: 'not_found', message: 'Rota não encontrada.' } });
    }
    if (req.method === 'GET') return serveStatic(req, res, url.pathname);
    res.writeHead(405);
    res.end('Method not allowed');
  } catch (err) {
    sendJson(res, 500, { error: { type: 'internal_error', message: 'Erro inesperado no servidor.' } });
  }
});

server.listen(PORT, () => {
  console.log(`Bolsavê ouvindo na porta ${PORT}`);
  if (!BRAPI_TOKEN) {
    console.warn('AVISO: BRAPI_TOKEN não configurado — /api/analyze responderá server_not_configured.');
  }
});
