'use strict';

/**
 * Contador de uso do plano gratuito (freemium) — modelo HÍBRIDO.
 *
 * Regra: cada usuário/dispositivo tem FREE_DAILY_LIMIT análises por dia
 * (padrão: 5), contadas POR ATIVO DISTINTO: analisar o mesmo ativo várias
 * vezes no mesmo dia conta uma única vez. O dia vira à meia-noite no fuso
 * America/Sao_Paulo. Só contam análises concluídas com sucesso.
 *
 * DEGUSTAÇÃO DIÁRIA (modelo híbrido aprovado em 2026-12-21): a PRIMEIRA
 * análise de ativo distinto do dia é a "degustação" daquele visitante —
 * ela é entregue COMPLETA (sem o recorte de lib/gating.js). Da 2ª à 5ª, o
 * conteúdo é parcial; da 6ª em diante, paywall. Este módulo registra qual
 * foi o ativo da degustação (o primeiro distinto do dia) para o servidor
 * saber, a cada requisição, se deve aplicar o recorte ou não — inclusive
 * em revisitas: voltar ao ativo da degustação no mesmo dia continua
 * entregando a análise completa, mesmo vindo do cache.
 *
 * O comparador (GET /api/compare) é recurso Premium e NÃO usa este
 * contador: não-assinantes são recusados com 402 antes de qualquer busca
 * (ver server.js e lib/gating.js).
 *
 * IMPLEMENTAÇÃO ATUAL: memória do processo (Map). Suficiente para testes e
 * para o primeiro lançamento pequeno. ATENÇÃO: ao reiniciar o servidor os
 * contadores zeram e, com várias instâncias, cada uma conta separado.
 * Para produção, troque os Maps por Redis ou banco de dados mantendo a
 * mesma interface: getUsage(identity) / hasAnalyzed(identity, ticker) /
 * registerAnalysis(identity, ticker) / getTasting(identity).
 */

const FREE_DAILY_LIMIT = parseInt(process.env.FREE_DAILY_LIMIT || '5', 10);
const TIMEZONE = 'America/Sao_Paulo';

// chave: `${identity}|${yyyy-mm-dd}` -> Set de códigos já analisados no dia
const counters = new Map();

// chave: `${identity}|${yyyy-mm-dd}` -> código do ativo da DEGUSTAÇÃO do dia
// (o primeiro ativo distinto analisado com sucesso naquele dia)
const tastings = new Map();

function todayKey(now = new Date()) {
  // Data no fuso do usuário (Brasil), formato YYYY-MM-DD.
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return parts; // en-CA produz YYYY-MM-DD
}

function keyFor(identity, now = new Date()) {
  return `${identity}|${todayKey(now)}`;
}

function setFor(identity) {
  const key = keyFor(identity);
  let set = counters.get(key);
  if (!set) {
    set = new Set();
    counters.set(key, set);
  }
  return set;
}

function getUsage(identity) {
  const key = keyFor(identity);
  const set = counters.get(key);
  const used = set ? set.size : 0;
  const tastingSymbol = tastings.get(key) || null;
  return {
    plan: 'free',
    used,
    limit: FREE_DAILY_LIMIT,
    remaining: Math.max(0, FREE_DAILY_LIMIT - used),
    // Degustação diária (modelo híbrido): qual ativo veio completo hoje.
    tastingSymbol,
    tastingUsed: tastingSymbol !== null,
  };
}

/**
 * Código do ativo da degustação do dia deste visitante — o primeiro ativo
 * distinto analisado com sucesso hoje — ou null se ele ainda não usou a
 * degustação. É esse ativo (e só ele) que o gratuito recebe COMPLETO.
 */
function getTasting(identity) {
  return tastings.get(keyFor(identity)) || null;
}

/** O usuário já analisou este ativo hoje? (repetir não consome vaga) */
function hasAnalyzed(identity, ticker) {
  const set = counters.get(keyFor(identity));
  return !!(set && ticker && set.has(ticker));
}

/**
 * Pode analisar? Se o ativo já foi analisado hoje, sempre pode (não consome
 * vaga nova). Caso contrário, precisa ter vaga restante.
 */
function canAnalyze(identity, ticker) {
  if (ticker && hasAnalyzed(identity, ticker)) return true;
  return getUsage(identity).remaining > 0;
}

/**
 * Registra uma análise concluída (por ativo distinto) e devolve o uso.
 * O primeiro ativo distinto do dia vira o ativo da DEGUSTAÇÃO do
 * visitante (entregue completo — ver lib/gating.js); os demais seguem o
 * recorte parcial até o limite diário.
 */
function registerAnalysis(identity, ticker) {
  if (ticker) {
    const key = keyFor(identity);
    const set = setFor(identity);
    const isNew = !set.has(ticker);
    set.add(ticker);
    if (isNew && !tastings.has(key)) tastings.set(key, ticker);
  }
  return getUsage(identity);
}

/** Limpeza simples para os Maps não crescerem para sempre. */
setInterval(() => {
  const today = todayKey();
  for (const key of counters.keys()) {
    if (!key.endsWith(`|${today}`)) counters.delete(key);
  }
  for (const key of tastings.keys()) {
    if (!key.endsWith(`|${today}`)) tastings.delete(key);
  }
}, 60 * 60 * 1000).unref();

module.exports = { FREE_DAILY_LIMIT, getUsage, canAnalyze, hasAnalyzed, registerAnalysis, getTasting };
