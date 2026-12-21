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

const { scoreStock, scoreFii, fmtNum, fmtPct, fmtMoney, isNum } = require('./lib/score');
const { fetchFiiPortfolio } = require('./lib/fii-detail');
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

const cache = new Map(); // ticker -> { at, payload }

function cacheGet(ticker) {
  const hit = cache.get(ticker);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(ticker);
    return null;
  }
  return hit.payload;
}

function cacheSet(ticker, payload) {
  cache.set(ticker, { at: Date.now(), payload });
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

/* --------------------------------- brapi --------------------------------- */

async function fetchBrapiQuote(ticker) {
  const url =
    `${BRAPI_BASE_URL}/quote/${encodeURIComponent(ticker)}` +
    `?fundamental=true&dividends=true` +
    `&modules=summaryProfile,defaultKeyStatistics,financialData,assetProfile,balanceSheetHistory`;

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

  // Dividend yield anual estimado a partir dos dividendos pagos (12 meses).
  let dy = toPct(pickNum(ks.dividendYield, fin.dividendYield, r.dividendYield));
  if (!isNum(dy) && Array.isArray(r.dividendsData && r.dividendsData.cashDividends)) {
    const oneYearAgo = Date.now() - 365 * 24 * 3600 * 1000;
    const total = r.dividendsData.cashDividends
      .filter((d) => new Date(d.paymentDate || d.approvedOn).getTime() > oneYearAgo)
      .reduce((sum, d) => sum + (Number(d.rate) || 0), 0);
    if (total > 0 && isNum(price) && price > 0) dy = (total / price) * 100;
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
    liquidity: pickNum(r.averageDailyVolume10Day, r.averageDailyVolume3Month, deepFind(r, ['liquidity', 'averageDailyLiquidity'])),
    fundType: deepFindStr(r, ['fundType', 'fundCategory', 'segment']),
    assetsCount: pickNum(deepFind(r, ['assetsCount', 'numberOfAssets', 'propertiesCount'])),
  };

  // É FII apenas se a fonte entregar algum dado próprio de fundo.
  const isFii =
    indicators.fundType != null ||
    isNum(indicators.vacancy) ||
    isNum(indicators.defaultRate) ||
    isNum(indicators.assetsCount);

  // Fonte/data dos dados do fundo (relatório gerencial), quando a fonte dá.
  const fundSource = isFii ? fundSourceText(r) : null;

  return { price, changePercent, name, sector, description, indicators, isFii, fundSource };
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
  const ind = n.indicators;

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

  if (n.isFii) {
    addInd('pvp', 'P/VP', isNum(ind.pvp) ? fmtNum(ind.pvp) : null);
    addInd('dy', 'Dividend Yield', isNum(ind.dy) ? fmtPct(ind.dy) : null);
    addInd('vacancy', 'Vacância', isNum(ind.vacancy) ? fmtPct(ind.vacancy) : null, n.fundSource);
    addInd('defaultRate', 'Inadimplência', isNum(ind.defaultRate) ? fmtPct(ind.defaultRate) : null, n.fundSource);
    addInd('leverage', 'Alavancagem', isNum(ind.leverage) ? fmtPct(ind.leverage) : null, n.fundSource);
    addInd('liquidity', 'Liquidez (vol. médio/dia)', isNum(ind.liquidity) ? fmtMoney(ind.liquidity) : null);
    addInd('assetsCount', 'Ativos na carteira', isNum(ind.assetsCount) ? String(Math.round(ind.assetsCount)) : null, n.fundSource);
    addInd('fundType', 'Tipo de fundo', ind.fundType || null, n.fundSource);
  } else {
    addInd('pl', 'P/L', isNum(ind.pl) ? fmtNum(ind.pl) : null);
    addInd('roe', 'ROE', isNum(ind.roe) ? fmtPct(ind.roe) : null);
    addInd('dy', 'Dividend Yield', isNum(ind.dy) ? fmtPct(ind.dy) : null);
    addInd('pvp', 'P/VP', isNum(ind.pvp) ? fmtNum(ind.pvp) : null);
    addInd('margin', 'Margem líquida', isNum(ind.netMargin) ? fmtPct(ind.netMargin) : null);
    addInd('debt', 'Dívida / PL', isNum(ind.debtToEquity) ? `${fmtNum(ind.debtToEquity)}x` : null);
  }

  const scoring = n.isFii ? scoreFii(ind) : scoreStock(ind);

  const payload = {
    symbol: ticker,
    name: n.name,
    sector: n.sector,
    description: n.description,
    isFii: n.isFii,
    price: n.price,
    priceDisplay: fmtMoney(n.price),
    changePercent: n.changePercent,
    indicators: indicatorList,
    // Painel do FII: cada campo é { display, source } — display null quando
    // a fonte NÃO informou o dado (o front mostra "não informado pela
    // fonte"; ausência nunca vira zero). source traz a fonte e, quando a
    // fonte fornece, a data do relatório gerencial.
    fiiPanel: n.isFii
      ? {
          fundType: { display: ind.fundType || null, source: n.fundSource },
          vacancy: { display: isNum(ind.vacancy) ? fmtPct(ind.vacancy) : null, source: n.fundSource },
          defaultRate: { display: isNum(ind.defaultRate) ? fmtPct(ind.defaultRate) : null, source: n.fundSource },
          assetsCount: { display: isNum(ind.assetsCount) ? String(Math.round(ind.assetsCount)) : null, source: n.fundSource },
          pvp: { display: isNum(ind.pvp) ? fmtNum(ind.pvp) : null, source: null },
          dy: { display: isNum(ind.dy) ? fmtPct(ind.dy) : null, source: null },
          leverage: { display: isNum(ind.leverage) ? fmtPct(ind.leverage) : null, source: n.fundSource },
          liquidity: { display: isNum(ind.liquidity) ? fmtMoney(ind.liquidity) : null, source: null },
        }
      : null,
    // Carteira DETALHADA do FII (informe trimestral da CVM via rotas v2
    // da brapi — ver lib/fii-detail.js): alocação por classe, imóveis,
    // CRIs e fundos investidos. Faz parte do PAINEL COMPLETO: fica no
    // cache junto da análise integral e lib/gating.js o remove (null)
    // nas respostas parciais do gratuito. null também quando a fonte
    // não entrega o detalhe deste fundo — a análise segue sem ele.
    fiiPortfolio: null,
    score: scoring,
    cached: false,
    fetchedAt: new Date().toISOString(),
  };

  if (n.isFii) {
    // Nunca lança: qualquer problema nas rotas de detalhe vira null e a
    // análise principal segue intacta.
    payload.fiiPortfolio = await fetchFiiPortfolio(ticker, {
      baseUrl: BRAPI_BASE_URL,
      token: BRAPI_TOKEN,
    });
  }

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

  const subscriber = await subscription.isSubscriber(identity);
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

  const subscriber = await subscription.isSubscriber(identity);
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
  const subscriber = await subscription.isSubscriber(identity);
  if (subscriber) {
    return sendJson(res, 200, { plan: 'pro', used: null, limit: null, remaining: null, tastingSymbol: null, tastingUsed: false });
  }
  return sendJson(res, 200, usage.getUsage(identity));
}

async function handleSubscriptionStatus(req, res) {
  const identity = identityOf(req);
  const subscriber = await subscription.isSubscriber(identity);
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
