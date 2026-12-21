'use strict';

/**
 * Motor da nota fundamentalista do Bolsavê.
 *
 * Regras de confiança (não negociáveis):
 * - A nota só é exibida se a cobertura de dados for >= 50% dos critérios.
 *   Abaixo disso, retornamos score = null ("dados insuficientes").
 * - A nota tem TETO proporcional à cobertura: quanto menos dados a fonte
 *   entregou, menor a nota máxima possível.
 * - Dividend Yield extremo e P/VP muito baixo (desconto profundo) são
 *   tratados como RISCO/atenção, nunca como ponto positivo automático.
 *
 * Cada critério devolve: { key, label, value, display, points, max, stance, note }
 * stance: 'pro' | 'con' | 'warn' (atenção/risco)
 */

function criterion(key, label, value, display, points, max, stance, note) {
  return { key, label, value, display, points, max, stance, note };
}

function labelFor(score) {
  if (score >= 75) return 'Forte';
  if (score >= 55) return 'Bom';
  if (score >= 40) return 'Moderado';
  if (score >= 25) return 'Fraco';
  return 'Muito fraco';
}

/** Teto da nota conforme a cobertura (0..1). Cobertura 1 -> 100; 0,7 -> ~81. */
function capForCoverage(coverage) {
  return Math.round(35 + 65 * coverage);
}

/** Critérios esperados por tipo de ativo (para detectar o que falta). */
const EXPECTED = {
  stock: [
    { key: 'pl', label: 'P/L' },
    { key: 'roe', label: 'ROE' },
    { key: 'dy', label: 'Dividend Yield' },
    { key: 'pvp', label: 'P/VP' },
    { key: 'margin', label: 'Margem líquida' },
    { key: 'debt', label: 'Dívida / PL' },
  ],
  fii: [
    { key: 'pvp', label: 'P/VP' },
    { key: 'dy', label: 'Dividend Yield' },
    { key: 'vacancy', label: 'Vacância' },
    { key: 'leverage', label: 'Alavancagem' },
    { key: 'liquidity', label: 'Liquidez' },
  ],
};

/**
 * "O que faria a nota mudar" — leitura EDUCACIONAL derivada dos próprios
 * critérios já calculados: o que faria a nota tender a subir, o que faria
 * tender a cair e quais dados faltaram. Não é recomendação de nada: é a
 * explicação aberta da metodologia aplicada aos números atuais.
 */
function buildWhatMoves(available, missing, cap) {
  const up = available
    .filter((c) => c.points < c.max)
    .sort((a, b) => (1 - b.points / b.max) - (1 - a.points / a.max))
    .slice(0, 2)
    .map((c) => `A nota tenderia a subir se ${c.label} melhorasse — hoje está em ${c.display} (${c.note}).`);

  const down = available
    .filter((c) => c.max > 0 && c.points / c.max >= 0.75)
    .sort((a, b) => b.points / b.max - a.points / a.max)
    .slice(0, 2)
    .map((c) => `A nota tenderia a cair se ${c.label} piorasse — hoje é um ponto forte (${c.display}: ${c.note}).`);

  const missingTxt = missing.map(
    (m) =>
      `${m.label}: a fonte não entregou este dado. Se ele existisse, a nota ficaria mais completa — hoje o teto é ${cap} por causa da cobertura dos dados.`
  );

  return { up, down, missing: missingTxt };
}

function finalize(criteria, kind) {
  const available = criteria.filter(Boolean);
  const totalCriteria = kind === 'fii' ? FII_TOTAL : STOCK_TOTAL;
  const coverage = available.length / totalCriteria;
  const pros = available.filter((c) => c.stance === 'pro');
  const cons = available.filter((c) => c.stance === 'con');
  const warnings = available.filter((c) => c.stance === 'warn');
  const presentKeys = new Set(available.map((c) => c.key));
  const missing = (EXPECTED[kind] || []).filter((e) => !presentKeys.has(e.key));
  const cap = capForCoverage(coverage);
  const whatMoves = buildWhatMoves(available, missing, cap);

  if (coverage < 0.5) {
    return {
      score: null,
      label: 'Dados insuficientes',
      coverage,
      criteriaCount: available.length,
      criteriaTotal: totalCriteria,
      cap,
      criteria: available,
      pros: pros.map((c) => `${c.label}: ${c.display} — ${c.note}`),
      cons: cons.map((c) => `${c.label}: ${c.display} — ${c.note}`),
      warnings: warnings.map((c) => `${c.label}: ${c.display} — ${c.note}`),
      whatMoves,
      summary:
        'A fonte não entregou dados suficientes deste ativo para calcular uma nota confiável.',
    };
  }

  const raw = available.reduce((sum, c) => sum + c.points, 0);
  const maxAvailable = available.reduce((sum, c) => sum + c.max, 0);
  const normalized = Math.round((raw / maxAvailable) * 100);
  const score = Math.min(normalized, cap);

  const bestPro = pros.sort((a, b) => b.points / b.max - a.points / a.max)[0];
  const worstCon = [...cons, ...warnings].sort(
    (a, b) => a.points / a.max - b.points / b.max
  )[0];

  let summary;
  if (bestPro && worstCon) {
    summary = `Nota sustentada por ${bestPro.label.toLowerCase()} (${bestPro.display}), mas limitada por ${worstCon.label.toLowerCase()} (${worstCon.display}).`;
  } else if (bestPro) {
    summary = `Nota sustentada principalmente por ${bestPro.label.toLowerCase()} (${bestPro.display}).`;
  } else if (worstCon) {
    summary = `Nota limitada principalmente por ${worstCon.label.toLowerCase()} (${worstCon.display}).`;
  } else {
    summary = 'Nota calculada a partir dos indicadores disponíveis na fonte.';
  }

  return {
    score,
    label: labelFor(score),
    coverage,
    criteriaCount: available.length,
    criteriaTotal: totalCriteria,
    cap,
    criteria: available,
    pros: pros.map((c) => `${c.label}: ${c.display} — ${c.note}`),
    cons: cons.map((c) => `${c.label}: ${c.display} — ${c.note}`),
    warnings: warnings.map((c) => `${c.label}: ${c.display} — ${c.note}`),
    whatMoves,
    summary,
  };
}

/* ------------------------------- AÇÕES ------------------------------- */

const STOCK_TOTAL = 6;

function scoreStock(ind) {
  const criteria = [];

  if (isNum(ind.pl)) {
    const v = ind.pl;
    let points, stance, note;
    if (v < 0) { points = 0; stance = 'con'; note = 'empresa com prejuízo (P/L negativo)'; }
    else if (v <= 8) { points = 20; stance = 'pro'; note = 'preço baixo em relação ao lucro'; }
    else if (v <= 12) { points = 16; stance = 'pro'; note = 'preço razoável em relação ao lucro'; }
    else if (v <= 18) { points = 12; stance = 'pro'; note = 'preço moderado em relação ao lucro'; }
    else if (v <= 25) { points = 7; stance = 'con'; note = 'preço um pouco alto em relação ao lucro'; }
    else if (v <= 40) { points = 3; stance = 'con'; note = 'preço alto em relação ao lucro'; }
    else { points = 0; stance = 'con'; note = 'preço muito alto em relação ao lucro'; }
    criteria.push(criterion('pl', 'P/L', v, fmtNum(v), points, 20, stance, note));
  }

  if (isNum(ind.roe)) {
    const v = ind.roe; // em %
    let points, stance, note;
    if (v >= 20) { points = 20; stance = 'pro'; note = 'rentabilidade excelente sobre o patrimônio'; }
    else if (v >= 15) { points = 16; stance = 'pro'; note = 'boa rentabilidade sobre o patrimônio'; }
    else if (v >= 10) { points = 12; stance = 'pro'; note = 'rentabilidade razoável'; }
    else if (v >= 5) { points = 7; stance = 'con'; note = 'rentabilidade baixa'; }
    else if (v > 0) { points = 3; stance = 'con'; note = 'rentabilidade muito baixa'; }
    else { points = 0; stance = 'con'; note = 'rentabilidade negativa'; }
    criteria.push(criterion('roe', 'ROE', v, fmtPct(v), points, 20, stance, note));
  }

  if (isNum(ind.dy)) {
    const v = ind.dy; // em %
    let points, stance, note;
    if (v > 12) {
      points = 5; stance = 'warn';
      note = 'dividend yield extremo: costuma refletir queda forte do preço ou pagamento não recorrente — é risco, não oportunidade automática';
    }
    else if (v >= 3 && v <= 8) { points = 15; stance = 'pro'; note = 'distribuição de rendimentos saudável'; }
    else if (v > 8) { points = 11; stance = 'pro'; note = 'distribuição alta de rendimentos'; }
    else if (v >= 2) { points = 11; stance = 'pro'; note = 'distribuição razoável de rendimentos'; }
    else if (v >= 1) { points = 7; stance = 'con'; note = 'distribuição modesta de rendimentos'; }
    else if (v > 0) { points = 4; stance = 'con'; note = 'distribuição muito baixa'; }
    else { points = 2; stance = 'con'; note = 'não distribui rendimentos'; }
    criteria.push(criterion('dy', 'Dividend Yield', v, fmtPct(v), points, 15, stance, note));
  }

  if (isNum(ind.pvp)) {
    const v = ind.pvp;
    let points, stance, note;
    if (v < 0.5) {
      points = 4; stance = 'warn';
      note = 'desconto profundo sobre o patrimônio: em geral reflete desconfiança do mercado sobre a qualidade dos ativos — desconto sozinho não é oportunidade';
    }
    else if (v >= 0.8 && v <= 1.5) { points = 15; stance = 'pro'; note = 'preço próximo do valor patrimonial'; }
    else if (v >= 0.5 && v < 0.8) { points = 10; stance = 'pro'; note = 'algum desconto sobre o patrimônio'; }
    else if (v > 1.5 && v <= 2.5) { points = 10; stance = 'con'; note = 'prêmio moderado sobre o patrimônio'; }
    else { points = 5; stance = 'con'; note = 'prêmio alto sobre o patrimônio'; }
    criteria.push(criterion('pvp', 'P/VP', v, fmtNum(v), points, 15, stance, note));
  }

  if (isNum(ind.netMargin)) {
    const v = ind.netMargin; // em %
    let points, stance, note;
    if (v >= 20) { points = 15; stance = 'pro'; note = 'margem líquida excelente'; }
    else if (v >= 12) { points = 12; stance = 'pro'; note = 'margem líquida boa'; }
    else if (v >= 6) { points = 9; stance = 'pro'; note = 'margem líquida razoável'; }
    else if (v >= 2) { points = 5; stance = 'con'; note = 'margem líquida baixa'; }
    else if (v > 0) { points = 2; stance = 'con'; note = 'margem líquida muito baixa: quase não sobra lucro'; }
    else { points = 0; stance = 'con'; note = 'margem líquida negativa (prejuízo)'; }
    criteria.push(criterion('margin', 'Margem líquida', v, fmtPct(v), points, 15, stance, note));
  }

  if (isNum(ind.debtToEquity)) {
    const v = ind.debtToEquity; // em vezes (x)
    let points, stance, note;
    if (v <= 0.3) { points = 15; stance = 'pro'; note = 'dívida baixa em relação ao patrimônio'; }
    else if (v <= 0.7) { points = 12; stance = 'pro'; note = 'endividamento controlado'; }
    else if (v <= 1.2) { points = 9; stance = 'con'; note = 'endividamento moderado'; }
    else if (v <= 2) { points = 5; stance = 'con'; note = 'endividamento alto'; }
    else { points = 1; stance = 'con'; note = 'endividamento muito alto'; }
    criteria.push(criterion('debt', 'Dívida / PL', v, `${fmtNum(v)}x`, points, 15, stance, note));
  }

  return finalize(criteria, 'stock');
}

/* -------------------------------- FIIs -------------------------------- */

const FII_TOTAL = 5;

function scoreFii(ind) {
  const criteria = [];

  if (isNum(ind.pvp)) {
    const v = ind.pvp;
    let points, stance, note;
    if (v < 0.6) {
      points = 6; stance = 'warn';
      note = 'desconto profundo sobre o patrimônio do fundo: pode refletir problema nos ativos ou no mercado — exige investigação, não é oportunidade automática';
    }
    else if (v >= 0.85 && v <= 1.1) { points = 25; stance = 'pro'; note = 'preço próximo do valor patrimonial do fundo'; }
    else if (v >= 0.6 && v < 0.85) { points = 17; stance = 'pro'; note = 'desconto moderado sobre o patrimônio'; }
    else { points = 10; stance = 'con'; note = 'prêmio sobre o valor patrimonial do fundo'; }
    criteria.push(criterion('pvp', 'P/VP', v, fmtNum(v), points, 25, stance, note));
  }

  if (isNum(ind.dy)) {
    const v = ind.dy; // em %
    let points, stance, note;
    if (v > 14) {
      points = 6; stance = 'warn';
      note = 'dividend yield extremo para um FII: costuma refletir queda do preço ou rendimento não recorrente — é risco, não oportunidade automática';
    }
    else if (v >= 6 && v <= 11) { points = 25; stance = 'pro'; note = 'rendimento anual saudável para um FII'; }
    else if (v > 11) { points = 16; stance = 'warn'; note = 'rendimento bem acima do típico: confira a recorrência antes de confiar'; }
    else if (v >= 3) { points = 15; stance = 'con'; note = 'rendimento moderado para um FII'; }
    else if (v > 0) { points = 7; stance = 'con'; note = 'rendimento baixo para um FII'; }
    else { points = 0; stance = 'con'; note = 'sem rendimentos recentes'; }
    criteria.push(criterion('dy', 'Dividend Yield', v, fmtPct(v), points, 25, stance, note));
  }

  if (isNum(ind.vacancy)) {
    const v = ind.vacancy; // em %
    let points, stance, note;
    if (v <= 3) { points = 20; stance = 'pro'; note = 'vacância muito baixa: imóveis bem ocupados'; }
    else if (v <= 6) { points = 15; stance = 'pro'; note = 'vacância baixa'; }
    else if (v <= 10) { points = 9; stance = 'con'; note = 'vacância moderada: parte dos imóveis vazia'; }
    else { points = 3; stance = 'con'; note = 'vacância alta: muitos imóveis vazios'; }
    criteria.push(criterion('vacancy', 'Vacância', v, fmtPct(v), points, 20, stance, note));
  }

  if (isNum(ind.leverage)) {
    const v = ind.leverage; // em %
    let points, stance, note;
    if (v <= 10) { points = 15; stance = 'pro'; note = 'alavancagem baixa'; }
    else if (v <= 25) { points = 10; stance = 'con'; note = 'alavancagem moderada'; }
    else { points = 3; stance = 'con'; note = 'alavancagem alta: o fundo deve muito em relação ao patrimônio'; }
    criteria.push(criterion('leverage', 'Alavancagem', v, fmtPct(v), points, 15, stance, note));
  }

  if (isNum(ind.liquidity)) {
    const v = ind.liquidity; // volume médio diário em R$
    let points, stance, note;
    if (v >= 1_000_000) { points = 15; stance = 'pro'; note = 'alta liquidez: fácil comprar e vender'; }
    else if (v >= 300_000) { points = 11; stance = 'pro'; note = 'liquidez razoável'; }
    else if (v >= 50_000) { points = 6; stance = 'con'; note = 'liquidez baixa: pode ser difícil vender rápido'; }
    else { points = 2; stance = 'con'; note = 'liquidez muito baixa'; }
    criteria.push(criterion('liquidity', 'Liquidez', v, fmtMoney(v), points, 15, stance, note));
  }

  return finalize(criteria, 'fii');
}

/* ------------------------------ utilidades ----------------------------- */

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function fmtNum(v) {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtPct(v) {
  return `${fmtNum(v)}%`;
}

function fmtMoney(v) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
}

/**
 * Formato de PREÇO de cotação (B3): sempre 2 casas decimais — R$ 6,54,
 * R$ 41,21. É separado do fmtMoney de propósito: valores grandes
 * (patrimônio, liquidez, valores da carteira) ficam certos arredondados
 * para reais inteiros, mas preço de cota SEM centavos está errado
 * (R$ 6,54 viraria "R$ 7").
 */
function fmtPrice(v) {
  return v.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

module.exports = { scoreStock, scoreFii, fmtNum, fmtPct, fmtMoney, fmtPrice, isNum };
