'use strict';

/**
 * Suíte de testes do pacote Bolsavê (sem dependências — só Node).
 *
 * Sobe uma brapi SIMULADA local e o server.js como processo filho, e
 * verifica o comportamento de ponta a ponta:
 *
 * - trava anti-bug (símbolo trocado -> 502, sem chave -> 503);
 * - análise de ação e de FII com nota, cobertura e "o que faria a nota
 *   mudar" (unidade, via lib/gating.js com assinante);
 * - modelo freemium HÍBRIDO (2026-12-21): a 1ª análise de ativo distinto
 *   do dia do gratuito é a DEGUSTAÇÃO e vem COMPLETA (payload integral,
 *   tasting = true); da 2ª à 5ª, o conteúdo é PARCIAL (whatMoves nulo,
 *   criteria vazio, detailsLocked, fiiPanel = {locked}, indicadores do
 *   painel fora da grade); revisitar o ativo da degustação continua
 *   entregando a análise completa, mesmo vindo do cache; o 6º ativo
 *   distinto responde paywall;
 * - comparador recusado para não-assinante (402, feature 'compare') e
 *   sem consumir análises gratuitas;
 * - ACESSO DO PROPRIETÁRIO (seção [29]): com OWNER_UNLOCK_CODE definida
 *   no servidor, o cabeçalho X-Owner-Code com o código certo trata o
 *   visitante como assinante (2ª análise distinta COMPLETA, contador
 *   gratuito intacto, comparador liberado, /api/usage e
 *   /api/subscription/status em 'pro', código nunca aparece nas
 *   respostas); código errado = gratuito normal; SEM a variável, o
 *   cabeçalho é ignorado. Unidade de isOwnerCode em lib/subscription.js
 *   e presença do item discreto no front (HTML/JS) também verificadas;
 * - limite diário por ativo distinto (402 ao estourar; repetir não consome);
 * - cache de 20 min (2ª resposta vem do cache, com o recorte do plano
 *   aplicado por requisição);
 * - ASSINANTE: o stub de Play Billing (lib/subscription.js) retorna
 *   sempre false, então nenhum dispositivo HTTP é assinante nesta fase;
 *   o caminho do assinante é coberto pela unidade de lib/gating.js
 *   (applyPlanGating com subscriber = true) na seção [11].
 * - /api/config com anúncios desligados por padrão;
 * - ROTAS PÚBLICAS: '/' serve a página INSTITUCIONAL (slogan, preço de
 *   fundador com a contagem por assinaturas iniciadas, botão para /app,
 *   Play Store em "Em breve", aviso educacional, contato e link da
 *   privacidade) e '/app' serve o APLICATIVO como antes; o manifest PWA
 *   aponta start_url e scope para /app;
 * - paywall servido no front do app com os novos benefícios e preços;
 * - assinatura: status free + verify 501 (stub honesto do Play Billing);
 * - CARTEIRA DETALHADA de FIIs (rotas v2 /fii/properties e
 *   /fii/portfolio da brapi simulada): presente integral na degustação
 *   (tijolo com imóveis e papel com CRIs/emissores), referência do
 *   informe exibida, percentual de classe sem valor = null (nunca 0%),
 *   AUSENTE (null) no parcial do gratuito, fundo sem detalhe não quebra
 *   a análise, símbolo divergente nas rotas novas é ignorado e a lista
 *   de imóveis cai para a da carteira quando /properties diverge.
 * - CLASSIFICAÇÃO DE FII EM SEIS ETAPAS (correções de 2026-12-21):
 *   a cotação classifica na etapa 1; o setor "Fundos Imobiliários"
 *   e/ou a confirmação da rota /v2/fii/indicators classificam na
 *   etapa 2, que também preenche os indicadores do fundo que a
 *   cotação não trouxe. Caso CPTS11 (cotação sem NENHUM campo de
 *   fundo): sai FII, com nota pelos critérios de FII, fiiPanel e
 *   fiiPortfolio. A cotação continua a fonte primária (HGLG11 não
 *   muda: a rota v2 só preenche lacunas). ETAPA 3 (varredura
 *   completa de 2026-12-21): fundos cuja cotação não traz nem o
 *   setor são sondados na rota de indicators pelo perfil do ticker
 *   (sufixo 11); se a rota devolver o fundo, ele é FII, com a mesma
 *   mesclagem da etapa 2. ETAPA 4 (reteste em produção: 80 fundos
 *   escapando das etapas 1–3, a maioria FIAGROs): a rota de
 *   indicators NÃO cobre esses fundos, mas a CARTEIRA cobre — a
 *   sonda passa a ser o informe da CVM (/v2/fii/portfolio): se ele
 *   existir com itens, o ativo é fundo, e a carteira da sonda é
 *   REAPROVEITADA no payload (contador da rota prova: 1 chamada).
 *   Casos BTCI11 (FII comum fora do indicators) e VGIA11 (FIAGRO).
 *   ETF (BOVA11) é sondado nas duas rotas, recebe { fiis: [] } e
 *   segue como antes; ações comuns (PETR4, VALE3) NUNCA são
 *   sondadas em rota nenhuma — contadores de chamadas do mock
 *   provam os comportamentos. ETAPA 6 (medição sobre os 40 fundos
 *   fora da cobertura): STAY11, MAGM11 e RJDA11 são FIIs de verdade
 *   que o Status Invest exibe completos dos dados de mercado — e a
 *   cotação deles traz os mesmos dados —, mas NENHUMA sonda os
 *   reconhece (sem setor, sem campo de fundo, fora do indicators e
 *   sem carteira). Quem os reconhece é o NOME OFICIAL na cotação
 *   (longName/shortName): "Fundo de Investimento Imobiliário",
 *   "Fiagro"/a forma agroindustrial completa ou o token delimitado
 *   "FII" — formas registrais da CVM, casadas sem acento/caixa e
 *   nunca por substring solta. Saem FII com nota pelos dados da
 *   cotação (P/VP + DY + liquidez = 3/5, com teto), valor
 *   patrimonial por cota do bookValue das estatísticas e
 *   fiiPortfolio null (as rotas da CVM não os cobrem — ausência
 *   honesta); o tipo só sai do nome quando inequívoco (Fiagro).
 *   Falsos positivos barrados por fixture: BOVA11 ("Fundo de
 *   Índice" não é expressão regulada) e IMOB11, incorporadora com
 *   "Imobiliária" no nome social (segue ação, nota de ação).
 *   ETAPA 6.1 (ajuste de 2026-12-21, medido em produção): os
 *   fundos novos, pela Resolução CVM 175, usam a forma "Classe"
 *   no nome registral — e o nome oficial REAL do MAGM11 é "MAG
 *   Multiestrategia CLASSE De Investimento Imobiliario
 *   Responsabilidade Limitada", sem "Fundo" e sem o token "FII"
 *   (a fixture do MAGM11 foi refeita fiel a esse nome). O helper
 *   passa a reconhecer também "Classe de Investimento
 *   Imobiliário" e as formas de FIAGRO "Classe de Investimento
 *   nas/em Cadeias Produtivas Agroindustriais", "Classe Fiagro" e
 *   "Classe de Investimento Fiagro" (tipo Fiagro), com o mesmo
 *   rigor. Fixtures positivas novas: CAGRO11 ("Classe Fiagro"),
 *   NAGRO11 ("nas Cadeias") e SAGRO11 ("em Cadeias") — todos com
 *   nota 3/5 e tipo Fiagro. Negativas obrigatórias: FIDC11
 *   ("Classe de Investimento em Direitos Creditórios" é FIDC,
 *   fora de escopo — segue não-FII) e CIDX11 ("Classe de Índice"
 *   é ETF — segue não-FII); a de empresa com "Imobiliária" solta
 *   continua sendo a IMOB11.
 * - ETAPA 5 — FALLBACK DE LIQUIDEZ (correção de 2026-12-21, medida
 *   nos payloads reais de produção): os 53 fundos classificados
 *   pelas etapas 3–4 exibiam P/VP, DY, consistência e nº de ativos,
 *   mas a nota seguia suprimida com cobertura 2/5 — faltava a
 *   LIQUIDEZ, que a cotação real desses fundos NÃO traz em nenhum
 *   dos campos do caminho primário (averageDailyVolume10Day/3Month
 *   ou campo de liquidez em reais), embora traga o volume
 *   negociado do dia (regularMarketVolume, em cotas) e o preço. O
 *   normalize() agora deriva, SÓ como último recurso (primário
 *   null), o volume financeiro do dia: cotas × preço — e um campo
 *   de volume financeiro em reais, se a fonte um dia o entregar,
 *   tem prioridade sobre o cálculo. Casos: KNCA11 (sem campo
 *   nenhum de liquidez, com regularMarketVolume → liquidez
 *   derivada, critério pontuado, nota exibida com cobertura 3/5) e
 *   SNAG11/RZAG11 (regularMarketVolume ausente e zero → liquidez
 *   segue null, nada inventado, nota suprimida com 2/5). O caminho
 *   primário não muda: PETR4/HGLG11/CPTS11/BTCI11/VGIA11 mantêm
 *   exatamente os valores e notas de antes.
 * - PREÇO COM CENTAVOS: priceDisplay usa formato de preço próprio
 *   (2 casas decimais — R$ 6,54, R$ 38,50); o fmtMoney arredondado
 *   segue só nos valores grandes (patrimônio, liquidez, carteira).
 *
 * Uso: node test/run-tests.js   (ou: npm test)
 */

const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const { applyPlanGating } = require(path.join(ROOT, 'lib', 'gating'));

/* ------------------------------ brapi simulada ----------------------------- */

// Pagamentos mensais recentes (para consistência e DY por dividendos).
function recentMonthlyDividends(rate, count) {
  return Array.from({ length: count }, (_, i) => ({
    rate,
    paymentDate: new Date(Date.now() - (i * 30 + 5) * 24 * 3600 * 1000).toISOString(),
  }));
}

const MOCK_QUOTES = {
  PETR4: {
    symbol: 'PETR4',
    longName: 'Petróleo Brasileiro S.A. - Petrobras',
    regularMarketPrice: 38.5,
    regularMarketChangePercent: 1.24,
    priceEarnings: 5.2,
    priceToBook: 1.12,
    defaultKeyStatistics: { dividendYield: 0.07 },
    financialData: { returnOnEquity: 0.25, profitMargins: 0.28, debtToEquity: 45 },
    summaryProfile: { sector: 'Energy' },
  },
  VALE3: {
    symbol: 'VALE3',
    longName: 'Vale S.A.',
    regularMarketPrice: 62.1,
    regularMarketChangePercent: -0.8,
    priceEarnings: 7.4,
    priceToBook: 1.35,
    defaultKeyStatistics: { dividendYield: 0.055 },
    financialData: { returnOnEquity: 0.22, profitMargins: 0.24, debtToEquity: 38 },
    summaryProfile: { sector: 'Basic Materials' },
  },
  BBAS3: {
    symbol: 'BBAS3',
    longName: 'Banco do Brasil S.A.',
    regularMarketPrice: 27.9,
    regularMarketChangePercent: 0.4,
    priceEarnings: 4.6,
    priceToBook: 0.85,
    defaultKeyStatistics: { dividendYield: 0.08 },
    financialData: { returnOnEquity: 0.18, profitMargins: 0.3, debtToEquity: 90 },
    summaryProfile: { sector: 'Financial Services' },
  },
  ITUB4: {
    symbol: 'ITUB4',
    longName: 'Itaú Unibanco Holding S.A.',
    regularMarketPrice: 33.4,
    regularMarketChangePercent: 0.9,
    priceEarnings: 8.1,
    priceToBook: 1.6,
    defaultKeyStatistics: { dividendYield: 0.05 },
    financialData: { returnOnEquity: 0.2, profitMargins: 0.26, debtToEquity: 85 },
    summaryProfile: { sector: 'Financial Services' },
  },
  MGLU3: {
    symbol: 'MGLU3',
    longName: 'Magazine Luiza S.A.',
    regularMarketPrice: 9.8,
    regularMarketChangePercent: -1.5,
    priceEarnings: 22.5,
    priceToBook: 2.4,
    defaultKeyStatistics: { dividendYield: 0.01 },
    financialData: { returnOnEquity: 0.08, profitMargins: 0.03, debtToEquity: 120 },
    summaryProfile: { sector: 'Consumer Cyclical' },
  },
  HGLG11: {
    symbol: 'HGLG11',
    longName: 'CSHG Logística FII',
    regularMarketPrice: 160.2,
    regularMarketChangePercent: 0.3,
    priceToBook: 0.95,
    defaultKeyStatistics: { dividendYield: 0.075 },
    averageDailyVolume3Month: 2500000,
    fundType: 'Tijolo — Logística',
    vacancyRate: 0.05,
    defaultRate: 0.01,
    leverage: 0.08,
    assetsCount: 25,
    reportDate: '2026-10-01',
  },
  HCTR11: {
    symbol: 'HCTR11',
    longName: 'Hectare CE FII',
    regularMarketPrice: 10.5,
    regularMarketChangePercent: 0.1,
    priceToBook: 1.02,
    defaultKeyStatistics: { dividendYield: 0.11 },
    averageDailyVolume3Month: 900000,
    fundType: 'Papel — CRIs',
    defaultRate: 0.02,
    assetsCount: 98,
    reportDate: '2026-10-01',
  },
  KNRI11: {
    symbol: 'KNRI11',
    longName: 'Kinea Renda Imobiliária FII',
    regularMarketPrice: 145,
    regularMarketChangePercent: 0.2,
    priceToBook: 0.98,
    defaultKeyStatistics: { dividendYield: 0.06 },
    averageDailyVolume3Month: 1800000,
    fundType: 'Tijolo — Híbrido',
    vacancyRate: 0.06,
    defaultRate: 0,
    assetsCount: 20,
    reportDate: '2026-10-01',
  },
  MXRF11: {
    symbol: 'MXRF11',
    longName: 'Maxi Renda FII',
    regularMarketPrice: 10.1,
    regularMarketChangePercent: 0.5,
    priceToBook: 1.01,
    defaultKeyStatistics: { dividendYield: 0.12 },
    averageDailyVolume3Month: 5000000,
    fundType: 'Papel — CRIs',
    assetsCount: 100,
    reportDate: '2026-10-01',
  },
  FALL11: {
    symbol: 'FALL11',
    longName: 'Fundo Fallback FII (fixture)',
    regularMarketPrice: 100,
    regularMarketChangePercent: 0,
    priceToBook: 1,
    defaultKeyStatistics: { dividendYield: 0.07 },
    averageDailyVolume3Month: 100000,
    fundType: 'Tijolo — Logística',
    vacancyRate: 0.03,
    defaultRate: 0,
    assetsCount: 1,
    reportDate: '2026-10-01',
  },
  // CPTS11: FII de fundos (Capitânia) — o caso REAL do defeito
  // corrigido em 2026-12-21. A cotação NÃO traz nenhum campo próprio
  // de fundo (sem fundType, vacancyRate, defaultRate, assetsCount);
  // só o SETOR denuncia o fundo ("Fundos Imobiliários"). Os dados do
  // fundo vivem nas rotas v2 (indicators/portfolio). Tratado como
  // ação, ele saía com cobertura 2/6 (DY estimado dos dividendos +
  // P/VP), nota suprimida, fiiPanel e fiiPortfolio nulos.
  CPTS11: {
    symbol: 'CPTS11',
    longName: 'Capitânia Securities II FII',
    regularMarketPrice: 6.54,
    regularMarketChangePercent: 0.61,
    priceToBook: 0.95,
    averageDailyVolume3Month: 7510000,
    summaryProfile: { sector: 'Fundos Imobiliários' },
    dividendsData: { cashDividends: recentMonthlyDividends(0.04, 12) },
  },
  // BTCI11: FII de papel (BTG Pactual Crédito Imobiliário) — o caso
  // REAL da ETAPA 4 (reteste em produção de 2026-12-21). A cotação
  // não traz NENHUM campo próprio de fundo e nem sequer o SETOR (sem
  // summaryProfile): só DY e P/VP diretos — e o bookValue nas
  // estatísticas (o valor patrimonial por cota, o "VP" exibido em
  // produção: 10,42 / 0,92 ≈ 11,33), que alimenta o navPerShare do
  // painel quando a rota v2 não o traz. E, medido em produção, a
  // rota /v2/fii/indicators NÃO o devolve (a etapa 3 não basta) —
  // quem o confirma como fundo é a CARTEIRA do informe da CVM
  // (etapa 4). Sem as sondas, ele era tratado como ação (cobertura
  // 2/6, nota suprimida, sem painel nem carteira).
  BTCI11: {
    symbol: 'BTCI11',
    longName: 'BTG Pactual Crédito Imobiliário FII',
    regularMarketPrice: 10.42,
    regularMarketChangePercent: 0.85,
    priceToBook: 0.92,
    defaultKeyStatistics: { dividendYield: 0.115, bookValue: 11.33 },
    averageDailyVolume3Month: 4200000,
    dividendsData: { cashDividends: recentMonthlyDividends(0.1, 12) },
  },
  // VGIA11: FIAGRO de papel (Valora CRI Agro) — o caso REAL do bloco
  // grande da ETAPA 4 (34 FIAGROs escapando no reteste em produção).
  // Cotação sem summaryProfile (sem setor), sem NENHUM campo de
  // fundo e FORA da rota /v2/fii/indicators (sem fixture lá: a rota
  // responde { fiis: [] }). Só a carteira do informe da CVM o
  // confirma como fundo: 28 itens, quase tudo em CRAs.
  VGIA11: {
    symbol: 'VGIA11',
    longName: 'Valora CRI Agro FIAGRO',
    regularMarketPrice: 9.35,
    regularMarketChangePercent: 0.53,
    priceToBook: 0.98,
    defaultKeyStatistics: { dividendYield: 0.135 },
    averageDailyVolume3Month: 1500000,
    dividendsData: { cashDividends: recentMonthlyDividends(0.09, 12) },
  },
  // KNCA11: FIAGRO de papel (Kinea Crédito Agro) — o caso REAL da
  // ETAPA 5 (medido nos payloads de produção). Igual ao VGIA11
  // (sem setor, sem campo de fundo, fora do indicators — quem
  // classifica é a ETAPA 4, pela carteira), MAS a cotação real NÃO
  // traz averageDailyVolume* nem campo de liquidez: traz só o
  // volume negociado do dia (regularMarketVolume, em cotas) e o
  // preço. Sem o fallback, a liquidez ficava null e a nota era
  // suprimida com cobertura 2/5; com ele, a liquidez é derivada
  // (320.000 cotas × R$ 10,25 = R$ 3.280.000) e a nota sai com 3/5.
  KNCA11: {
    symbol: 'KNCA11',
    longName: 'Kinea Crédito Agro FIAGRO',
    regularMarketPrice: 10.25,
    regularMarketChangePercent: 0.42,
    regularMarketVolume: 320000,
    priceToBook: 0.97,
    defaultKeyStatistics: { dividendYield: 0.125 },
    dividendsData: { cashDividends: recentMonthlyDividends(0.1, 12) },
  },
  // SNAG11: FIAGRO de papel (Suno Agro) — o outro lado da ETAPA 5:
  // cotação sem NENHUM volume (regularMarketVolume AUSENTE e sem
  // averageDailyVolume*). A carteira da CVM classifica o fundo
  // (etapa 4), mas a liquidez segue null — ausência nunca vira
  // número — e a nota continua suprimida com cobertura 2/5.
  SNAG11: {
    symbol: 'SNAG11',
    longName: 'Suno Agro FIAGRO',
    regularMarketPrice: 9.8,
    regularMarketChangePercent: 0.31,
    priceToBook: 1.01,
    defaultKeyStatistics: { dividendYield: 0.11 },
    dividendsData: { cashDividends: recentMonthlyDividends(0.09, 12) },
  },
  // RZAG11: FIAGRO de papel (Riza Agro) — regularMarketVolume
  // presente mas ZERO (dia sem negociação): zero não é liquidez
  // (não pontua nem exibe); a liquidez segue null como no SNAG11.
  RZAG11: {
    symbol: 'RZAG11',
    longName: 'Riza Agro FIAGRO',
    regularMarketPrice: 10.05,
    regularMarketChangePercent: 0,
    regularMarketVolume: 0,
    priceToBook: 0.99,
    defaultKeyStatistics: { dividendYield: 0.12 },
    dividendsData: { cashDividends: recentMonthlyDividends(0.1, 12) },
  },
  // STAY11: FII de verdade (Stay) — o caso REAL da ETAPA 6 (medição
  // de 2026-12-21 sobre os 40 fundos fora da cobertura). O Status
  // Invest o exibe completo (DY 11,03%, P/VP 0,46, VP por cota
  // R$ 103,20, liquidez ~R$ 93 mil/dia) a partir dos dados de
  // mercado — e a cotação da brapi traz os MESMOS dados. Mas a
  // cotação não traz NENHUM campo de fundo nem o setor (sem
  // summaryProfile), a rota /v2/fii/indicators NÃO o devolve (sem
  // fixture lá) e a carteira do informe NÃO existe para ele (sem
  // fixture no portfolio): as etapas 1–4 falham todas. Quem o
  // reconhece é o NOME OFICIAL na cotação — "Fundo de Investimento
  // Imobiliário" (etapa 6). O bookValue das estatísticas (R$ 103,20)
  // alimenta o valor patrimonial por cota do painel.
  STAY11: {
    symbol: 'STAY11',
    longName: 'Stay Fundo de Investimento Imobiliário',
    shortName: 'STAY FII',
    regularMarketPrice: 47.8,
    regularMarketChangePercent: 0.1,
    priceToBook: 0.46,
    defaultKeyStatistics: { dividendYield: 0.1103, bookValue: 103.2 },
    averageDailyVolume3Month: 93056,
    dividendsData: { cashDividends: recentMonthlyDividends(0.44, 12) },
  },
  // MAGM11: FII de verdade (MAG) — o outro caso REAL da ETAPA 6, e
  // o caso da ETAPA 6.1. Idem STAY11: cotação sem campo de fundo,
  // sem setor, fora do indicators e sem carteira (sem fixtures nas
  // rotas v2). O nome oficial MEDIDO em produção é o da Resolução
  // CVM 175: "MAG Multiestrategia CLASSE De Investimento Imobiliario
  // Responsabilidade Limitada" — forma de "Classe", SEM "Fundo" e
  // SEM o token "FII": a etapa 6 original não o reconhecia, a 6.1
  // reconhece pela expressão completa "Classe de Investimento
  // Imobiliário" (casada sem acento/caixa). bookValue R$ 10,13 (o
  // VP por cota que o Status Invest exibe); DY 15,79% (extremo —
  // tratado como atenção na nota, mas o critério conta na
  // cobertura); liquidez média baixíssima (R$ 1.186/dia) e, mesmo
  // assim, presente: a nota sai com 3/5.
  MAGM11: {
    symbol: 'MAGM11',
    longName: 'MAG Multiestrategia CLASSE De Investimento Imobiliario Responsabilidade Limitada',
    shortName: 'MAGM11',
    regularMarketPrice: 9.85,
    regularMarketChangePercent: 0,
    priceToBook: 0.97,
    defaultKeyStatistics: { dividendYield: 0.1579, bookValue: 10.13 },
    averageDailyVolume3Month: 1186,
    dividendsData: { cashDividends: recentMonthlyDividends(0.13, 12) },
  },
  // RJDA11: FII de verdade — o terceiro caso REAL da ETAPA 6, também
  // pelo token "FII" no nome oficial. Sem setor, sem campo de fundo,
  // fora do indicators e sem carteira (sem fixtures nas rotas v2).
  RJDA11: {
    symbol: 'RJDA11',
    longName: 'Rio Bravo Dívida Ativa FII',
    shortName: 'RJDA11',
    regularMarketPrice: 12.4,
    regularMarketChangePercent: -0.32,
    priceToBook: 0.88,
    defaultKeyStatistics: { dividendYield: 0.121, bookValue: 14.09 },
    averageDailyVolume3Month: 45000,
    dividendsData: { cashDividends: recentMonthlyDividends(0.125, 12) },
  },
  // AGRO11 (fixture): FIAGRO que NENHUMA sonda alcança — sem setor,
  // sem campo de fundo, fora do indicators e SEM carteira (diferente
  // dos FIAGROs das etapas 4–5, que a carteira confirmava). O nome
  // oficial completo o denuncia: "Fundo de Investimento nas Cadeias
  // Produtivas Agroindustriais" (etapa 6) — e o TIPO sai do nome:
  // Fiagro. Sem averageDailyVolume*: a liquidez vem do fallback da
  // etapa 5 (150.000 cotas × R$ 8,60 = R$ 1.290.000).
  AGRO11: {
    symbol: 'AGRO11',
    longName: 'Agro Vale Fundo de Investimento nas Cadeias Produtivas Agroindustriais',
    shortName: 'AGRO FIAGRO',
    regularMarketPrice: 8.6,
    regularMarketChangePercent: 0.22,
    regularMarketVolume: 150000,
    priceToBook: 0.94,
    defaultKeyStatistics: { dividendYield: 0.132, bookValue: 9.15 },
    dividendsData: { cashDividends: recentMonthlyDividends(0.095, 12) },
  },
  // IMOB11 (fixture): INCORPORADORA com "Imobiliária" no nome social
  // e ticker terminado em 11 (units) — o FALSO POSITIVO que a ETAPA 6
  // não pode cometer. O nome NÃO traz nenhuma expressão regulada
  // ("Fundo de Investimento Imobiliário", "Fiagro", a forma
  // agroindustrial) nem o token "FII": segue AÇÃO, com nota pelos
  // critérios de ação. As etapas 3–4 a sondam (sufixo 11) e as rotas
  // voltam vazias, como para qualquer ticker 11 não coberto.
  IMOB11: {
    symbol: 'IMOB11',
    longName: 'Construtora Horizonte Imobiliária S.A.',
    shortName: 'HORIZONTE ON',
    regularMarketPrice: 22.3,
    regularMarketChangePercent: 0.9,
    priceEarnings: 8.4,
    priceToBook: 1.35,
    defaultKeyStatistics: { dividendYield: 0.03 },
    financialData: { returnOnEquity: 0.14, profitMargins: 0.09, debtToEquity: 85 },
    averageDailyVolume3Month: 800000,
    summaryProfile: { sector: 'Real Estate', industry: 'Real Estate - Development' },
  },
  // BOVA11: ETF (fora de escopo por decisão de produto). Termina em
  // 11, então a etapa 3 SONDA a rota v2 — que responde { fiis: [] } —
  // e ele segue exatamente como antes: não-FII, nota suprimida por
  // cobertura 0, sem erro. E a ETAPA 6 também não o classifica:
  // "Fundo de Índice" não é nenhuma das expressões reguladas.
  BOVA11: {
    symbol: 'BOVA11',
    longName: 'iShares Ibovespa Fundo de Índice',
    regularMarketPrice: 105.3,
    regularMarketChangePercent: 0.4,
  },
  // CAGRO11 (fixture): FIAGRO na forma CURTA da CVM 175 — "Classe
  // Fiagro" no nome oficial (etapa 6.1). Idem AGRO11: sem setor, sem
  // campo de fundo, fora do indicators e sem carteira (sem fixtures
  // nas rotas v2). O tipo sai do nome: Fiagro.
  CAGRO11: {
    symbol: 'CAGRO11',
    longName: 'Campo Alto Classe Fiagro Responsabilidade Limitada',
    shortName: 'CAGRO11',
    regularMarketPrice: 9.4,
    regularMarketChangePercent: 0.15,
    priceToBook: 0.91,
    defaultKeyStatistics: { dividendYield: 0.128, bookValue: 10.33 },
    averageDailyVolume3Month: 62000,
    dividendsData: { cashDividends: recentMonthlyDividends(0.1, 12) },
  },
  // NAGRO11 (fixture): FIAGRO na forma LONGA da CVM 175 com "nas" —
  // "Classe de Investimento nas Cadeias Produtivas Agroindustriais"
  // (etapa 6.1). Sem o token "Fiagro" no nome: quem reconhece é a
  // expressão completa. Tipo: Fiagro.
  NAGRO11: {
    symbol: 'NAGRO11',
    longName: 'Agro Norte Classe de Investimento nas Cadeias Produtivas Agroindustriais',
    shortName: 'NAGRO11',
    regularMarketPrice: 10.2,
    regularMarketChangePercent: 0.05,
    priceToBook: 0.95,
    defaultKeyStatistics: { dividendYield: 0.119, bookValue: 10.74 },
    averageDailyVolume3Month: 48000,
    dividendsData: { cashDividends: recentMonthlyDividends(0.101, 12) },
  },
  // SAGRO11 (fixture): FIAGRO na forma LONGA da CVM 175 com "em" —
  // "Classe de Investimento em Cadeias Produtivas Agroindustriais"
  // (etapa 6.1). Tipo: Fiagro.
  SAGRO11: {
    symbol: 'SAGRO11',
    longName: 'Agro Sul Classe de Investimento em Cadeias Produtivas Agroindustriais Responsabilidade Limitada',
    shortName: 'SAGRO11',
    regularMarketPrice: 8.9,
    regularMarketChangePercent: -0.11,
    priceToBook: 0.89,
    defaultKeyStatistics: { dividendYield: 0.141, bookValue: 10.0 },
    averageDailyVolume3Month: 35000,
    dividendsData: { cashDividends: recentMonthlyDividends(0.105, 12) },
  },
  // FIDC11 (fixture): FIDC na forma da CVM 175 — "Classe de
  // Investimento em Direitos Creditórios". É OUTRO regime (fora de
  // escopo): a ETAPA 6.1 NÃO pode classificá-lo como FII/FIAGRO,
  // embora o nome comece parecido com as formas de fundo. Sem setor,
  // sem campo de fundo e sem fixtures nas rotas v2: segue não-FII.
  FIDC11: {
    symbol: 'FIDC11',
    longName: 'Recebíveis Exemplo Classe de Investimento em Direitos Creditórios Responsabilidade Limitada',
    shortName: 'FIDC11',
    regularMarketPrice: 10.0,
    regularMarketChangePercent: 0.02,
    priceToBook: 1.0,
    defaultKeyStatistics: { dividendYield: 0.13, bookValue: 10.0 },
    averageDailyVolume3Month: 25000,
    dividendsData: { cashDividends: recentMonthlyDividends(0.108, 12) },
  },
  // CIDX11 (fixture): ETF na forma da CVM 175 — "Classe de Índice".
  // NÃO é expressão regulada de FII/FIAGRO: a ETAPA 6.1 não o
  // classifica, como já não classificava o "Fundo de Índice" do
  // BOVA11. Segue não-FII, sem erro.
  CIDX11: {
    symbol: 'CIDX11',
    longName: 'Exemplo Classe de Índice Ibovespa',
    shortName: 'CIDX11',
    regularMarketPrice: 98.7,
    regularMarketChangePercent: 0.31,
  },
  // TROC4: a fonte devolve o símbolo ERRADO de propósito (trava anti-bug).
  TROC4: {
    symbol: 'PETR4',
    longName: 'Símbolo trocado de propósito',
    regularMarketPrice: 10,
  },
};

/* ------- fixtures das rotas v2 de FII (carteira detalhada / CVM) -------- */
/*
 * Espelham os schemas reais de /api/v2/fii/properties e
 * /api/v2/fii/portfolio (conferidos na API pública da brapi):
 * - HGLG11: tijolo com 2 imóveis, 2 CRIs e 1 fundo investido;
 * - HCTR11: papel com 3 CRIs (emissores) e nenhum imóvel;
 * - KNRI11: SEM fixture — as rotas v2 respondem { fiis: [] } (fundo sem
 *   detalhe na fonte: a análise não pode quebrar);
 * - MXRF11: as DUAS rotas devolvem o símbolo ERRADO (HGLG11) de
 *   propósito — o detalhe divergente tem de ser ignorado;
 * - FALL11: a rota /properties diverge (OUTRO11) e a /portfolio está
 *   certa — a lista de imóveis tem de vir da carteira (fallback).
 */

const MOCK_PROP_A = {
  name: 'Galpão Logístico A', identifier: 'prop-a',
  address: 'Rodovia Anhanguera, km 28, Cajamar/SP',
  propertyClass: 'Imóveis para renda acabados',
  area: 100000, unitCount: 1, vacancyRate: 0, delinquencyRate: 0,
  revenueShare: 0.6, leasedRate: null, soldRate: null, confidential: false,
};
const MOCK_PROP_B = {
  name: 'Galpão Logístico B', identifier: 'prop-b',
  address: 'Av. das Indústrias, 500, Extrema/MG',
  propertyClass: 'Imóveis para renda acabados',
  area: 50000, unitCount: 2, vacancyRate: 0.1, delinquencyRate: null,
  revenueShare: 0.4, leasedRate: null, soldRate: null, confidential: false,
};

const MOCK_FII_PROPERTIES = {
  HGLG11: {
    symbol: 'HGLG11', cnpj: '00000000000100', referenceDate: '2026-09-30', version: 1,
    summary: { count: 2, totalArea: 150000, vacancyRate: 0.05, averageVacancyRate: 0.04, propertiesWithVacancy: 2 },
    properties: [MOCK_PROP_A, MOCK_PROP_B],
  },
  HCTR11: {
    symbol: 'HCTR11', cnpj: '00000000000200', referenceDate: '2026-09-30', version: 1,
    summary: { count: 0, totalArea: 0, vacancyRate: null, averageVacancyRate: null, propertiesWithVacancy: 0 },
    properties: [],
  },
  MXRF11: { symbol: 'HGLG11', referenceDate: '2026-09-30', version: 1, summary: { count: 2, totalArea: 150000 }, properties: [MOCK_PROP_A, MOCK_PROP_B] },
  FALL11: { symbol: 'OUTRO11', referenceDate: '2026-09-30', version: 1, summary: { count: 9, totalArea: 9 }, properties: [] },
  // CPTS11 (FoF): nenhum imóvel e vacância consolidada null — a
  // vacância de um fundo de fundos falta LEGITIMAMENTE.
  CPTS11: {
    symbol: 'CPTS11', cnpj: '00000000001000', referenceDate: '2026-09-30', version: 1,
    summary: { count: 0, totalArea: 0, vacancyRate: null, averageVacancyRate: null, propertiesWithVacancy: 0 },
    properties: [],
  },
  // BTCI11 (papel): nenhum imóvel — vacância consolidada null.
  BTCI11: {
    symbol: 'BTCI11', cnpj: '00000000001400', referenceDate: '2026-09-30', version: 1,
    summary: { count: 0, totalArea: 0, vacancyRate: null, averageVacancyRate: null, propertiesWithVacancy: 0 },
    properties: [],
  },
  // VGIA11 (FIAGRO de papel): nenhum imóvel — vacância consolidada null.
  VGIA11: {
    symbol: 'VGIA11', cnpj: '00000000001700', referenceDate: '2026-09-30', version: 1,
    summary: { count: 0, totalArea: 0, vacancyRate: null, averageVacancyRate: null, propertiesWithVacancy: 0 },
    properties: [],
  },
  // KNCA11/SNAG11/RZAG11 (FIAGROs de papel, etapa 5): idem — nenhum
  // imóvel, vacância consolidada null.
  KNCA11: {
    symbol: 'KNCA11', cnpj: '00000000002000', referenceDate: '2026-09-30', version: 1,
    summary: { count: 0, totalArea: 0, vacancyRate: null, averageVacancyRate: null, propertiesWithVacancy: 0 },
    properties: [],
  },
  SNAG11: {
    symbol: 'SNAG11', cnpj: '00000000002100', referenceDate: '2026-09-30', version: 1,
    summary: { count: 0, totalArea: 0, vacancyRate: null, averageVacancyRate: null, propertiesWithVacancy: 0 },
    properties: [],
  },
  RZAG11: {
    symbol: 'RZAG11', cnpj: '00000000002200', referenceDate: '2026-09-30', version: 1,
    summary: { count: 0, totalArea: 0, vacancyRate: null, averageVacancyRate: null, propertiesWithVacancy: 0 },
    properties: [],
  },
};

const MOCK_FII_PORTFOLIO = {
  HGLG11: {
    symbol: 'HGLG11', cnpj: '00000000000100', referenceDate: '2026-09-30', version: 1,
    summary: {
      totalItems: 5, declaredValue: 400000,
      properties: { count: 2, totalArea: 150000, vacancyRate: 0.05 },
      financialAssets: { count: 2, declaredValue: 400000 },
      lands: { count: 0, totalArea: null }, rights: { count: 0, declaredValue: null },
    },
    allocations: [
      { assetClass: 'real_estate', count: 2, value: null },
      { assetClass: 'cri', count: 2, value: 300000 },
      { assetClass: 'fii', count: 1, value: 100000 },
    ],
    properties: [MOCK_PROP_A, MOCK_PROP_B],
    financialAssets: [
      { assetClass: 'cri', name: 'SECURITIZADORA X - CRI - 123', issuer: 'SECURITIZADORA X', issuerCnpj: '00000000000300', identifier: 'fa-1', quantity: 100, value: 200000, issue: '1', series: '1', ticker: null, maturityDate: null, confidential: false },
      { assetClass: 'cri', name: 'SECURITIZADORA Y - CRI - 456', issuer: 'SECURITIZADORA Y', issuerCnpj: '00000000000400', identifier: 'fa-2', quantity: 50, value: 100000, issue: '2', series: '1', ticker: null, maturityDate: null, confidential: false },
    ],
    fundHoldings: [
      { assetClass: 'fii', name: 'XPML11 - XP Malls FII', issuer: 'XPML11 - XP Malls FII', issuerCnpj: '00000000000500', identifier: 'fh-1', quantity: 1000, value: 100000, issue: null, series: null, ticker: null, maturityDate: null, confidential: false },
    ],
    lands: [],
    rights: [],
  },
  HCTR11: {
    symbol: 'HCTR11', cnpj: '00000000000200', referenceDate: '2026-09-30', version: 1,
    summary: {
      totalItems: 3, declaredValue: 1000000,
      properties: { count: 0, totalArea: 0, vacancyRate: null },
      financialAssets: { count: 3, declaredValue: 1000000 },
      lands: { count: 0, totalArea: null }, rights: { count: 0, declaredValue: null },
    },
    allocations: [
      { assetClass: 'cri', count: 3, value: 900000 },
      { assetClass: 'lci', count: 1, value: 100000 },
    ],
    properties: [],
    financialAssets: [
      { assetClass: 'cri', name: 'SECURITIZADORA A - CRI - 789', issuer: 'SECURITIZADORA A', issuerCnpj: '00000000000600', identifier: 'fa-a', quantity: 500, value: 500000, issue: '3', series: '1', ticker: null, maturityDate: '2030-01-15', confidential: false },
      { assetClass: 'cri', name: 'SECURITIZADORA B - CRI - 790', issuer: 'SECURITIZADORA B', issuerCnpj: '00000000000700', identifier: 'fa-b', quantity: 300, value: 300000, issue: '4', series: '1', ticker: null, maturityDate: null, confidential: false },
      { assetClass: 'cri', name: 'SECURITIZADORA C - CRI - 791', issuer: 'SECURITIZADORA C', issuerCnpj: '00000000000800', identifier: 'fa-c', quantity: 200, value: 200000, issue: '5', series: '1', ticker: null, maturityDate: null, confidential: false },
    ],
    fundHoldings: [],
    lands: [],
    rights: [],
  },
  FALL11: {
    symbol: 'FALL11', cnpj: '00000000000900', referenceDate: '2026-06-30', version: 1,
    summary: {
      totalItems: 1, declaredValue: 50000,
      properties: { count: 1, totalArea: 1000, vacancyRate: 0 },
      financialAssets: { count: 0, declaredValue: 0 },
      lands: { count: 0, totalArea: null }, rights: { count: 0, declaredValue: null },
    },
    allocations: [{ assetClass: 'real_estate', count: 1, value: null }],
    properties: [{
      name: 'Imóvel Único', identifier: 'prop-u',
      address: 'Rua Um, 1, São Paulo/SP',
      propertyClass: 'Imóveis para renda acabados',
      area: 1000, unitCount: 1, vacancyRate: 0, delinquencyRate: 0,
      revenueShare: 1, leasedRate: null, soldRate: null, confidential: false,
    }],
    financialAssets: [],
    fundHoldings: [],
    lands: [],
    rights: [],
  },
  MXRF11: { symbol: 'HGLG11', referenceDate: '2026-09-30', version: 1, summary: { totalItems: 5, declaredValue: 400000 }, allocations: [], properties: [MOCK_PROP_A], financialAssets: [], fundHoldings: [], lands: [], rights: [] },
  // CPTS11 (FoF, espelhando o caso real): 108 itens no informe —
  // 95 cotas de outros FIIs + 12 CRIs + 1 cota de fundo; alocações
  // 76,16% em FIIs e 23,83% em CRIs.
  CPTS11: {
    symbol: 'CPTS11', cnpj: '00000000001000', referenceDate: '2026-09-30', version: 1,
    summary: {
      totalItems: 108, declaredValue: 100000000,
      properties: { count: 0, totalArea: 0, vacancyRate: null },
      financialAssets: { count: 13, declaredValue: 23840000 },
      lands: { count: 0, totalArea: null }, rights: { count: 0, declaredValue: null },
    },
    allocations: [
      { assetClass: 'fii', count: 95, value: 76160000 },
      { assetClass: 'cri', count: 12, value: 23830000 },
      { assetClass: 'fund_share', count: 1, value: 10000 },
    ],
    properties: [],
    financialAssets: [
      { assetClass: 'cri', name: 'SECURITIZADORA Z - CRI - 999', issuer: 'SECURITIZADORA Z', issuerCnpj: '00000000001100', identifier: 'fa-z', quantity: 10, value: 15000000, issue: '9', series: '1', ticker: null, maturityDate: '2032-06-15', confidential: false },
      { assetClass: 'cri', name: 'SECURITIZADORA W - CRI - 998', issuer: 'SECURITIZADORA W', issuerCnpj: '00000000001200', identifier: 'fa-w', quantity: 5, value: 8830000, issue: '8', series: '1', ticker: null, maturityDate: null, confidential: false },
    ],
    fundHoldings: [
      { assetClass: 'fii', name: 'HGLG11 - CSHG Logística FII', issuer: 'HGLG11 - CSHG Logística FII', issuerCnpj: '00000000000100', identifier: 'fh-hglg', quantity: 100, value: 20000000, issue: null, series: null, ticker: 'HGLG11', maturityDate: null, confidential: false },
      { assetClass: 'fii', name: 'KNRI11 - Kinea Renda Imobiliária FII', issuer: 'KNRI11 - Kinea Renda Imobiliária FII', issuerCnpj: '00000000001300', identifier: 'fh-knri', quantity: 100, value: 18000000, issue: null, series: null, ticker: 'KNRI11', maturityDate: null, confidential: false },
    ],
    lands: [],
    rights: [],
  },
  // BTCI11 (papel, espelhando o caso real): 42 itens no informe —
  // 40 CRIs + 2 LCIs; nenhum imóvel.
  BTCI11: {
    symbol: 'BTCI11', cnpj: '00000000001400', referenceDate: '2026-09-30', version: 1,
    summary: {
      totalItems: 42, declaredValue: 980000000,
      properties: { count: 0, totalArea: 0, vacancyRate: null },
      financialAssets: { count: 40, declaredValue: 950000000 },
      lands: { count: 0, totalArea: null }, rights: { count: 0, declaredValue: null },
    },
    allocations: [
      { assetClass: 'cri', count: 40, value: 950000000 },
      { assetClass: 'lci', count: 2, value: 30000000 },
    ],
    properties: [],
    financialAssets: [
      { assetClass: 'cri', name: 'SECURITIZADORA P - CRI - 111', issuer: 'SECURITIZADORA P', issuerCnpj: '00000000001500', identifier: 'fa-p', quantity: 800, value: 600000000, issue: '1', series: '1', ticker: null, maturityDate: '2031-03-20', confidential: false },
      { assetClass: 'cri', name: 'SECURITIZADORA Q - CRI - 222', issuer: 'SECURITIZADORA Q', issuerCnpj: '00000000001600', identifier: 'fa-q', quantity: 400, value: 350000000, issue: '2', series: '1', ticker: null, maturityDate: null, confidential: false },
    ],
    fundHoldings: [],
    lands: [],
    rights: [],
  },
  // VGIA11 (FIAGRO de papel, espelhando o caso real): 28 itens no
  // informe — 26 CRAs + 2 LCAs; nenhum imóvel. É ESTA carteira que a
  // etapa 4 usa para confirmar o fundo (o indicators não o conhece).
  VGIA11: {
    symbol: 'VGIA11', cnpj: '00000000001700', referenceDate: '2026-09-30', version: 1,
    summary: {
      totalItems: 28, declaredValue: 320000000,
      properties: { count: 0, totalArea: 0, vacancyRate: null },
      financialAssets: { count: 28, declaredValue: 320000000 },
      lands: { count: 0, totalArea: null }, rights: { count: 0, declaredValue: null },
    },
    allocations: [
      { assetClass: 'cra', count: 26, value: 300000000 },
      { assetClass: 'lca', count: 2, value: 20000000 },
    ],
    properties: [],
    financialAssets: [
      { assetClass: 'cra', name: 'SECURITIZADORA AGRO - CRA - 001', issuer: 'SECURITIZADORA AGRO', issuerCnpj: '00000000001800', identifier: 'fa-cra1', quantity: 900, value: 180000000, issue: '1', series: '1', ticker: null, maturityDate: '2030-05-10', confidential: false },
      { assetClass: 'cra', name: 'SECURITIZADORA CAMPO - CRA - 002', issuer: 'SECURITIZADORA CAMPO', issuerCnpj: '00000000001900', identifier: 'fa-cra2', quantity: 600, value: 120000000, issue: '2', series: '1', ticker: null, maturityDate: null, confidential: false },
    ],
    fundHoldings: [],
    lands: [],
    rights: [],
  },
  // KNCA11 (FIAGRO de papel, espelhando o caso real da ETAPA 5):
  // 35 itens no informe — 33 CRAs + 2 LCAs; nenhum imóvel. É esta
  // carteira que a etapa 4 usa para confirmar o fundo.
  KNCA11: {
    symbol: 'KNCA11', cnpj: '00000000002000', referenceDate: '2026-09-30', version: 1,
    summary: {
      totalItems: 35, declaredValue: 210000000,
      properties: { count: 0, totalArea: 0, vacancyRate: null },
      financialAssets: { count: 33, declaredValue: 210000000 },
      lands: { count: 0, totalArea: null }, rights: { count: 0, declaredValue: null },
    },
    allocations: [
      { assetClass: 'cra', count: 33, value: 200000000 },
      { assetClass: 'lca', count: 2, value: 10000000 },
    ],
    properties: [],
    financialAssets: [
      { assetClass: 'cra', name: 'SECURITIZADORA TERRA - CRA - 101', issuer: 'SECURITIZADORA TERRA', issuerCnpj: '00000000002300', identifier: 'fa-terra', quantity: 700, value: 120000000, issue: '1', series: '1', ticker: null, maturityDate: '2030-08-15', confidential: false },
      { assetClass: 'cra', name: 'SECURITIZADORA SAFRA - CRA - 102', issuer: 'SECURITIZADORA SAFRA', issuerCnpj: '00000000002400', identifier: 'fa-safra', quantity: 500, value: 80000000, issue: '2', series: '1', ticker: null, maturityDate: null, confidential: false },
    ],
    fundHoldings: [],
    lands: [],
    rights: [],
  },
  // SNAG11 (FIAGRO de papel): 22 itens — 20 CRAs + 2 LCAs. A
  // carteira classifica o fundo (etapa 4); a liquidez é que falta.
  SNAG11: {
    symbol: 'SNAG11', cnpj: '00000000002100', referenceDate: '2026-09-30', version: 1,
    summary: {
      totalItems: 22, declaredValue: 90000000,
      properties: { count: 0, totalArea: 0, vacancyRate: null },
      financialAssets: { count: 22, declaredValue: 90000000 },
      lands: { count: 0, totalArea: null }, rights: { count: 0, declaredValue: null },
    },
    allocations: [
      { assetClass: 'cra', count: 20, value: 85000000 },
      { assetClass: 'lca', count: 2, value: 5000000 },
    ],
    properties: [],
    financialAssets: [
      { assetClass: 'cra', name: 'SECURITIZADORA SOLO - CRA - 201', issuer: 'SECURITIZADORA SOLO', issuerCnpj: '00000000002500', identifier: 'fa-solo', quantity: 300, value: 50000000, issue: '1', series: '1', ticker: null, maturityDate: '2029-11-30', confidential: false },
    ],
    fundHoldings: [],
    lands: [],
    rights: [],
  },
  // RZAG11 (FIAGRO de papel): 18 itens — 18 CRAs. Idem SNAG11:
  // a carteira classifica; o volume zerado não gera liquidez.
  RZAG11: {
    symbol: 'RZAG11', cnpj: '00000000002200', referenceDate: '2026-09-30', version: 1,
    summary: {
      totalItems: 18, declaredValue: 60000000,
      properties: { count: 0, totalArea: 0, vacancyRate: null },
      financialAssets: { count: 18, declaredValue: 60000000 },
      lands: { count: 0, totalArea: null }, rights: { count: 0, declaredValue: null },
    },
    allocations: [
      { assetClass: 'cra', count: 18, value: 60000000 },
    ],
    properties: [],
    financialAssets: [
      { assetClass: 'cra', name: 'SECURITIZADORA PLANTA - CRA - 301', issuer: 'SECURITIZADORA PLANTA', issuerCnpj: '00000000002600', identifier: 'fa-planta', quantity: 250, value: 35000000, issue: '1', series: '1', ticker: null, maturityDate: null, confidential: false },
    ],
    fundHoldings: [],
    lands: [],
    rights: [],
  },
};

/* ----- fixtures da rota v2 /fii/indicators (schema real da brapi) ----- */
/*
 * - CPTS11: indicadores COMPLETOS (é deles que a análise corrigida se
 *   alimenta: P/VP, DY 12m, valor patrimonial por cota, patrimônio,
 *   ativo total → alavancagem derivada de 17,00%, cotistas, tipo fof);
 * - HGLG11: valores de propósito DIFERENTES dos da cotação (P/VP 0,50,
 *   DY 50%) — a cotação é a fonte primária e TEM de vencer; a rota só
 *   preenche o que falta (valor patrimonial, patrimônio, cotistas);
 * - BTCI11 e VGIA11: SEM fixture DE PROPÓSITO — medido em produção,
 *   a rota de indicators NÃO devolve esses fundos (a rota responde
 *   { fiis: [] }); quem os classifica é a ETAPA 4, pela carteira do
 *   informe da CVM. Manter a ausência aqui é o que torna as seções
 *   [21] e [23] fiéis ao caso real;
 * - KNCA11, SNAG11 e RZAG11 (ETAPA 5): idem — SEM fixture aqui; a
 *   classificação vem da carteira (etapa 4) e o que muda entre eles
 *   é só o volume da cotação (seções [24] e [25]);
 * - STAY11, MAGM11, RJDA11, AGRO11 e IMOB11 (ETAPA 6): idem — SEM
 *   fixture aqui NEM no portfolio; quem decide é o nome oficial da
 *   cotação (seção [26]);
 * - CAGRO11, NAGRO11, SAGRO11, FIDC11 e CIDX11 (ETAPA 6.1): idem —
 *   SEM fixture aqui NEM no portfolio; quem decide é o nome oficial
 *   na forma "Classe" da CVM 175 (seção [28]);
 * - demais tickers: sem fixture — a rota responde { fiis: [] } e a
 *   análise segue só com a cotação, como antes.
 */
const MOCK_FII_INDICATORS = {
  CPTS11: {
    symbol: 'CPTS11', asOfDate: '2026-11-30', price: 6.54,
    navPerShare: 6.88, priceToNav: 0.95, dividendYield12m: 0.101,
    dividendYield1m: 0.0084, monthlyReturn: 0.012,
    totalInvestors: 152340, sharesOutstanding: 51234567,
    equity: 352500000, totalAssets: 412425000,
    segmentType: 'fof', segmentoAtuacao: 'Multicategoria',
    tipoGestao: 'Ativa', mandate: 'Renda',
    name: 'Capitânia Securities II FII',
  },
  HGLG11: {
    symbol: 'HGLG11', asOfDate: '2026-11-30', price: 160.2,
    navPerShare: 168.42, priceToNav: 0.5, dividendYield12m: 0.5,
    dividendYield1m: 0.006, monthlyReturn: 0.01,
    totalInvestors: 450000, sharesOutstanding: 23232323,
    equity: 3900000000, totalAssets: 4200000000,
    segmentType: 'tijolo', segmentoAtuacao: 'Logística',
    tipoGestao: 'Ativa', mandate: 'Renda',
    name: 'CSHG Logística FII',
  },
};

// Contador de consultas à rota /v2/fii/indicators por símbolo —
// prova quem a classificação sondou (etapas 2/3) e, principalmente,
// quem ela NÃO sondou (ações comuns: nenhuma consulta extra).
const MOCK_INDICATOR_CALLS = {};

// Contador de consultas à rota /v2/fii/portfolio por símbolo —
// prova a sonda da ETAPA 4 e o REAPROVEITAMENTO da carteira: quem é
// classificado pela sonda paga exatamente 1 chamada (a mesma que
// monta o payload), e ações comuns pagam 0.
const MOCK_PORTFOLIO_CALLS = {};

function startMockBrapi() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://mock');
      const sendJson = (obj) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(obj));
      };
      if (u.pathname.endsWith('/v2/fii/indicators')) {
        const sym = u.searchParams.get('symbols');
        MOCK_INDICATOR_CALLS[sym] = (MOCK_INDICATOR_CALLS[sym] || 0) + 1;
        const fx = MOCK_FII_INDICATORS[sym];
        return sendJson(fx ? { fiis: [fx] } : { fiis: [] });
      }
      if (u.pathname.endsWith('/v2/fii/properties')) {
        const fx = MOCK_FII_PROPERTIES[u.searchParams.get('symbols')];
        return sendJson(fx ? { fiis: [fx] } : { fiis: [] });
      }
      if (u.pathname.endsWith('/v2/fii/portfolio')) {
        const sym = u.searchParams.get('symbols');
        MOCK_PORTFOLIO_CALLS[sym] = (MOCK_PORTFOLIO_CALLS[sym] || 0) + 1;
        const fx = MOCK_FII_PORTFOLIO[sym];
        return sendJson(fx ? { fiis: [fx] } : { fiis: [] });
      }
      const m = u.pathname.match(/\/quote\/([A-Z0-9]+)$/);
      const quote = m && MOCK_QUOTES[m[1]];
      res.writeHead(quote ? 200 : 404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(quote ? { results: [quote] } : { error: 'not found' }));
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

/* ------------------------------ processo filho ----------------------------- */

function startApp(env) {
  return new Promise((resolve, reject) => {
    // Valor undefined numa chave = REMOVER a variável do ambiente do
    // filho (garante, por exemplo, uma instância SEM OWNER_UNLOCK_CODE
    // mesmo se o ambiente de quem roda a suíte tiver a variável).
    const childEnv = { ...process.env };
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) delete childEnv[k];
      else childEnv[k] = v;
    }
    const child = spawn('node', [path.join(ROOT, 'server.js')], {
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const onData = (d) => {
      out += d;
      const m = out.match(/ouvindo na porta (\d+)/);
      if (m) resolve({ child, port: Number(m[1]) });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => reject(new Error(`server.js saiu cedo (código ${code}): ${out}`)));
    setTimeout(() => reject(new Error('server.js não subiu a tempo')), 10000);
  });
}

async function waitReady(port) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/usage`);
      if (r.ok) return;
    } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('servidor não respondeu');
}

/* --------------------------------- asserções ------------------------------- */

// O Intl do Node separa "R$" do valor com espaço NÃO-quebrável (U+00A0)
// nas strings de moeda — as comparações de display usam ele de forma
// explícita para não depender de caractere invisível no fonte.
const NBSP = '\u00A0';

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${extra !== undefined ? ` — recebido: ${JSON.stringify(extra)}` : ''}`);
  }
}

async function getJson(port, route, deviceId, extraHeaders) {
  const headers = { ...(extraHeaders || {}) };
  if (deviceId) headers['X-Device-Id'] = deviceId;
  const res = await fetch(`http://127.0.0.1:${port}${route}`, { headers });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

/* ----------------------------------- main ---------------------------------- */

(async () => {
  const mock = await startMockBrapi();
  const mockBase = `http://127.0.0.1:${mock.address().port}/api`;

  const appPort = 3471;
  const { child } = await startApp({
    PORT: String(appPort),
    BRAPI_TOKEN: 'chave-de-teste',
    BRAPI_BASE_URL: mockBase,
    FREE_DAILY_LIMIT: '5',
  });
  await waitReady(appPort);

  const H = 'teste-hibrido';

  try {
    console.log('\n[1] Híbrido — 1ª análise do dia (degustação) vem COMPLETA');
    const petr = await getJson(appPort, '/api/analyze?ticker=PETR4', H);
    check('HTTP 200', petr.status === 200, petr.status);
    check('plan = free', petr.body.plan === 'free', petr.body.plan);
    check('símbolo exato', petr.body.symbol === 'PETR4', petr.body.symbol);
    check('preço com 2 casas decimais (fmtPrice): R$ 38,50', petr.body.priceDisplay === `R$${NBSP}38,50`, petr.body.priceDisplay);
    check('tasting = true', petr.body.tasting === true, petr.body.tasting);
    check('locked = null na degustação', petr.body.locked === null, petr.body.locked);
    check('nota presente com justificativa curta', typeof petr.body.score.score === 'number' && typeof petr.body.score.summary === 'string' && petr.body.score.summary.length > 0);
    check('whatMoves ENVIADO (completo)', petr.body.score.whatMoves !== null && typeof petr.body.score.whatMoves === 'object', petr.body.score.whatMoves);
    check('criteria ENVIADO (completo)', Array.isArray(petr.body.score.criteria) && petr.body.score.criteria.length > 0, petr.body.score.criteria);
    check('detailsLocked ausente/falso na degustação', !petr.body.score.detailsLocked, petr.body.score.detailsLocked);
    check('usage marca a degustação em PETR4', petr.body.usage.tastingUsed === true && petr.body.usage.tastingSymbol === 'PETR4', petr.body.usage);
    check('usage: 1 de 5 usados', petr.body.usage.used === 1 && petr.body.usage.remaining === 4, petr.body.usage);

    console.log('\n[2] Revisita ao ativo da degustação — continua COMPLETA (mesmo do cache)');
    const petr2 = await getJson(appPort, '/api/analyze?ticker=PETR4', H);
    check('cached = true', petr2.body.cached === true, petr2.body.cached);
    check('tasting = true na revisita', petr2.body.tasting === true, petr2.body.tasting);
    check('revisita completa (whatMoves presente)', petr2.body.score.whatMoves !== null);
    check('revisita não consumiu vaga nova', petr2.body.usage.used === 1, petr2.body.usage);

    console.log('\n[3] Híbrido — 2ª análise do dia vem PARCIAL (recorte do gating)');
    const vale = await getJson(appPort, '/api/analyze?ticker=VALE3', H);
    check('HTTP 200', vale.status === 200, vale.status);
    check('plan = free, tasting = false', vale.body.plan === 'free' && vale.body.tasting === false, { plan: vale.body.plan, tasting: vale.body.tasting });
    check('whatMoves NÃO enviado (null)', vale.body.score.whatMoves === null, vale.body.score.whatMoves);
    check('criteria NÃO enviado (vazio)', Array.isArray(vale.body.score.criteria) && vale.body.score.criteria.length === 0);
    check('score.detailsLocked = true', vale.body.score.detailsLocked === true);
    check('locked.whatMoves = true', vale.body.locked && vale.body.locked.whatMoves === true);
    check('locked.scoreDetails = true', vale.body.locked && vale.body.locked.scoreDetails === true);
    check('pontos resumidos (pros ≤ 2, cons ≤ 2, warnings ≤ 1)',
      vale.body.score.pros.length <= 2 && vale.body.score.cons.length <= 2 && vale.body.score.warnings.length <= 1,
      { pros: vale.body.score.pros.length, cons: vale.body.score.cons.length, warnings: vale.body.score.warnings.length });
    check('indicadores principais presentes', vale.body.indicators.some((i) => i.key === 'pl') && vale.body.indicators.some((i) => i.key === 'roe'));
    check('degustação continua sendo PETR4', vale.body.usage.tastingSymbol === 'PETR4', vale.body.usage);

    console.log('\n[4] Híbrido — FII fora da degustação: painel completo bloqueado');
    const fii = await getJson(appPort, '/api/analyze?ticker=HGLG11', H);
    check('HTTP 200', fii.status === 200, fii.status);
    check('é FII', fii.body.isFii === true);
    check('tasting = false', fii.body.tasting === false, fii.body.tasting);
    check('fiiPanel = { locked: true }, sem dados', fii.body.fiiPanel && fii.body.fiiPanel.locked === true && !('vacancy' in fii.body.fiiPanel), fii.body.fiiPanel);
    check('locked.fiiPanel = true', fii.body.locked && fii.body.locked.fiiPanel === true);
    check('carteira detalhada NÃO enviada no parcial (fiiPortfolio = null)', fii.body.fiiPortfolio === null, fii.body.fiiPortfolio);
    check('locked.fiiPortfolio = true', fii.body.locked && fii.body.locked.fiiPortfolio === true, fii.body.locked);
    const indKeys = fii.body.indicators.map((i) => i.key);
    check('indicadores do painel fora da grade (assetsCount/fundType)', !indKeys.includes('assetsCount') && !indKeys.includes('fundType'), indKeys);
    check('indicadores principais do FII presentes (pvp/dy/vacancy)', indKeys.includes('pvp') && indKeys.includes('dy') && indKeys.includes('vacancy'), indKeys);

    console.log('\n[5] /api/usage — estado da degustação do dia');
    const uH = await getJson(appPort, '/api/usage', H);
    check('tastingUsed = true, tastingSymbol = PETR4', uH.body.tastingUsed === true && uH.body.tastingSymbol === 'PETR4', uH.body);
    check('used = 3 (PETR4, VALE3, HGLG11)', uH.body.used === 3, uH.body);
    const uFresh = await getJson(appPort, '/api/usage', 'teste-uso-novo');
    check('visitante novo: tastingUsed = false, tastingSymbol = null', uFresh.body.tastingUsed === false && uFresh.body.tastingSymbol === null, uFresh.body);

    console.log('\n[6] Comparador — recusado para não-assinante, sem consumir vagas');
    const usageBefore = await getJson(appPort, '/api/usage', H);
    const cmp = await getJson(appPort, '/api/compare?a=PETR4&b=VALE3', H);
    check('HTTP 402', cmp.status === 402, cmp.status);
    check('erro paywall', cmp.body.error && cmp.body.error.type === 'paywall', cmp.body.error);
    check("feature = 'compare'", cmp.body.error && cmp.body.error.feature === 'compare', cmp.body.error);
    const usageAfter = await getJson(appPort, '/api/usage', H);
    check('comparador recusado NÃO consumiu análises', usageAfter.body.used === usageBefore.body.used, { antes: usageBefore.body.used, depois: usageAfter.body.used });

    console.log('\n[7] Limite diário (5 distintos): 6º ativo é paywall; degustação segue aberta');
    const a4 = await getJson(appPort, '/api/analyze?ticker=BBAS3', H);
    const a5 = await getJson(appPort, '/api/analyze?ticker=ITUB4', H);
    const a6 = await getJson(appPort, '/api/analyze?ticker=MGLU3', H);
    check('4º e 5º ativos distintos: 200 (parciais)', a4.status === 200 && a5.status === 200 && a4.body.tasting === false && a5.body.tasting === false, { a4: a4.status, a5: a5.status });
    check('6º ativo distinto: 402 paywall', a6.status === 402 && a6.body.error.type === 'paywall', a6.status);
    const aRepeat = await getJson(appPort, '/api/analyze?ticker=PETR4', H);
    check('revisita à degustação após o limite: 200 e COMPLETA', aRepeat.status === 200 && aRepeat.body.tasting === true && aRepeat.body.score.whatMoves !== null, { status: aRepeat.status, tasting: aRepeat.body.tasting });

    console.log('\n[8] Trava anti-bug (e erro não consome vaga nem degustação)');
    const troc = await getJson(appPort, '/api/analyze?ticker=TROC4', 'teste-trava');
    check('símbolo trocado: 502 symbol_mismatch', troc.status === 502 && troc.body.error.type === 'symbol_mismatch', { status: troc.status, body: troc.body });
    const bad = await getJson(appPort, '/api/analyze?ticker=XX', 'teste-trava');
    check('código inválido: 400', bad.status === 400, bad.status);
    const uTrava = await getJson(appPort, '/api/usage', 'teste-trava');
    check('análise com erro NÃO consumiu vaga nem a degustação', uTrava.body.used === 0 && uTrava.body.tastingUsed === false, uTrava.body);
    const petrTrava = await getJson(appPort, '/api/analyze?ticker=PETR4', 'teste-trava');
    check('1ª análise válida após o erro é a degustação (completa)', petrTrava.status === 200 && petrTrava.body.tasting === true, { status: petrTrava.status, tasting: petrTrava.body.tasting });

    console.log('\n[9] /api/config — anúncios desligados por padrão');
    const cfg = await getJson(appPort, '/api/config');
    check('ads.enabled = false', cfg.body.ads && cfg.body.ads.enabled === false, cfg.body.ads);
    check('slots vazios quando desligado', cfg.body.ads.slots.search === '' && cfg.body.ads.slots.result === '');

    console.log('\n[10] Assinatura (stub honesto do Play Billing)');
    const st = await getJson(appPort, '/api/subscription/status', H);
    check('status: plan free, trial 7 dias', st.body.plan === 'free' && st.body.trialDays === 7, st.body);
    const verifyRes = await fetch(`http://127.0.0.1:${appPort}/api/subscription/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Id': H },
      body: JSON.stringify({ purchaseToken: 'token-falso' }),
    });
    const verifyBody = await verifyRes.json().catch(() => null);
    check('verify: 501 play_billing_not_configured', verifyRes.status === 501 && verifyBody.error.type === 'play_billing_not_configured', { status: verifyRes.status, body: verifyBody });

    console.log('\n[11] Front: app em /app (paywall, preços, degustação), institucional em /, manifest');
    const homeRes = await fetch(`http://127.0.0.1:${appPort}/app`);
    const home = await homeRes.text();
    check('/app responde 200 (o aplicativo)', homeRes.status === 200, homeRes.status);
    check('/app é o app (formulário de busca presente)', home.includes('id="searchForm"'));
    check('paywall cita R$ 9,90 (fundador)', home.includes('R$ 9,90'));
    check('paywall cita 500 primeiros', home.includes('500 primeiros'));
    check('paywall cita R$ 19,90 (cheio)', home.includes('R$ 19,90'));
    check('paywall (Rota A): título "O Bolsavê Premium está chegando"', home.includes('O Bolsavê Premium está chegando'));
    check('paywall (Rota A): subtítulo "Assinatura em breve, pela Play Store"', home.includes('Assinatura em breve, pela Play Store'));
    check('paywall (Rota A): botão desativado "Premium em breve"', home.includes('id="subscribeBtn" class="subscribe-btn" disabled') && home.includes('>Premium em breve</button>'));
    check('paywall (Rota A): nenhuma oferta ativa de assinar', !home.includes('Assinar com 7 dias grátis') && !home.includes('Assine e libere'));
    check('benefício: o que faria a nota mudar', home.includes('o que faria a nota mudar'));
    check('benefício: comparador', home.includes('Comparador'));
    check('benefício: sem anúncios', home.includes('Sem anúncios'));
    check('paywall menciona 1 análise completa grátis por dia', home.includes('1 análise completa grátis'));
    check('comparador marcado como Pro', home.includes('pro-badge'));
    check('slot de anúncio existe no HTML (oculto)', home.includes('id="adSlotSearch"'));
    const appJsRes = await fetch(`http://127.0.0.1:${appPort}/app.js`);
    const appJs = await appJsRes.text();
    check('front tem o selo "Degustação completa de hoje"', appJs.includes('Degustação completa de hoje'));
    check('front mostra o estado da degustação no chip de uso', appJs.includes('tastingSymbol'));

    const landRes = await fetch(`http://127.0.0.1:${appPort}/`);
    const land = await landRes.text();
    check('/ responde 200 (a página institucional)', landRes.status === 200, landRes.status);
    check('institucional NÃO é o app (sem formulário de busca)', !land.includes('id="searchForm"'));
    check('institucional: slogan "Antes de investir, veja além."', land.includes('Antes de investir, veja além.'));
    check('institucional: nota explicada e "o que faria a nota mudar"', land.includes('o que faria a nota mudar'));
    check('institucional: carteira detalhada do informe da CVM', land.includes('carteira detalhada do informe trimestral da CVM'));
    check('institucional: comparador citado', land.includes('Comparador de 2 ativos'));
    check('institucional: grátis — 1 análise completa por dia', land.includes('primeira análise é completa e grátis'));
    check('institucional: preço de fundador R$ 9,90/mês em destaque', land.includes('R$ 9,90'));
    check('institucional: 500 primeiros assinantes', land.includes('500 primeiros'));
    check('institucional: 7 dias grátis', land.includes('7 dias grátis'));
    check('institucional (Rota A): Pro anunciado como "em breve"', land.includes('Bolsavê Pro — em breve'));
    check('institucional (Rota A): 7 dias grátis enquadrado como lançamento', land.includes('No lançamento, com'));
    check('institucional: preço cheio R$ 19,90/mês', land.includes('R$ 19,90'));
    check('institucional: contagem por assinaturas iniciadas (honestidade)', land.includes('assinaturas iniciadas'));
    check('institucional: botão "Abrir o app" aponta para /app', land.includes('href="/app"'));
    check('institucional: Play Store em estado "Em breve" (sem link de loja)', land.includes('Em breve') && !land.includes('play.google.com/store'));
    check('institucional: aviso educacional visível', land.includes('não é recomendação de investimento'));
    check('institucional: contato bolsave.app@gmail.com', land.includes('bolsave.app@gmail.com'));
    check('institucional: link para a política de privacidade', land.includes('href="/privacidade.html"'));
    const manRes = await fetch(`http://127.0.0.1:${appPort}/manifest.webmanifest`);
    const manifest = await manRes.json().catch(() => null);
    check('manifest: start_url = /app', manifest && manifest.start_url === '/app', manifest && manifest.start_url);
    check('manifest: scope = /app', manifest && manifest.scope === '/app', manifest && manifest.scope);

    console.log('\n[12] Unidade — lib/gating.js: assinante, degustação e parcial');
    const fullPayload = {
      symbol: 'HGLG11', isFii: true, price: 160.2,
      indicators: [{ key: 'pvp' }, { key: 'assetsCount' }, { key: 'fundType' }],
      fiiPanel: { vacancy: { display: '5,00%', source: 'brapi.dev' } },
      score: {
        score: 80, summary: 'ok', whatMoves: { up: ['x'], down: [], missing: [] },
        criteria: [{ key: 'pvp' }], pros: ['a', 'b', 'c'], cons: ['d', 'e', 'f'], warnings: ['g', 'h'],
      },
    };
    const pro = applyPlanGating(fullPayload, true);
    check('pro: plan = pro, locked = null, tasting = false', pro.plan === 'pro' && pro.locked === null && pro.tasting === false);
    check('pro: whatMoves preservado', pro.score.whatMoves !== null);
    check('pro: criteria preservado', pro.score.criteria.length === 1);
    check('pro: listas completas', pro.score.pros.length === 3 && pro.score.cons.length === 3 && pro.score.warnings.length === 2);
    check('pro: fiiPanel completo', pro.fiiPanel.vacancy.display === '5,00%');
    const tasting = applyPlanGating(fullPayload, false, { tasting: true });
    check('degustação: plan = free, tasting = true, locked = null', tasting.plan === 'free' && tasting.tasting === true && tasting.locked === null);
    check('degustação: conteúdo integral (whatMoves, criteria, fiiPanel, listas)', tasting.score.whatMoves !== null && tasting.score.criteria.length === 1 && tasting.fiiPanel.vacancy.display === '5,00%' && tasting.score.pros.length === 3 && tasting.score.warnings.length === 2);
    check('degustação: indicadores do painel presentes', tasting.indicators.some((i) => i.key === 'assetsCount'));
    const free = applyPlanGating(fullPayload, false);
    check('free parcial: tasting = false', free.tasting === false, free.tasting);
    check('free: payload original NÃO foi mutado', fullPayload.score.whatMoves !== null && fullPayload.fiiPanel.vacancy.display === '5,00%');
    check('free: listas cortadas (2/2/1)', free.score.pros.length === 2 && free.score.cons.length === 2 && free.score.warnings.length === 1);

    console.log('\n[19] CPTS11 — FII sem NENHUM campo de fundo na cotação (defeito corrigido)');
    const cp = await getJson(appPort, '/api/analyze?ticker=CPTS11', 'teste-cpts11');
    const cpInd = (key) => cp.body.indicators.find((i) => i.key === key);
    check('HTTP 200', cp.status === 200, cp.status);
    check('classificado como FII (isFii = true)', cp.body.isFii === true, cp.body.isFii);
    check('setor da cotação: "Fundos Imobiliários"', cp.body.sector === 'Fundos Imobiliários', cp.body.sector);
    check('degustação completa (tasting = true)', cp.body.tasting === true, cp.body.tasting);
    check('preço com centavos: R$ 6,54 (não "R$ 7")', cp.body.priceDisplay === `R$${NBSP}6,54`, cp.body.priceDisplay);
    check('nota EXIBIDA (não é "Dados insuficientes")', typeof cp.body.score.score === 'number' && cp.body.score.label !== 'Dados insuficientes', cp.body.score && { score: cp.body.score.score, label: cp.body.score.label });
    const cpKeys = cp.body.score.criteria.map((c) => c.key);
    check('critérios da nota são os de FII (pvp/dy/leverage/liquidity)', ['pvp', 'dy', 'leverage', 'liquidity'].every((k) => cpKeys.includes(k)), cpKeys);
    check('nenhum critério de AÇÃO na nota (pl/roe/margin/debt)', !cpKeys.some((k) => ['pl', 'roe', 'margin', 'debt'].includes(k)), cpKeys);
    check('cobertura 4 de 5 (vacância de FoF falta legitimamente)', cp.body.score.criteriaCount === 4 && cp.body.score.criteriaTotal === 5, { count: cp.body.score.criteriaCount, total: cp.body.score.criteriaTotal });
    check('DY: o oficial da rota v2 (10,10%) vence a estimativa dos dividendos (7,34%)', cpInd('dy') && cpInd('dy').display === '10,10%', cpInd('dy'));
    check('P/VP presente: 0,95', cpInd('pvp') && cpInd('pvp').display === '0,95', cpInd('pvp'));
    check('valor patrimonial por cota (rota v2): R$ 6,88', cpInd('navPerShare') && cpInd('navPerShare').display === `R$${NBSP}6,88`, cpInd('navPerShare'));
    check('alavancagem derivada de ativo/patrimônio (rota v2): 17,00%', cpInd('leverage') && cpInd('leverage').display === '17,00%', cpInd('leverage'));
    check('liquidez (cotação): R$ 7.510.000', cpInd('liquidity') && cpInd('liquidity').display === `R$${NBSP}7.510.000`, cpInd('liquidity'));
    check('patrimônio líquido (rota v2): R$ 352.500.000', cpInd('equity') && cpInd('equity').display === `R$${NBSP}352.500.000`, cpInd('equity'));
    check('cotistas (rota v2): 152.340', cpInd('totalInvestors') && cpInd('totalInvestors').display === '152.340', cpInd('totalInvestors'));
    check('consistência dos rendimentos: 12 pagamentos em 12 meses', cpInd('consistency') && cpInd('consistency').display === '12 pagamentos em 12 meses', cpInd('consistency'));
    check('fiiPanel presente e completo (não é { locked })', cp.body.fiiPanel && !cp.body.fiiPanel.locked && typeof cp.body.fiiPanel.fundType === 'object', cp.body.fiiPanel);
    check('tipo de fundo (rota v2): "Fundo de fundos — Multicategoria"', cp.body.fiiPanel.fundType.display === 'Fundo de fundos — Multicategoria', cp.body.fiiPanel.fundType);
    check('nº de ativos vem do totalItems da carteira: 108', cp.body.fiiPanel.assetsCount.display === '108', cp.body.fiiPanel.assetsCount);
    check('vacância do FoF: display null (não informado — nunca zero)', cp.body.fiiPanel.vacancy.display === null, cp.body.fiiPanel.vacancy);
    check('fiiPortfolio presente', cp.body.fiiPortfolio !== null && typeof cp.body.fiiPortfolio === 'object', cp.body.fiiPortfolio === null ? null : 'presente');
    check('carteira: totalItems = 108', cp.body.fiiPortfolio && cp.body.fiiPortfolio.totalItems === 108, cp.body.fiiPortfolio && cp.body.fiiPortfolio.totalItems);
    const cpAllocFii = cp.body.fiiPortfolio && cp.body.fiiPortfolio.allocations.find((a) => a.assetClass === 'fii');
    const cpAllocCri = cp.body.fiiPortfolio && cp.body.fiiPortfolio.allocations.find((a) => a.assetClass === 'cri');
    check('carteira: alocações 76,16% em FIIs e 23,83% em CRIs', cpAllocFii && cpAllocFii.pctDisplay === '76,16%' && cpAllocCri && cpAllocCri.pctDisplay === '23,83%', cp.body.fiiPortfolio && cp.body.fiiPortfolio.allocations);
    check('carteira: fundos investidos listados (2)', cp.body.fiiPortfolio && cp.body.fiiPortfolio.fundHoldings.length === 2, cp.body.fiiPortfolio && cp.body.fiiPortfolio.fundHoldings.length);

    console.log('\n[20] HGLG11 — a cotação continua a fonte primária (comportamento não muda)');
    const hg = await getJson(appPort, '/api/analyze?ticker=HGLG11', 'teste-primazia');
    const hgInd = (key) => hg.body.indicators.find((i) => i.key === key);
    check('HTTP 200 e FII', hg.status === 200 && hg.body.isFii === true, { status: hg.status, isFii: hg.body.isFii });
    check('P/VP continua o da COTAÇÃO (0,95), não o da rota v2 (0,50)', hgInd('pvp') && hgInd('pvp').display === '0,95', hgInd('pvp'));
    check('DY continua o da COTAÇÃO (7,50%), não o da rota v2 (50,00%)', hgInd('dy') && hgInd('dy').display === '7,50%', hgInd('dy'));
    check('alavancagem continua a da COTAÇÃO (8,00%)', hgInd('leverage') && hgInd('leverage').display === '8,00%', hgInd('leverage'));
    check('tipo de fundo continua o da COTAÇÃO ("Tijolo — Logística")', hg.body.fiiPanel.fundType.display === 'Tijolo — Logística', hg.body.fiiPanel.fundType);
    check('nº de ativos continua o da COTAÇÃO (25), não o totalItems da carteira (5)', hg.body.fiiPanel.assetsCount.display === '25', hg.body.fiiPanel.assetsCount);
    check('rota v2 preenche só o que faltava (valor patrimonial: R$ 168,42)', hgInd('navPerShare') && hgInd('navPerShare').display === `R$${NBSP}168,42`, hgInd('navPerShare'));
    check('rota v2 preenche cotistas (450.000)', hgInd('totalInvestors') && hgInd('totalInvestors').display === '450.000', hgInd('totalInvestors'));

    console.log('\n[21] BTCI11 — FII fora do indicators: a ETAPA 4 classifica pela carteira (CVM)');
    const btPortBefore = MOCK_PORTFOLIO_CALLS.BTCI11 || 0;
    const bt = await getJson(appPort, '/api/analyze?ticker=BTCI11', 'teste-btci11');
    const btInd = (key) => bt.body.indicators.find((i) => i.key === key);
    check('HTTP 200', bt.status === 200, bt.status);
    check('cotação sem setor (sector = null): nenhum sinal nas etapas 1–2', bt.body.sector == null, bt.body.sector);
    check('a etapa 3 sondou o indicators (contador ≥ 1) — e ele voltou VAZIO', (MOCK_INDICATOR_CALLS.BTCI11 || 0) >= 1, MOCK_INDICATOR_CALLS.BTCI11);
    check('classificado como FII pela ETAPA 4 (isFii = true)', bt.body.isFii === true, bt.body.isFii);
    check('carteira buscada UMA vez só: a sonda é reaproveitada no payload (delta = 1)', (MOCK_PORTFOLIO_CALLS.BTCI11 || 0) - btPortBefore === 1, MOCK_PORTFOLIO_CALLS.BTCI11);
    check('degustação completa (tasting = true)', bt.body.tasting === true, bt.body.tasting);
    check('preço com centavos: R$ 10,42', bt.body.priceDisplay === `R$${NBSP}10,42`, bt.body.priceDisplay);
    check('nota EXIBIDA (não é "Dados insuficientes")', typeof bt.body.score.score === 'number' && bt.body.score.label !== 'Dados insuficientes', bt.body.score && { score: bt.body.score.score, label: bt.body.score.label });
    const btKeys = bt.body.score.criteria.map((c) => c.key);
    check('critérios da nota são os de FII presentes (pvp/dy/liquidity)', ['pvp', 'dy', 'liquidity'].every((k) => btKeys.includes(k)), btKeys);
    check('nenhum critério de AÇÃO na nota (pl/roe/margin/debt)', !btKeys.some((k) => ['pl', 'roe', 'margin', 'debt'].includes(k)), btKeys);
    check('cobertura 3 de 5 (vacância e alavancagem faltam sem o indicators)', bt.body.score.criteriaCount === 3 && bt.body.score.criteriaTotal === 5, { count: bt.body.score.criteriaCount, total: bt.body.score.criteriaTotal });
    check('DY da COTAÇÃO (11,50%)', btInd('dy') && btInd('dy').display === '11,50%', btInd('dy'));
    check('P/VP da COTAÇÃO (0,92)', btInd('pvp') && btInd('pvp').display === '0,92', btInd('pvp'));
    check('liquidez (cotação): R$ 4.200.000', btInd('liquidity') && btInd('liquidity').display === `R$${NBSP}4.200.000`, btInd('liquidity'));
    check('consistência dos rendimentos: 12 pagamentos em 12 meses', btInd('consistency') && btInd('consistency').display === '12 pagamentos em 12 meses', btInd('consistency'));
    check('valor patrimonial por cota vem do bookValue da COTAÇÃO (R$ 11,33) — a rota v2 não o trouxe', btInd('navPerShare') && btInd('navPerShare').display === `R$${NBSP}11,33`, btInd('navPerShare'));
    check('sem indicators: alavancagem NÃO entra na grade (ausência honesta)', btInd('leverage') === undefined, btInd('leverage'));
    check('sem indicators: patrimônio e cotistas NÃO entram na grade', btInd('equity') === undefined && btInd('totalInvestors') === undefined, { equity: btInd('equity'), totalInvestors: btInd('totalInvestors') });
    check('fiiPanel presente e completo (não é { locked })', bt.body.fiiPanel && !bt.body.fiiPanel.locked && typeof bt.body.fiiPanel.fundType === 'object', bt.body.fiiPanel);
    check('tipo de fundo: display null (nem cotação nem indicators informam — nunca inventado)', bt.body.fiiPanel.fundType.display === null, bt.body.fiiPanel.fundType);
    check('nº de ativos vem do totalItems da carteira: 42', bt.body.fiiPanel.assetsCount.display === '42', bt.body.fiiPanel.assetsCount);
    check('fonte do nº de ativos é o informe da carteira (set/2026)', bt.body.fiiPanel.assetsCount.source === 'brapi.dev · informe trimestral de set/2026', bt.body.fiiPanel.assetsCount);
    check('vacância do fundo de papel: display null (não informado — nunca zero)', bt.body.fiiPanel.vacancy.display === null, bt.body.fiiPanel.vacancy);
    check('fiiPortfolio presente (o MESMO da sonda)', bt.body.fiiPortfolio !== null && typeof bt.body.fiiPortfolio === 'object', bt.body.fiiPortfolio === null ? null : 'presente');
    check('carteira: totalItems = 42', bt.body.fiiPortfolio && bt.body.fiiPortfolio.totalItems === 42, bt.body.fiiPortfolio && bt.body.fiiPortfolio.totalItems);
    check('carteira: CRIs listados (2 ativos financeiros)', bt.body.fiiPortfolio && bt.body.fiiPortfolio.financialAssets.length === 2, bt.body.fiiPortfolio && bt.body.fiiPortfolio.financialAssets.length);

    console.log('\n[22] Etapas 3/4 — ETF sonda nas duas rotas e segue igual; ação comum NÃO é sondada');
    const etfPortBefore = MOCK_PORTFOLIO_CALLS.BOVA11 || 0;
    const etf = await getJson(appPort, '/api/analyze?ticker=BOVA11', 'teste-bova11');
    check('ETF: HTTP 200 (sem erro)', etf.status === 200, etf.status);
    check('ETF: a etapa 3 sondou o indicators (contador ≥ 1)', (MOCK_INDICATOR_CALLS.BOVA11 || 0) >= 1, MOCK_INDICATOR_CALLS.BOVA11);
    check('ETF: a etapa 4 sondou a carteira (delta ≥ 1)', (MOCK_PORTFOLIO_CALLS.BOVA11 || 0) - etfPortBefore >= 1, MOCK_PORTFOLIO_CALLS.BOVA11);
    check('ETF: segue NÃO-FII (isFii = false) — indicators E carteira voltaram vazios', etf.body.isFii === false, etf.body.isFii);
    check('ETF: nota suprimida por cobertura 0, como antes (score = null)', etf.body.score && etf.body.score.score === null && etf.body.score.label === 'Dados insuficientes', etf.body.score && { score: etf.body.score.score, label: etf.body.score.label });
    check('ETF: sem painel nem carteira (fiiPanel/fiiPortfolio null)', etf.body.fiiPanel === null && etf.body.fiiPortfolio === null, { panel: etf.body.fiiPanel, portfolio: etf.body.fiiPortfolio });
    check('regressão: PETR4 NUNCA foi sondado no indicators (contador = 0)', (MOCK_INDICATOR_CALLS.PETR4 || 0) === 0, MOCK_INDICATOR_CALLS.PETR4);
    check('regressão: VALE3 NUNCA foi sondado no indicators (contador = 0)', (MOCK_INDICATOR_CALLS.VALE3 || 0) === 0, MOCK_INDICATOR_CALLS.VALE3);
    check('regressão: PETR4 NUNCA foi sondado na carteira (contador = 0)', (MOCK_PORTFOLIO_CALLS.PETR4 || 0) === 0, MOCK_PORTFOLIO_CALLS.PETR4);
    check('regressão: VALE3 NUNCA foi sondado na carteira (contador = 0)', (MOCK_PORTFOLIO_CALLS.VALE3 || 0) === 0, MOCK_PORTFOLIO_CALLS.VALE3);

    console.log('\n[23] VGIA11 — FIAGRO fora do indicators: a ETAPA 4 classifica pela carteira (CVM)');
    const vgPortBefore = MOCK_PORTFOLIO_CALLS.VGIA11 || 0;
    const vg = await getJson(appPort, '/api/analyze?ticker=VGIA11', 'teste-vgia11');
    const vgInd = (key) => vg.body.indicators.find((i) => i.key === key);
    check('HTTP 200', vg.status === 200, vg.status);
    check('cotação sem setor (sector = null): nenhum sinal nas etapas 1–2', vg.body.sector == null, vg.body.sector);
    check('a etapa 3 sondou o indicators (contador ≥ 1) — e ele voltou VAZIO', (MOCK_INDICATOR_CALLS.VGIA11 || 0) >= 1, MOCK_INDICATOR_CALLS.VGIA11);
    check('classificado como FII/FIAGRO pela ETAPA 4 (isFii = true)', vg.body.isFii === true, vg.body.isFii);
    check('carteira buscada UMA vez só: a sonda é reaproveitada no payload (delta = 1)', (MOCK_PORTFOLIO_CALLS.VGIA11 || 0) - vgPortBefore === 1, MOCK_PORTFOLIO_CALLS.VGIA11);
    check('degustação completa (tasting = true)', vg.body.tasting === true, vg.body.tasting);
    check('preço com centavos: R$ 9,35', vg.body.priceDisplay === `R$${NBSP}9,35`, vg.body.priceDisplay);
    check('nota EXIBIDA (não é "Dados insuficientes")', typeof vg.body.score.score === 'number' && vg.body.score.label !== 'Dados insuficientes', vg.body.score && { score: vg.body.score.score, label: vg.body.score.label });
    const vgKeys = vg.body.score.criteria.map((c) => c.key);
    check('critérios da nota são os de FII presentes (pvp/dy/liquidity)', ['pvp', 'dy', 'liquidity'].every((k) => vgKeys.includes(k)), vgKeys);
    check('nenhum critério de AÇÃO na nota (pl/roe/margin/debt)', !vgKeys.some((k) => ['pl', 'roe', 'margin', 'debt'].includes(k)), vgKeys);
    check('cobertura 3 de 5 (vacância e alavancagem faltam sem o indicators)', vg.body.score.criteriaCount === 3 && vg.body.score.criteriaTotal === 5, { count: vg.body.score.criteriaCount, total: vg.body.score.criteriaTotal });
    check('DY da COTAÇÃO (13,50%)', vgInd('dy') && vgInd('dy').display === '13,50%', vgInd('dy'));
    check('P/VP da COTAÇÃO (0,98)', vgInd('pvp') && vgInd('pvp').display === '0,98', vgInd('pvp'));
    check('liquidez (cotação): R$ 1.500.000', vgInd('liquidity') && vgInd('liquidity').display === `R$${NBSP}1.500.000`, vgInd('liquidity'));
    check('consistência dos rendimentos: 12 pagamentos em 12 meses', vgInd('consistency') && vgInd('consistency').display === '12 pagamentos em 12 meses', vgInd('consistency'));
    check('fiiPanel presente e completo (não é { locked })', vg.body.fiiPanel && !vg.body.fiiPanel.locked && typeof vg.body.fiiPanel.fundType === 'object', vg.body.fiiPanel);
    check('tipo de fundo: display null (não informado — nunca inventado)', vg.body.fiiPanel.fundType.display === null, vg.body.fiiPanel.fundType);
    check('nº de ativos vem do totalItems da carteira: 28', vg.body.fiiPanel.assetsCount.display === '28', vg.body.fiiPanel.assetsCount);
    check('vacância do FIAGRO de papel: display null (não informado — nunca zero)', vg.body.fiiPanel.vacancy.display === null, vg.body.fiiPanel.vacancy);
    check('fiiPortfolio presente (o MESMO da sonda)', vg.body.fiiPortfolio !== null && typeof vg.body.fiiPortfolio === 'object', vg.body.fiiPortfolio === null ? null : 'presente');
    check('carteira: totalItems = 28', vg.body.fiiPortfolio && vg.body.fiiPortfolio.totalItems === 28, vg.body.fiiPortfolio && vg.body.fiiPortfolio.totalItems);
    check('carteira: CRAs listados (2 ativos financeiros, maior valor primeiro)', vg.body.fiiPortfolio && vg.body.fiiPortfolio.financialAssets.length === 2 && vg.body.fiiPortfolio.financialAssets[0].issuer === 'SECURITIZADORA AGRO', vg.body.fiiPortfolio && vg.body.fiiPortfolio.financialAssets.map((a) => a.issuer));
    const vgAllocCra = vg.body.fiiPortfolio && vg.body.fiiPortfolio.allocations.find((a) => a.assetClass === 'cra');
    check('carteira: alocação em CRAs = 93,75%, rotulada em linguagem simples', vgAllocCra && vgAllocCra.pctDisplay === '93,75%' && vgAllocCra.label.includes('CRAs'), vgAllocCra);

    console.log('\n[24] KNCA11 — ETAPA 5: sem campo de liquidez na cotação, o volume do dia deriva a liquidez');
    const kn = await getJson(appPort, '/api/analyze?ticker=KNCA11', 'teste-knca11');
    const knInd = (key) => kn.body.indicators.find((i) => i.key === key);
    check('HTTP 200', kn.status === 200, kn.status);
    check('cotação sem setor (sector = null): nenhum sinal nas etapas 1–2', kn.body.sector == null, kn.body.sector);
    check('a etapa 3 sondou o indicators (contador ≥ 1) — e ele voltou VAZIO', (MOCK_INDICATOR_CALLS.KNCA11 || 0) >= 1, MOCK_INDICATOR_CALLS.KNCA11);
    check('classificado como FII/FIAGRO pela ETAPA 4 (isFii = true)', kn.body.isFii === true, kn.body.isFii);
    check('degustação completa (tasting = true)', kn.body.tasting === true, kn.body.tasting);
    check('preço com centavos: R$ 10,25', kn.body.priceDisplay === `R$${NBSP}10,25`, kn.body.priceDisplay);
    check('liquidez DERIVADA do volume do dia: 320.000 cotas × R$ 10,25 = R$ 3.280.000', knInd('liquidity') && knInd('liquidity').display === `R$${NBSP}3.280.000`, knInd('liquidity'));
    check('nota EXIBIDA (não é "Dados insuficientes")', typeof kn.body.score.score === 'number' && kn.body.score.label !== 'Dados insuficientes', kn.body.score && { score: kn.body.score.score, label: kn.body.score.label });
    const knKeys = kn.body.score.criteria.map((c) => c.key);
    check('critérios da nota são os de FII presentes (pvp/dy/liquidity)', ['pvp', 'dy', 'liquidity'].every((k) => knKeys.includes(k)), knKeys);
    check('nenhum critério de AÇÃO na nota (pl/roe/margin/debt)', !knKeys.some((k) => ['pl', 'roe', 'margin', 'debt'].includes(k)), knKeys);
    check('cobertura 3 de 5 (vacância e alavancagem faltam sem o indicators)', kn.body.score.criteriaCount === 3 && kn.body.score.criteriaTotal === 5, { count: kn.body.score.criteriaCount, total: kn.body.score.criteriaTotal });
    const knLiq = kn.body.score.criteria.find((c) => c.key === 'liquidity');
    check('critério de liquidez PONTUADO na faixa máxima (≥ R$ 1 mi → 15/15)', knLiq && knLiq.points === 15 && knLiq.max === 15, knLiq);
    check('DY da COTAÇÃO (12,50%)', knInd('dy') && knInd('dy').display === '12,50%', knInd('dy'));
    check('P/VP da COTAÇÃO (0,97)', knInd('pvp') && knInd('pvp').display === '0,97', knInd('pvp'));
    check('consistência dos rendimentos: 12 pagamentos em 12 meses', knInd('consistency') && knInd('consistency').display === '12 pagamentos em 12 meses', knInd('consistency'));
    check('fiiPanel presente e completo (não é { locked })', kn.body.fiiPanel && !kn.body.fiiPanel.locked && typeof kn.body.fiiPanel.fundType === 'object', kn.body.fiiPanel);
    check('nº de ativos vem do totalItems da carteira: 35', kn.body.fiiPanel.assetsCount.display === '35', kn.body.fiiPanel.assetsCount);
    check('fiiPortfolio presente (o MESMO da sonda)', kn.body.fiiPortfolio !== null && typeof kn.body.fiiPortfolio === 'object', kn.body.fiiPortfolio === null ? null : 'presente');
    check('carteira: totalItems = 35', kn.body.fiiPortfolio && kn.body.fiiPortfolio.totalItems === 35, kn.body.fiiPortfolio && kn.body.fiiPortfolio.totalItems);

    console.log('\n[25] SNAG11/RZAG11 — ETAPA 5: volume ausente ou zero NÃO vira liquidez (nada inventado)');
    const sn = await getJson(appPort, '/api/analyze?ticker=SNAG11', 'teste-snag11');
    const snInd = (key) => sn.body.indicators.find((i) => i.key === key);
    check('SNAG11: HTTP 200', sn.status === 200, sn.status);
    check('SNAG11: classificado como FII/FIAGRO pela ETAPA 4 (isFii = true)', sn.body.isFii === true, sn.body.isFii);
    check('SNAG11: liquidez NÃO entra na grade (ausência honesta — sem volume na cotação)', snInd('liquidity') === undefined, snInd('liquidity'));
    check('SNAG11: cobertura 2 de 5 (só P/VP + DY)', sn.body.score.criteriaCount === 2 && sn.body.score.criteriaTotal === 5, { count: sn.body.score.criteriaCount, total: sn.body.score.criteriaTotal });
    check('SNAG11: nota SUPRIMIDA (score = null, "Dados insuficientes")', sn.body.score && sn.body.score.score === null && sn.body.score.label === 'Dados insuficientes', sn.body.score && { score: sn.body.score.score, label: sn.body.score.label });
    check('SNAG11: painel e carteira presentes mesmo sem nota', sn.body.fiiPanel && !sn.body.fiiPanel.locked && sn.body.fiiPortfolio !== null && sn.body.fiiPortfolio.totalItems === 22, { panel: !!sn.body.fiiPanel, totalItems: sn.body.fiiPortfolio && sn.body.fiiPortfolio.totalItems });
    const rz = await getJson(appPort, '/api/analyze?ticker=RZAG11', 'teste-rzag11');
    const rzInd = (key) => rz.body.indicators.find((i) => i.key === key);
    check('RZAG11: HTTP 200', rz.status === 200, rz.status);
    check('RZAG11: classificado como FII/FIAGRO pela ETAPA 4 (isFii = true)', rz.body.isFii === true, rz.body.isFii);
    check('RZAG11: volume ZERO não vira liquidez (indicador ausente — nunca 0)', rzInd('liquidity') === undefined, rzInd('liquidity'));
    check('RZAG11: cobertura 2 de 5 e nota SUPRIMIDA', rz.body.score.criteriaCount === 2 && rz.body.score.criteriaTotal === 5 && rz.body.score.score === null, { count: rz.body.score.criteriaCount, total: rz.body.score.criteriaTotal, score: rz.body.score.score });

    console.log('\n[26] STAY11/MAGM11/RJDA11 — ETAPA 6/6.1: o nome oficial classifica o fundo que nenhuma sonda alcança');
    const syPortBefore = MOCK_PORTFOLIO_CALLS.STAY11 || 0;
    const sy = await getJson(appPort, '/api/analyze?ticker=STAY11', 'teste-stay11');
    const syInd = (key) => sy.body.indicators.find((i) => i.key === key);
    check('STAY11: HTTP 200', sy.status === 200, sy.status);
    check('STAY11: cotação sem setor (sector = null): nenhum sinal nas etapas 1–2', sy.body.sector == null, sy.body.sector);
    check('STAY11: a etapa 3 sondou o indicators (contador ≥ 1) — e ele voltou VAZIO', (MOCK_INDICATOR_CALLS.STAY11 || 0) >= 1, MOCK_INDICATOR_CALLS.STAY11);
    check('STAY11: a etapa 4 sondou a carteira (delta ≥ 1) — e ela voltou VAZIA', (MOCK_PORTFOLIO_CALLS.STAY11 || 0) - syPortBefore >= 1, MOCK_PORTFOLIO_CALLS.STAY11);
    check('STAY11: classificado como FII pela ETAPA 6 (nome oficial: "Fundo de Investimento Imobiliário")', sy.body.isFii === true, sy.body.isFii);
    check('STAY11: degustação completa (tasting = true)', sy.body.tasting === true, sy.body.tasting);
    check('STAY11: preço com centavos: R$ 47,80', sy.body.priceDisplay === `R$${NBSP}47,80`, sy.body.priceDisplay);
    check('STAY11: nota EXIBIDA (não é "Dados insuficientes")', typeof sy.body.score.score === 'number' && sy.body.score.label !== 'Dados insuficientes', sy.body.score && { score: sy.body.score.score, label: sy.body.score.label });
    const syKeys = sy.body.score.criteria.map((c) => c.key);
    check('STAY11: critérios da nota são os de FII presentes (pvp/dy/liquidity)', ['pvp', 'dy', 'liquidity'].every((k) => syKeys.includes(k)), syKeys);
    check('STAY11: nenhum critério de AÇÃO na nota (pl/roe/margin/debt)', !syKeys.some((k) => ['pl', 'roe', 'margin', 'debt'].includes(k)), syKeys);
    check('STAY11: cobertura 3 de 5 (vacância e alavancagem não existem para ele na fonte)', sy.body.score.criteriaCount === 3 && sy.body.score.criteriaTotal === 5, { count: sy.body.score.criteriaCount, total: sy.body.score.criteriaTotal });
    check('STAY11: DY da COTAÇÃO (11,03%)', syInd('dy') && syInd('dy').display === '11,03%', syInd('dy'));
    check('STAY11: P/VP da COTAÇÃO (0,46)', syInd('pvp') && syInd('pvp').display === '0,46', syInd('pvp'));
    check('STAY11: liquidez da COTAÇÃO (R$ 93.056)', syInd('liquidity') && syInd('liquidity').display === `R$${NBSP}93.056`, syInd('liquidity'));
    check('STAY11: valor patrimonial por cota vem do bookValue da cotação (R$ 103,20)', syInd('navPerShare') && syInd('navPerShare').display === `R$${NBSP}103,20`, syInd('navPerShare'));
    check('STAY11: consistência dos rendimentos: 12 pagamentos em 12 meses', syInd('consistency') && syInd('consistency').display === '12 pagamentos em 12 meses', syInd('consistency'));
    check('STAY11: fiiPanel presente e completo (não é { locked })', sy.body.fiiPanel && !sy.body.fiiPanel.locked && typeof sy.body.fiiPanel.fundType === 'object', sy.body.fiiPanel);
    check('STAY11: painel — valor patrimonial por cota R$ 103,20', sy.body.fiiPanel.navPerShare.display === `R$${NBSP}103,20`, sy.body.fiiPanel.navPerShare);
    check('STAY11: painel — vacância display null (não informado — as rotas da CVM não o cobrem)', sy.body.fiiPanel.vacancy.display === null, sy.body.fiiPanel.vacancy);
    check('STAY11: painel — inadimplência display null (não informado)', sy.body.fiiPanel.defaultRate.display === null, sy.body.fiiPanel.defaultRate);
    check('STAY11: painel — tipo display null (o nome não diz o segmento — nunca inventado)', sy.body.fiiPanel.fundType.display === null, sy.body.fiiPanel.fundType);
    check('STAY11: fiiPortfolio = null (sem carteira na fonte — ausência honesta)', sy.body.fiiPortfolio === null, sy.body.fiiPortfolio);
    const mg = await getJson(appPort, '/api/analyze?ticker=MAGM11', 'teste-magm11');
    const mgInd = (key) => mg.body.indicators.find((i) => i.key === key);
    check('MAGM11: HTTP 200', mg.status === 200, mg.status);
    check('MAGM11: classificado como FII pela ETAPA 6.1 (nome CVM 175: "Classe de Investimento Imobiliário", sem "Fundo" e sem token "FII")', mg.body.isFii === true, mg.body.isFii);
    check('MAGM11: nota EXIBIDA (não é "Dados insuficientes")', typeof mg.body.score.score === 'number' && mg.body.score.label !== 'Dados insuficientes', mg.body.score && { score: mg.body.score.score, label: mg.body.score.label });
    check('MAGM11: cobertura 3 de 5 (pvp/dy/liquidity)', mg.body.score.criteriaCount === 3 && mg.body.score.criteriaTotal === 5, { count: mg.body.score.criteriaCount, total: mg.body.score.criteriaTotal });
    check('MAGM11: DY da COTAÇÃO (15,79% — extremo, tratado como atenção)', mgInd('dy') && mgInd('dy').display === '15,79%', mgInd('dy'));
    check('MAGM11: valor patrimonial por cota vem do bookValue (R$ 10,13)', mgInd('navPerShare') && mgInd('navPerShare').display === `R$${NBSP}10,13`, mgInd('navPerShare'));
    check('MAGM11: liquidez presente mesmo baixíssima (R$ 1.186)', mgInd('liquidity') && mgInd('liquidity').display === `R$${NBSP}1.186`, mgInd('liquidity'));
    check('MAGM11: fiiPortfolio = null (sem carteira na fonte)', mg.body.fiiPortfolio === null, mg.body.fiiPortfolio);
    const rj = await getJson(appPort, '/api/analyze?ticker=RJDA11', 'teste-rjda11');
    check('RJDA11: HTTP 200', rj.status === 200, rj.status);
    check('RJDA11: classificado como FII pela ETAPA 6 (token "FII" no nome oficial)', rj.body.isFii === true, rj.body.isFii);
    check('RJDA11: nota EXIBIDA com cobertura 3 de 5', typeof rj.body.score.score === 'number' && rj.body.score.criteriaCount === 3 && rj.body.score.criteriaTotal === 5, rj.body.score && { score: rj.body.score.score, count: rj.body.score.criteriaCount, total: rj.body.score.criteriaTotal });
    check('RJDA11: fiiPanel presente e fiiPortfolio = null', rj.body.fiiPanel && !rj.body.fiiPanel.locked && rj.body.fiiPortfolio === null, { panel: !!rj.body.fiiPanel, portfolio: rj.body.fiiPortfolio });

    console.log('\n[27] AGRO11 — ETAPA 6: FIAGRO pelo nome oficial completo, com tipo Fiagro; IMOB11/BOVA11 — os falsos positivos barrados');
    const ag = await getJson(appPort, '/api/analyze?ticker=AGRO11', 'teste-agro11');
    const agInd = (key) => ag.body.indicators.find((i) => i.key === key);
    check('AGRO11: HTTP 200', ag.status === 200, ag.status);
    check('AGRO11: a etapa 3 sondou o indicators (contador ≥ 1) — e ele voltou VAZIO', (MOCK_INDICATOR_CALLS.AGRO11 || 0) >= 1, MOCK_INDICATOR_CALLS.AGRO11);
    check('AGRO11: classificado como fundo pela ETAPA 6 (nome agroindustrial completo)', ag.body.isFii === true, ag.body.isFii);
    check('AGRO11: tipo do fundo sai do nome: "Fiagro"', ag.body.fiiPanel.fundType.display === 'Fiagro', ag.body.fiiPanel.fundType);
    check('AGRO11: liquidez DERIVADA (etapa 5): 150.000 cotas × R$ 8,60 = R$ 1.290.000', agInd('liquidity') && agInd('liquidity').display === `R$${NBSP}1.290.000`, agInd('liquidity'));
    check('AGRO11: nota EXIBIDA com cobertura 3 de 5', typeof ag.body.score.score === 'number' && ag.body.score.criteriaCount === 3 && ag.body.score.criteriaTotal === 5, ag.body.score && { score: ag.body.score.score, count: ag.body.score.criteriaCount, total: ag.body.score.criteriaTotal });
    check('AGRO11: valor patrimonial por cota vem do bookValue (R$ 9,15)', agInd('navPerShare') && agInd('navPerShare').display === `R$${NBSP}9,15`, agInd('navPerShare'));
    check('AGRO11: fiiPortfolio = null (sem carteira na fonte)', ag.body.fiiPortfolio === null, ag.body.fiiPortfolio);
    const im = await getJson(appPort, '/api/analyze?ticker=IMOB11', 'teste-imob11');
    check('IMOB11 (incorporadora): HTTP 200', im.status === 200, im.status);
    check('IMOB11: segue AÇÃO (isFii = false) — "Imobiliária" no nome social NÃO é expressão regulada de fundo', im.body.isFii === false, im.body.isFii);
    check('IMOB11: sem painel de fundo (fiiPanel = null)', im.body.fiiPanel === null, im.body.fiiPanel);
    const imKeys = im.body.score.criteria.map((c) => c.key);
    check('IMOB11: nota pelos critérios de AÇÃO (pl/roe presentes)', typeof im.body.score.score === 'number' && imKeys.includes('pl') && imKeys.includes('roe'), { score: im.body.score.score, keys: imKeys });
    const bo = await getJson(appPort, '/api/analyze?ticker=BOVA11', 'teste-bova11');
    check('BOVA11 (ETF): segue NÃO-FII na ETAPA 6 — "Fundo de Índice" não é expressão regulada de FII/FIAGRO', bo.status === 200 && bo.body.isFii === false, { status: bo.status, isFii: bo.body.isFii });

    console.log('\n[28] ETAPA 6.1 — formas "Classe" da CVM 175: FIAGROs novos entram; FIDC e "Classe de Índice" ficam fora');
    const cg = await getJson(appPort, '/api/analyze?ticker=CAGRO11', 'teste-cagro11');
    check('CAGRO11: HTTP 200', cg.status === 200, cg.status);
    check('CAGRO11: a etapa 3 sondou o indicators (contador ≥ 1) — e ele voltou VAZIO', (MOCK_INDICATOR_CALLS.CAGRO11 || 0) >= 1, MOCK_INDICATOR_CALLS.CAGRO11);
    check('CAGRO11: classificado como fundo pela ETAPA 6.1 (nome: "Classe Fiagro")', cg.body.isFii === true, cg.body.isFii);
    check('CAGRO11: tipo do fundo sai do nome: "Fiagro"', cg.body.fiiPanel && cg.body.fiiPanel.fundType.display === 'Fiagro', cg.body.fiiPanel && cg.body.fiiPanel.fundType);
    check('CAGRO11: nota EXIBIDA com cobertura 3 de 5 (pvp/dy/liquidity da cotação)', typeof cg.body.score.score === 'number' && cg.body.score.criteriaCount === 3 && cg.body.score.criteriaTotal === 5, cg.body.score && { score: cg.body.score.score, count: cg.body.score.criteriaCount, total: cg.body.score.criteriaTotal });
    check('CAGRO11: fiiPanel presente e fiiPortfolio = null (sem carteira na fonte)', cg.body.fiiPanel && !cg.body.fiiPanel.locked && cg.body.fiiPortfolio === null, { panel: !!cg.body.fiiPanel, portfolio: cg.body.fiiPortfolio });
    const ng = await getJson(appPort, '/api/analyze?ticker=NAGRO11', 'teste-nagro11');
    check('NAGRO11: HTTP 200', ng.status === 200, ng.status);
    check('NAGRO11: classificado como fundo pela ETAPA 6.1 ("Classe de Investimento nas Cadeias Produtivas Agroindustriais")', ng.body.isFii === true, ng.body.isFii);
    check('NAGRO11: tipo do fundo sai do nome: "Fiagro"', ng.body.fiiPanel && ng.body.fiiPanel.fundType.display === 'Fiagro', ng.body.fiiPanel && ng.body.fiiPanel.fundType);
    check('NAGRO11: nota EXIBIDA com cobertura 3 de 5', typeof ng.body.score.score === 'number' && ng.body.score.criteriaCount === 3 && ng.body.score.criteriaTotal === 5, ng.body.score && { score: ng.body.score.score, count: ng.body.score.criteriaCount, total: ng.body.score.criteriaTotal });
    const sg = await getJson(appPort, '/api/analyze?ticker=SAGRO11', 'teste-sagro11');
    check('SAGRO11: HTTP 200', sg.status === 200, sg.status);
    check('SAGRO11: classificado como fundo pela ETAPA 6.1 ("Classe de Investimento em Cadeias Produtivas Agroindustriais")', sg.body.isFii === true, sg.body.isFii);
    check('SAGRO11: tipo do fundo sai do nome: "Fiagro"', sg.body.fiiPanel && sg.body.fiiPanel.fundType.display === 'Fiagro', sg.body.fiiPanel && sg.body.fiiPanel.fundType);
    check('SAGRO11: nota EXIBIDA com cobertura 3 de 5', typeof sg.body.score.score === 'number' && sg.body.score.criteriaCount === 3 && sg.body.score.criteriaTotal === 5, sg.body.score && { score: sg.body.score.score, count: sg.body.score.criteriaCount, total: sg.body.score.criteriaTotal });
    const fd = await getJson(appPort, '/api/analyze?ticker=FIDC11', 'teste-fidc11');
    check('FIDC11 (FIDC): HTTP 200', fd.status === 200, fd.status);
    check('FIDC11: segue NÃO-FII na ETAPA 6.1 — "Classe de Investimento em Direitos Creditórios" é FIDC, fora de escopo', fd.body.isFii === false, fd.body.isFii);
    check('FIDC11: sem painel de fundo (fiiPanel = null)', fd.body.fiiPanel === null, fd.body.fiiPanel);
    const cx = await getJson(appPort, '/api/analyze?ticker=CIDX11', 'teste-cidx11');
    check('CIDX11 (ETF): HTTP 200', cx.status === 200, cx.status);
    check('CIDX11: segue NÃO-FII na ETAPA 6.1 — "Classe de Índice" não é expressão regulada de FII/FIAGRO', cx.body.isFii === false, cx.body.isFii);
    check('CIDX11: sem painel de fundo (fiiPanel = null)', cx.body.fiiPanel === null, cx.body.fiiPanel);
  } finally {
    child.kill();
  }

  console.log('\n[13] Híbrido com limite curto (FREE_DAILY_LIMIT=2): 1 completa + 1 parcial + paywall');
  const shortPort = 3474;
  const shortApp = await startApp({
    PORT: String(shortPort),
    BRAPI_TOKEN: 'chave-de-teste',
    BRAPI_BASE_URL: mockBase,
    FREE_DAILY_LIMIT: '2',
  });
  try {
    await waitReady(shortPort);
    const L = 'teste-limite-curto';
    const l1 = await getJson(shortPort, '/api/analyze?ticker=PETR4', L);
    const l2 = await getJson(shortPort, '/api/analyze?ticker=VALE3', L);
    const l3 = await getJson(shortPort, '/api/analyze?ticker=BBAS3', L);
    const lRepeat = await getJson(shortPort, '/api/analyze?ticker=PETR4', L);
    check('1º ativo: 200 e degustação completa', l1.status === 200 && l1.body.tasting === true, { status: l1.status, tasting: l1.body.tasting });
    check('2º ativo: 200 e parcial', l2.status === 200 && l2.body.tasting === false && l2.body.score.whatMoves === null, { status: l2.status, tasting: l2.body.tasting });
    check('3º ativo distinto: 402 paywall', l3.status === 402 && l3.body.error.type === 'paywall', l3.status);
    check('repetir a degustação: 200 (não consome)', lRepeat.status === 200 && lRepeat.body.tasting === true, lRepeat.status);
  } finally {
    shortApp.child.kill();
  }

  console.log('\n[14] Sem chave configurada — server_not_configured');
  const noKeyPort = 3472;
  const noKey = await startApp({ PORT: String(noKeyPort), BRAPI_BASE_URL: mockBase });
  try {
    await waitReady(noKeyPort);
    const nk = await getJson(noKeyPort, '/api/analyze?ticker=PETR4', 'teste-sem-chave');
    check('HTTP 503 server_not_configured', nk.status === 503 && nk.body.error.type === 'server_not_configured', { status: nk.status, body: nk.body });
    const nkCmp = await getJson(noKeyPort, '/api/compare?a=PETR4&b=VALE3', 'teste-sem-chave');
    check('compare sem chave: 503 (antes do paywall)', nkCmp.status === 503, nkCmp.status);
  } finally {
    noKey.child.kill();
  }

  console.log('\n[15] Anúncios ligados — /api/config expõe os slots configurados');
  const adsPort = 3473;
  const adsApp = await startApp({
    PORT: String(adsPort),
    BRAPI_TOKEN: 'chave-de-teste',
    BRAPI_BASE_URL: mockBase,
    ADMOB_ENABLED: 'true',
    ADMOB_SLOT_SEARCH: 'ca-app-pub-teste/111',
    ADMOB_SLOT_RESULT: 'ca-app-pub-teste/222',
  });
  try {
    await waitReady(adsPort);
    const cfgAds = await getJson(adsPort, '/api/config');
    check('ads.enabled = true', cfgAds.body.ads.enabled === true, cfgAds.body.ads);
    check('slot da busca exposto', cfgAds.body.ads.slots.search === 'ca-app-pub-teste/111', cfgAds.body.ads.slots);
    check('slot da análise exposto', cfgAds.body.ads.slots.result === 'ca-app-pub-teste/222', cfgAds.body.ads.slots);
  } finally {
    adsApp.child.kill();
  }

  console.log('\n[16] Carteira detalhada de FIIs (informe trimestral da CVM, rotas v2)');
  const detPort = 3475;
  const detApp = await startApp({
    PORT: String(detPort),
    BRAPI_TOKEN: 'chave-de-teste',
    BRAPI_BASE_URL: mockBase,
    FREE_DAILY_LIMIT: '5',
  });
  try {
    await waitReady(detPort);
    const C = 'teste-carteira';
    const det = await getJson(detPort, '/api/analyze?ticker=HGLG11', C);
  check('tijolo na degustação: HTTP 200 e tasting = true', det.status === 200 && det.body.tasting === true, { status: det.status, tasting: det.body.tasting });
  const fp = det.body.fiiPortfolio;
  check('fiiPortfolio presente na degustação', fp !== null && typeof fp === 'object', fp);
  check('referência do informe: 2026-09-30 / set/2026', fp && fp.referenceDate === '2026-09-30' && fp.referenceDisplay === 'set/2026', fp && { referenceDate: fp.referenceDate, referenceDisplay: fp.referenceDisplay });
  check('totalItems do informe = 5', fp && fp.totalItems === 5, fp && fp.totalItems);
  check('alocações: 3 classes', fp && Array.isArray(fp.allocations) && fp.allocations.length === 3, fp && fp.allocations);
  const allocCri = fp && fp.allocations.find((a) => a.assetClass === 'cri');
  const allocRe = fp && fp.allocations.find((a) => a.assetClass === 'real_estate');
  check('alocação CRI: 75,00% do valor declarado', allocCri && allocCri.pctDisplay === '75,00%', allocCri);
  check('alocação imóveis: valor e percentual null (NUNCA 0%)', allocRe && allocRe.value === null && allocRe.pct === null && allocRe.pctDisplay === null, allocRe);
  check('imóveis: 2 itens, maior receita primeiro', fp && fp.properties.length === 2 && fp.properties[0].name === 'Galpão Logístico A', fp && fp.properties.map((p) => p.name));
  check('imóvel A: endereço, área e participação na receita formatados', fp && fp.properties[0].address.includes('Cajamar/SP') && fp.properties[0].areaDisplay === '100.000,00 m²' && fp.properties[0].revenueShareDisplay === '60,00%', fp && fp.properties[0]);
  check('imóvel B: inadimplência null na fonte continua null (não vira 0%)', fp && fp.properties[1].delinquency === null && fp.properties[1].delinquencyDisplay === null, fp && fp.properties[1]);
  check('imóvel B: vacância 10,00%', fp && fp.properties[1].vacancyDisplay === '10,00%', fp && fp.properties[1]);
  check('ativos financeiros: 2 CRIs com emissor', fp && fp.financialAssets.length === 2 && fp.financialAssets[0].issuer === 'SECURITIZADORA X', fp && fp.financialAssets);
  check('fundos investidos: 1 item (XPML11)', fp && fp.fundHoldings.length === 1 && fp.fundHoldings[0].name.includes('XPML11'), fp && fp.fundHoldings);

  const detRepeat = await getJson(detPort, '/api/analyze?ticker=HGLG11', C);
  check('revisita (cache): carteira detalhada continua presente', detRepeat.body.cached === true && detRepeat.body.fiiPortfolio !== null, { cached: detRepeat.body.cached, fiiPortfolio: detRepeat.body.fiiPortfolio === null ? null : 'presente' });

  const partial2 = await getJson(detPort, '/api/analyze?ticker=HCTR11', C);
  check('papel como 2ª análise (parcial): fiiPortfolio = null', partial2.status === 200 && partial2.body.fiiPortfolio === null, { status: partial2.status, fiiPortfolio: partial2.body.fiiPortfolio });

  const P = 'teste-papel';
  const papel = await getJson(detPort, '/api/analyze?ticker=HCTR11', P);
  const fpp = papel.body.fiiPortfolio;
  check('papel na degustação: HTTP 200, tasting = true, detalhe presente', papel.status === 200 && papel.body.tasting === true && fpp !== null, { status: papel.status, tasting: papel.body.tasting });
  check('papel: 3 CRIs com emissor, maior valor primeiro', fpp && fpp.financialAssets.length === 3 && fpp.financialAssets[0].issuer === 'SECURITIZADORA A' && fpp.financialAssets[0].value === 500000, fpp && fpp.financialAssets.map((a) => a.issuer));
  check('papel: alocação CRI = 90,00% e LCI rotulada', fpp && fpp.allocations.find((a) => a.assetClass === 'cri').pctDisplay === '90,00%' && fpp.allocations.find((a) => a.assetClass === 'lci').label.includes('LCIs'), fpp && fpp.allocations);
  check('papel: CRI com vencimento preservado', fpp && fpp.financialAssets[0].maturityDate === '2030-01-15', fpp && fpp.financialAssets[0]);
  check('papel: lista de imóveis vazia (fundo sem imóveis)', fpp && Array.isArray(fpp.properties) && fpp.properties.length === 0);

  const S = 'teste-sem-detalhe';
  const semDet = await getJson(detPort, '/api/analyze?ticker=KNRI11', S);
  check('fundo sem detalhe na fonte: análise 200, painel completo, fiiPortfolio = null', semDet.status === 200 && semDet.body.isFii === true && semDet.body.fiiPanel && !semDet.body.fiiPanel.locked && semDet.body.fiiPortfolio === null, { status: semDet.status, fiiPortfolio: semDet.body.fiiPortfolio });

  const D = 'teste-divergente';
  const div = await getJson(detPort, '/api/analyze?ticker=MXRF11', D);
  check('símbolo divergente nas rotas v2: análise 200 e detalhe ignorado (null)', div.status === 200 && div.body.symbol === 'MXRF11' && div.body.fiiPortfolio === null, { status: div.status, symbol: div.body.symbol, fiiPortfolio: div.body.fiiPortfolio });

  const F = 'teste-fallback';
  const fb = await getJson(detPort, '/api/analyze?ticker=FALL11', F);
  check('fallback: /properties divergente, imóveis vêm da carteira', fb.status === 200 && fb.body.fiiPortfolio !== null && fb.body.fiiPortfolio.properties.length === 1 && fb.body.fiiPortfolio.properties[0].name === 'Imóvel Único', { status: fb.status, fiiPortfolio: fb.body.fiiPortfolio });
  check('fallback: referência vem da carteira (jun/2026)', fb.body.fiiPortfolio && fb.body.fiiPortfolio.referenceDate === '2026-06-30' && fb.body.fiiPortfolio.referenceDisplay === 'jun/2026', fb.body.fiiPortfolio && fb.body.fiiPortfolio.referenceDisplay);

  console.log('\n[17] Unidade — lib/gating.js com a carteira detalhada');
  const fpPayload = {
    symbol: 'HGLG11', isFii: true,
    indicators: [{ key: 'pvp' }, { key: 'assetsCount' }],
    fiiPanel: { vacancy: { display: '5,00%', source: 'brapi.dev' } },
    fiiPortfolio: { referenceDate: '2026-09-30', properties: [{ name: 'Galpão A' }], financialAssets: [{ name: 'CRI X' }] },
    score: {
      score: 80, summary: 'ok', whatMoves: { up: ['x'], down: [], missing: [] },
      criteria: [{ key: 'pvp' }], pros: ['a'], cons: ['b'], warnings: ['c'],
    },
  };
  const proFp = applyPlanGating(fpPayload, true);
  check('pro: fiiPortfolio integral', proFp.fiiPortfolio !== null && proFp.fiiPortfolio.properties.length === 1);
  const tastingFp = applyPlanGating(fpPayload, false, { tasting: true });
  check('degustação: fiiPortfolio integral', tastingFp.fiiPortfolio !== null && tastingFp.fiiPortfolio.financialAssets.length === 1);
  const freeFp = applyPlanGating(fpPayload, false);
  check('free parcial: fiiPortfolio = null e locked.fiiPortfolio = true', freeFp.fiiPortfolio === null && freeFp.locked.fiiPortfolio === true, { fiiPortfolio: freeFp.fiiPortfolio, locked: freeFp.locked });
  check('free parcial: payload original NÃO foi mutado', fpPayload.fiiPortfolio !== null && fpPayload.fiiPortfolio.properties.length === 1);

  console.log('\n[18] Front: carteira detalhada renderizável');
  const appJs2Res = await fetch(`http://127.0.0.1:${detPort}/app.js`);
  const appJs2 = await appJs2Res.text();
  check('front tem o botão "Ver a carteira detalhada"', appJs2.includes('Ver a carteira detalhada'));
  check('front renderiza o bloco portfolioDetail', appJs2.includes('portfolioDetail'));
  check('front mostra a referência do informe trimestral', appJs2.includes('informe trimestral da CVM'));
  const cssRes = await fetch(`http://127.0.0.1:${detPort}/style.css`);
  const css = await cssRes.text();
  check('CSS tem os estilos da carteira (.portfolio)', css.includes('.portfolio'));
  } finally {
    detApp.child.kill();
  }

  console.log('\n[29] Acesso do proprietário (OWNER_UNLOCK_CODE + X-Owner-Code)');
  // Unidade: isOwnerCode/ownerUnlockEnabled leem a variável a cada
  // chamada, então dá para exercitar direto neste processo.
  const subscription = require(path.join(ROOT, 'lib', 'subscription'));
  const OWNER_TEST_CODE = 'CODIGO-DONO-TESTE-123';
  const savedOwnerEnv = process.env.OWNER_UNLOCK_CODE;
  try {
    process.env.OWNER_UNLOCK_CODE = OWNER_TEST_CODE;
    check('unidade: recurso ligado com a variável definida', subscription.ownerUnlockEnabled() === true);
    check('unidade: código certo confere', subscription.isOwnerCode(OWNER_TEST_CODE) === true);
    check('unidade: código errado não confere', subscription.isOwnerCode('codigo-errado') === false);
    check('unidade: código vazio/ausente não confere', subscription.isOwnerCode('') === false && subscription.isOwnerCode(undefined) === false && subscription.isOwnerCode(null) === false);
    delete process.env.OWNER_UNLOCK_CODE;
    check('unidade: sem a variável, recurso desligado', subscription.ownerUnlockEnabled() === false);
    check('unidade: sem a variável, qualquer código é ignorado', subscription.isOwnerCode(OWNER_TEST_CODE) === false);
  } finally {
    if (savedOwnerEnv === undefined) delete process.env.OWNER_UNLOCK_CODE;
    else process.env.OWNER_UNLOCK_CODE = savedOwnerEnv;
  }

  const ownerPort = 3477;
  const ownerApp = await startApp({
    PORT: String(ownerPort),
    BRAPI_TOKEN: 'chave-de-teste',
    BRAPI_BASE_URL: mockBase,
    FREE_DAILY_LIMIT: '5',
    OWNER_UNLOCK_CODE: OWNER_TEST_CODE,
  });
  try {
    await waitReady(ownerPort);
    const OWN = { 'X-Owner-Code': OWNER_TEST_CODE };
    const WRONG = { 'X-Owner-Code': 'codigo-errado' };
    const D = 'aparelho-do-dono';

    // (a) Código certo: Premium de verdade, sem tocar na cota gratuita.
    const o1 = await getJson(ownerPort, '/api/analyze?ticker=PETR4', D, OWN);
    check('(a) dono, 1ª análise: 200 e plan = pro', o1.status === 200 && o1.body.plan === 'pro', { status: o1.status, plan: o1.body.plan });
    check('(a) dono, 1ª análise: locked = null e tasting = false', o1.body.locked === null && o1.body.tasting === false, { locked: o1.body.locked, tasting: o1.body.tasting });
    const o2 = await getJson(ownerPort, '/api/analyze?ticker=VALE3', D, OWN);
    check('(a) dono, 2ª análise distinta: 200 e plan = pro', o2.status === 200 && o2.body.plan === 'pro', { status: o2.status, plan: o2.body.plan });
    check('(a) dono, 2ª análise COMPLETA (whatMoves e criteria enviados)', o2.body.score.whatMoves !== null && Array.isArray(o2.body.score.criteria) && o2.body.score.criteria.length > 0);
    check('(a) dono: usage da análise é o do plano pro (sem contadores)', o2.body.usage.plan === 'pro' && o2.body.usage.used === null && o2.body.usage.remaining === null, o2.body.usage);
    const uDono = await getJson(ownerPort, '/api/usage', D, OWN);
    check('(a) /api/usage com o código: plan = pro', uDono.body.plan === 'pro', uDono.body);
    const uSem = await getJson(ownerPort, '/api/usage', D);
    check('(a) contador gratuito do aparelho NÃO foi consumido (used = 0, sem degustação)', uSem.body.plan === 'free' && uSem.body.used === 0 && uSem.body.tastingUsed === false, uSem.body);
    const stDono = await getJson(ownerPort, '/api/subscription/status', D, OWN);
    check('(a) /api/subscription/status com o código: plan = pro', stDono.body.plan === 'pro', stDono.body);
    check('(a) o código NUNCA aparece nas respostas', !JSON.stringify(o2.body).includes(OWNER_TEST_CODE) && !JSON.stringify(uDono.body).includes(OWNER_TEST_CODE) && !JSON.stringify(stDono.body).includes(OWNER_TEST_CODE));

    // (d) Comparador liberado para o dono, sem consumir a cota.
    const cmpDono = await getJson(ownerPort, '/api/compare?a=PETR4&b=VALE3', D, OWN);
    check('(d) comparador com o código do dono: 200 com os 2 ativos', cmpDono.status === 200 && Array.isArray(cmpDono.body.assets) && cmpDono.body.assets.length === 2, { status: cmpDono.status });
    const uAposCmp = await getJson(ownerPort, '/api/usage', D);
    check('(d) comparador do dono NÃO consumiu a cota gratuita', uAposCmp.body.used === 0, uAposCmp.body);

    // (b) Código errado: gratuito normal, sem pista do recurso.
    const E = 'aparelho-codigo-errado';
    const w1 = await getJson(ownerPort, '/api/analyze?ticker=PETR4', E, WRONG);
    check('(b) código errado, 1ª análise: gratuito (degustação completa)', w1.status === 200 && w1.body.plan === 'free' && w1.body.tasting === true, { status: w1.status, plan: w1.body.plan, tasting: w1.body.tasting });
    const w2 = await getJson(ownerPort, '/api/analyze?ticker=VALE3', E, WRONG);
    check('(b) código errado, 2ª análise: PARCIAL (whatMoves null, detailsLocked)', w2.status === 200 && w2.body.plan === 'free' && w2.body.score.whatMoves === null && w2.body.score.detailsLocked === true, { status: w2.status, plan: w2.body.plan });
    const uErr = await getJson(ownerPort, '/api/usage', E, WRONG);
    check('(b) /api/usage com código errado: plan = free', uErr.body.plan === 'free', uErr.body);
    const cmpErr = await getJson(ownerPort, '/api/compare?a=PETR4&b=VALE3', E, WRONG);
    check('(b) comparador com código errado: 402 paywall', cmpErr.status === 402 && cmpErr.body.error.type === 'paywall', cmpErr.status);

    // Front: o item discreto e o envio do cabeçalho existem.
    const htmlRes = await fetch(`http://127.0.0.1:${ownerPort}/app`);
    const htmlOwner = await htmlRes.text();
    check('front: item "Acesso do proprietário" no HTML', htmlOwner.includes('Acesso do proprietário'));
    const jsRes = await fetch(`http://127.0.0.1:${ownerPort}/app.js`);
    const jsOwner = await jsRes.text();
    check('front: app.js envia o cabeçalho X-Owner-Code', jsOwner.includes('X-Owner-Code'));
    check('front: app.js guarda o código na chave própria do aparelho', jsOwner.includes('bolsave.ownerCode'));
  } finally {
    ownerApp.child.kill();
  }

  console.log('\n[29b] Acesso do proprietário DESLIGADO (sem OWNER_UNLOCK_CODE)');
  const offPort = 3479;
  const offApp = await startApp({
    PORT: String(offPort),
    BRAPI_TOKEN: 'chave-de-teste',
    BRAPI_BASE_URL: mockBase,
    FREE_DAILY_LIMIT: '5',
    OWNER_UNLOCK_CODE: undefined,
  });
  try {
    await waitReady(offPort);
    const OWN = { 'X-Owner-Code': OWNER_TEST_CODE };
    const S = 'aparelho-sem-variavel';
    const s1 = await getJson(offPort, '/api/analyze?ticker=PETR4', S, OWN);
    check('(c) sem a variável, 1ª análise com cabeçalho: gratuito (degustação)', s1.status === 200 && s1.body.plan === 'free' && s1.body.tasting === true, { status: s1.status, plan: s1.body.plan });
    const s2 = await getJson(offPort, '/api/analyze?ticker=VALE3', S, OWN);
    check('(c) sem a variável, 2ª análise com cabeçalho: PARCIAL', s2.status === 200 && s2.body.plan === 'free' && s2.body.score.whatMoves === null, { status: s2.status, plan: s2.body.plan });
    const uOff = await getJson(offPort, '/api/usage', S, OWN);
    check('(c) sem a variável, /api/usage com cabeçalho: plan = free', uOff.body.plan === 'free', uOff.body);
    const cmpOff = await getJson(offPort, '/api/compare?a=PETR4&b=VALE3', S, OWN);
    check('(c) sem a variável, comparador com cabeçalho: 402 paywall', cmpOff.status === 402 && cmpOff.body.error.type === 'paywall', cmpOff.status);
  } finally {
    offApp.child.kill();
  }

  mock.close();
  console.log(`\nResultado: ${passed} passaram, ${failed} falharam.`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((err) => {
  console.error('Erro fatal na suíte:', err);
  process.exit(1);
});
