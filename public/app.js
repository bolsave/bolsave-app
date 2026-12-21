'use strict';

/* Bolsavê — front-end. Toda a inteligência (e a chave da fonte) fica no servidor. */

const HELP = {
  pl: {
    title: 'P/L — Preço sobre Lucro',
    what: 'Mostra quantos anos de lucro atual da empresa seriam necessários para "pagar" o preço da ação.',
    how: 'É o preço da ação dividido pelo lucro por ação dos últimos 12 meses.',
    read: 'Em geral, quanto menor, mais "barata" a ação em relação ao lucro. Mas P/L baixo demais pode indicar que o mercado espera problemas.',
  },
  roe: {
    title: 'ROE — Retorno sobre o Patrimônio',
    what: 'Mede quanto de lucro a empresa gera com o dinheiro dos sócios.',
    how: 'Lucro líquido dividido pelo patrimônio líquido, em %.',
    read: 'Acima de 15% costuma ser bom. Abaixo de 5% indica rentabilidade fraca.',
  },
  dy: {
    title: 'Dividend Yield (DY)',
    what: 'Quanto a empresa/fundo pagou em rendimentos em relação ao preço, nos últimos 12 meses.',
    how: 'Rendimentos pagos por ação/cota divididos pelo preço atual, em %.',
    read: 'Entre 3% e 8% costuma ser saudável. DY muito alto (acima de 12%) é sinal de atenção: pode ser queda do preço ou pagamento que não se repete.',
  },
  pvp: {
    title: 'P/VP — Preço sobre Valor Patrimonial',
    what: 'Compara o preço com o valor do patrimônio por ação/cota.',
    how: 'Preço dividido pelo valor patrimonial por ação/cota.',
    read: 'Perto de 1 é o "preço justo" contábil. Muito abaixo de 1 pode ser desconto — ou desconfiança do mercado sobre os ativos.',
  },
  margin: {
    title: 'Margem Líquida',
    what: 'De cada R$ 100 de receita, quanto sobra de lucro no final.',
    how: 'Lucro líquido dividido pela receita líquida, em %.',
    read: 'Quanto maior, mais eficiente e protegida é a empresa. Margem perto de zero significa que quase não sobra lucro.',
  },
  debt: {
    title: 'Dívida / PL',
    what: 'Quanto a empresa deve em relação ao patrimônio dos sócios.',
    how: 'Dívida total dividida pelo patrimônio líquido.',
    read: 'Até 1x costuma ser administrável. Acima de 2x é endividamento alto e merece atenção.',
  },
  vacancy: {
    title: 'Vacância (FII)',
    what: 'Percentual dos imóveis do fundo que está vazio, sem inquilino.',
    how: 'Área vaga dividida pela área total dos imóveis, em %.',
    read: 'Quanto menor, melhor: imóvel vazio não gera aluguel. Acima de 10% é sinal de atenção.',
  },
  defaultRate: {
    title: 'Inadimplência (FII)',
    what: 'Percentual dos aluguéis/contratos que o fundo deveria receber e não recebeu.',
    how: 'Valores em atraso divididos pelo total a receber, em %.',
    read: 'Quanto menor, melhor. Inadimplência alta corrói os rendimentos.',
  },
  leverage: {
    title: 'Alavancagem (FII)',
    what: 'Quanto o fundo deve em relação ao seu patrimônio.',
    how: 'Obrigações e dívidas divididas pelo patrimônio líquido do fundo, em %.',
    read: 'Até 10% é baixo. Alavancagem alta aumenta o risco do fundo.',
  },
  liquidity: {
    title: 'Liquidez',
    what: 'Quanto dinheiro o ativo movimenta por dia na bolsa, em média.',
    how: 'Volume financeiro médio negociado por dia.',
    read: 'Liquidez alta facilita comprar e vender sem distorcer o preço. Liquidez muito baixa pode dificultar a venda.',
  },
  assetsCount: {
    title: 'Ativos na Carteira (FII)',
    what: 'Quantidade de imóveis (ou de papéis/CRIs) que o fundo possui.',
    how: 'Contagem dos ativos divulgados pelo fundo na fonte de dados.',
    read: 'Mais ativos tende a significar mais diversificação — um problema em um imóvel pesa menos no todo.',
  },
  fundType: {
    title: 'Tipo de Fundo (FII)',
    what: 'A estratégia do fundo: tijolo (imóveis físicos), papel (CRIs e recebíveis), híbrido, entre outros.',
    how: 'Classificação divulgada pelo fundo na fonte de dados.',
    read: 'Fundos de tijolo dependem de aluguéis e vacância; fundos de papel dependem da qualidade dos créditos e da inadimplência.',
  },
  navPerShare: {
    title: 'Valor patrimonial por cota (FII)',
    what: 'Quanto vale, no papel, a fatia do patrimônio do fundo que cabe em uma cota.',
    how: 'Patrimônio líquido do fundo dividido pelo número de cotas.',
    read: 'Comparar com o preço mostra o P/VP: preço abaixo do valor patrimonial é desconto; acima, é prêmio.',
  },
  equity: {
    title: 'Patrimônio líquido (FII)',
    what: 'O tamanho do fundo: quanto ele tem de patrimônio (ativos menos obrigações).',
    how: 'Soma dos ativos do fundo menos as dívidas e obrigações, divulgada pela fonte.',
    read: 'Fundos maiores tendem a ser mais diversificados e negociados, mas tamanho sozinho não é qualidade.',
  },
  totalInvestors: {
    title: 'Cotistas (FII)',
    what: 'Quantas pessoas e instituições investem no fundo.',
    how: 'Número de cotistas divulgado pelo fundo na fonte de dados.',
    read: 'Muitos cotistas costumam acompanhar boa liquidez; poucos cotistas concentram o fundo.',
  },
  consistency: {
    title: 'Consistência dos rendimentos (FII)',
    what: 'Em quantos dos últimos 12 meses o fundo realmente pagou rendimentos.',
    how: 'Contagem dos pagamentos feitos nos últimos 12 meses, segundo a fonte.',
    read: 'Pagamento todo mês é o comportamento esperado de um FII de renda. Meses sem pagamento merecem investigação.',
  },
  portfolio: {
    title: 'Carteira detalhada (FII)',
    what: 'A lista oficial do que o fundo realmente tem: os imóveis, os CRIs (empréstimos ligados a imóveis), as cotas de outros fundos e demais ativos.',
    how: 'Vem do informe trimestral que todo FII é obrigado a declarar à CVM, republicado pela fonte de dados. Por isso a data é a do trimestre do informe, não a de hoje.',
    read: 'Olhe a concentração: se um único imóvel ou devedor responde por uma fatia grande da receita, um problema nele pesa muito no fundo inteiro. Carteira espalhada dilui o risco.',
  },
};

/* Exemplos com dinheiro real, um por indicador (linguagem simples). */
const EXAMPLES = {
  pl: 'Se a ação custa R$ 20 e a empresa lucra R$ 2 por ação no ano, o P/L é 10 — seriam 10 anos de lucro nesse ritmo para somar o preço da ação.',
  roe: 'ROE de 15% significa que, de cada R$ 100 de patrimônio, a empresa gerou R$ 15 de lucro no ano.',
  dy: 'DY de 6% significa que quem investe R$ 1.000 receberia cerca de R$ 60 em rendimentos em 12 meses, se os pagamentos se repetirem.',
  pvp: 'P/VP 0,85 = você paga R$ 0,85 por cada R$ 1 de patrimônio. P/VP 1,20 = você paga R$ 1,20 por cada R$ 1 de patrimônio.',
  margin: 'Margem líquida de 10% = de cada R$ 100 que a empresa vende, sobram R$ 10 de lucro no fim das contas.',
  debt: 'Dívida/PL de 1x = a empresa deve o equivalente a todo o seu patrimônio (se o patrimônio é R$ 100, a dívida é R$ 100).',
  vacancy: 'Vacância de 5% = de cada 20 imóveis (ou salas) do fundo, 1 está vazio, sem pagar aluguel.',
  defaultRate: 'Inadimplência de 2% = de cada R$ 100 que o fundo deveria receber, R$ 2 estão em atraso.',
  leverage: 'Alavancagem de 20% = para cada R$ 100 de patrimônio, o fundo carrega cerca de R$ 20 em dívidas e obrigações.',
  liquidity: 'Liquidez de R$ 1 milhão por dia = em média, R$ 1 milhão em cotas/ações mudam de dono todo dia na bolsa.',
  assetsCount: 'Um fundo com 10 imóveis dilui o problema de 1 imóvel vazio entre os outros 9; num fundo com 2 imóveis, o mesmo problema pesa metade da carteira.',
  fundType: 'FII de tijolo ganha com aluguéis de imóveis físicos; FII de papel ganha com juros de empréstimos ligados a imóveis (CRIs).',
  navPerShare: 'Se o valor patrimonial é R$ 6,88 por cota e a cota custa R$ 6,54, você está pagando menos do que a fatia de patrimônio que ela representa.',
  equity: 'Um fundo com R$ 350 milhões de patrimônio é um fundo de porte médio: grande o bastante para diversificar, sem ser gigante.',
  totalInvestors: 'Um fundo com 150 mil cotistas tem muita gente comprando e vendendo — isso costuma facilitar a sua entrada e saída.',
  consistency: 'Um fundo que pagou nos 12 meses do ano manteve o comportamento de renda mensal que o cotista espera dele.',
  portfolio: 'Se um imóvel responde por 30% da receita do fundo e fica vazio, até 30% do aluguel some de uma vez. Num fundo em que o maior imóvel responde por 3%, o mesmo problema quase não aparece no rendimento.',
};

/*
 * Microlições educativas: o erro clássico ligado a cada indicador.
 * Uma frase curta, exibida na análise conforme o ponto que mais merece
 * atenção (critério em atenção/risco ou contra). Conteúdo educacional —
 * não é recomendação de investimento.
 */
const LESSONS = {
  pl: 'Erro clássico: comprar só porque o P/L parece baixo. Às vezes o mercado já espera que o lucro caia.',
  roe: 'Erro clássico: olhar o ROE de um ano só. Rentabilidade boa de verdade é a que se repete por vários anos.',
  dy: 'Erro clássico: escolher só pelo Dividend Yield alto. DY muito alto pode ser preço em queda ou pagamento que não se repete — confira a saúde do ativo, não só o rendimento.',
  pvp: 'Erro clássico: achar que P/VP baixo é sempre pechincha. Desconto grande pode esconder problema nos ativos.',
  margin: 'Erro clássico: olhar só o tamanho da empresa. A margem mostra quanto do que ela vende vira lucro de verdade.',
  debt: 'Erro clássico: ignorar a dívida. Empresa muito endividada sofre mais quando os juros sobem.',
  vacancy: 'Erro clássico: ignorar a vacância do FII. Imóvel vazio não paga aluguel — e o rendimento do fundo cai junto.',
  defaultRate: 'Erro clássico: não olhar a inadimplência. Se inquilinos ou devedores atrasam, o rendimento do fundo é o primeiro a sofrer.',
  leverage: 'Erro clássico: ignorar a alavancagem do fundo. Dívida alta amplia os ganhos, mas também as perdas.',
  liquidity: 'Erro clássico: esquecer a liquidez. Ativo pouco negociado pode ser difícil de vender quando você precisar do dinheiro.',
  assetsCount: 'Erro clássico: não olhar a concentração. Fundo com poucos ativos sente muito mais o problema de um único imóvel ou devedor.',
  fundType: 'Erro clássico: tratar todo FII igual. Tijolo depende de aluguéis e vacância; papel depende da qualidade dos créditos e da inadimplência.',
};

/** Escolhe a microlição mais relevante: critério em atenção, depois contra. */
function pickLesson(score, isFii) {
  const criteria = (score && score.criteria) || [];
  const warn = criteria.find((c) => c.stance === 'warn');
  if (warn && LESSONS[warn.key]) return LESSONS[warn.key];
  const con = criteria.find((c) => c.stance === 'con');
  if (con && LESSONS[con.key]) return LESSONS[con.key];
  return isFii ? LESSONS.dy : LESSONS.pl;
}

/* ------------------------------ identidade ------------------------------ */

function deviceId() {
  let id = localStorage.getItem('bolsave.deviceId');
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
    localStorage.setItem('bolsave.deviceId', id);
  }
  return id;
}

/*
 * Acesso do proprietário: o código digitado pelo dono fica guardado SÓ
 * neste aparelho (localStorage, chave própria) e viaja no cabeçalho
 * X-Owner-Code. Quem confere é o SERVIDOR (variável OWNER_UNLOCK_CODE):
 * se o código confere, ele trata este aparelho como assinante Premium.
 * Código errado (ou recurso desligado no servidor) = plano gratuito
 * normal, sem nenhuma pista na interface além de "código não
 * reconhecido" ao tentar ativar.
 */
const OWNER_STORAGE_KEY = 'bolsave.ownerCode';
let ownerCodeValue = '';
try { ownerCodeValue = localStorage.getItem(OWNER_STORAGE_KEY) || ''; } catch { ownerCodeValue = ''; }

function apiHeaders() {
  const headers = { 'X-Device-Id': deviceId() };
  if (ownerCodeValue) headers['X-Owner-Code'] = ownerCodeValue;
  return headers;
}

/* --------------------------------- estado -------------------------------- */

const $ = (id) => document.getElementById(id);
const form = $('searchForm');
const input = $('tickerInput');
const statusBox = $('status');
const resultBox = $('result');

function showStatus(kind, message) {
  statusBox.hidden = false;
  statusBox.className = `status ${kind}`;
  statusBox.textContent = message;
}
function hideStatus() { statusBox.hidden = true; }

/* Plano atual conhecido (o servidor é a fonte da verdade; aqui é só para
 * ajustar a interface — ex.: anúncios não existem no Pro). */
let currentPlan = 'free';

function updateUsageChip(u) {
  const chip = $('usageChip');
  if (!u) { chip.textContent = ''; return; }
  currentPlan = u.plan === 'pro' ? 'pro' : 'free';
  if (u.plan === 'pro') { chip.innerHTML = 'Plano <strong>Pro</strong> · ilimitado'; refreshAds(); return; }
  // Modelo híbrido: o chip também mostra o estado da degustação do dia.
  let tastingTxt = '';
  if ('tastingUsed' in u) {
    tastingTxt = u.tastingUsed
      ? ` · Degustação completa de hoje usada${u.tastingSymbol ? ` em <strong>${esc(u.tastingSymbol)}</strong>` : ''}`
      : ' · Você ainda tem a <strong>degustação completa</strong> de hoje';
  }
  chip.innerHTML = `Grátis hoje: <strong>${u.remaining} de ${u.limit}</strong> análises restantes${tastingTxt}`;
  refreshAds();
}

/* ------------------------------- anúncios -------------------------------- */
/*
 * Anúncios leves (AdMob), SÓ no plano gratuito e SÓ quando o servidor
 * liga os slots (GET /api/config, ADMOB_ENABLED). Com os slots desligados,
 * NADA é renderizado — nenhum placeholder visível. Quando ligados, os
 * contêineres ficam vazios e marcados com data-ad-unit: quem preenche é a
 * integração da versão Android/TWA (AdMob nativo no wrapper) — ver README.
 */
let ADS = { enabled: false, slots: { search: '', result: '' } };

async function loadConfig() {
  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      const cfg = await res.json();
      if (cfg && cfg.ads) ADS = cfg.ads;
    }
  } catch { /* sem anúncios se a config falhar */ }
  refreshAds();
}

function adsActive() {
  return Boolean(ADS.enabled && currentPlan !== 'pro');
}

function refreshAds() {
  const slot = $('adSlotSearch');
  if (!slot) return;
  if (adsActive() && ADS.slots.search) {
    slot.dataset.adUnit = ADS.slots.search;
    slot.hidden = false;
    document.body.classList.add('has-ad-footer');
  } else {
    slot.hidden = true;
    document.body.classList.remove('has-ad-footer');
  }
}

/** Slot de banner ao final da análise (string vazia quando inativo). */
function resultAdHtml() {
  if (!adsActive() || !ADS.slots.result) return '';
  return `<div class="ad-slot ad-slot-result" data-ad-unit="${esc(ADS.slots.result)}"></div>`;
}

/* --------------------------- cartões de cadeado --------------------------- */

/** Cartão exibido no lugar de um bloco Premium para o plano gratuito. */
function lockCard(title, text) {
  return `<div class="locked-card">
    <div class="locked-icon" aria-hidden="true">🔒</div>
    <div class="locked-body"><h4>${esc(title)}</h4><p>${esc(text)}</p></div>
    <button class="locked-btn" type="button" data-open-paywall>Ver o Pro</button>
  </div>`;
}

/* --------------------- carteira detalhada de FIIs ------------------------ */
/*
 * Bloco fiiPortfolio do payload (só vem no painel completo — Pro e
 * degustação; no gratuito parcial o servidor manda null). É a composição
 * oficial do fundo no informe trimestral da CVM: alocação por classe,
 * imóveis (tijolo), CRIs e outros ativos financeiros (papel) e fundos
 * investidos (FoF). Campo null = a fonte não informou — exibimos
 * "não informado pela fonte", nunca zero.
 */

function portfolioHasContent(fp) {
  if (!fp) return false;
  return ['allocations', 'properties', 'financialAssets', 'fundHoldings', 'lands', 'rights']
    .some((k) => Array.isArray(fp[k]) && fp[k].length > 0);
}

/** O que aparece dentro da célula "Ativos na carteira": botão de abrir o
 * detalhe quando ele existe; a nota de ausência quando não existe. */
function portfolioCellExtra(fp) {
  if (fp) {
    return `<button class="ind-toggle" id="portfolioToggle" type="button">Ver a carteira detalhada ▾</button>`;
  }
  return '<div class="src">Detalhe da carteira não informado pela fonte</div>';
}

function portfolioDetailHtml(fp) {
  if (!fp) return '';
  const notInf = '<span class="not-available">não informado pela fonte</span>';
  const val = (v) => (v != null ? esc(v) : notInf);

  const refTxt = fp.referenceDisplay
    ? `informe trimestral da CVM de ${esc(fp.referenceDisplay)}`
    : 'informe trimestral da CVM';
  const totals = [];
  if (fp.totalItems != null) totals.push(`${fp.totalItems} ativos declarados`);
  if (fp.declaredValueDisplay) totals.push(`valor total de ${esc(fp.declaredValueDisplay)}`);
  if (fp.totalAreaDisplay) totals.push(`área total de ${esc(fp.totalAreaDisplay)}`);

  let html = `<div class="portfolio" id="portfolioDetail" hidden>
    <p class="pf-ref">📋 Carteira do fundo no ${refTxt} · Fonte: ${esc(fp.source || 'brapi.dev')}${totals.length ? `<br>${totals.join(' · ')}` : ''}</p>`;

  if ((fp.allocations || []).length) {
    html += `<h4>Onde o dinheiro está aplicado ${helpBtn('portfolio')}</h4>` + fp.allocations.map((a) => `
      <div class="alloc-row">
        <span class="alloc-label">${esc(a.label || a.assetClass || 'Classe de ativo')}</span>
        <span class="alloc-meta">${a.count != null ? `${a.count} ${a.count === 1 ? 'item' : 'itens'}` : ''}</span>
        <span>${a.valueDisplay != null ? esc(a.valueDisplay) : notInf}</span>
        <span class="alloc-pct">${a.pctDisplay != null ? esc(a.pctDisplay) : notInf}</span>
      </div>`).join('');
  }

  if ((fp.properties || []).length) {
    html += `<h4>Imóveis do fundo</h4>` + fp.properties.map((p) => `
      <div class="pf-item">
        <div class="pf-name">${val(p.name)}</div>
        ${p.address ? `<div class="pf-sub">${esc(p.address)}</div>` : ''}
        <div class="pf-nums">
          ${p.propertyClass ? `${esc(p.propertyClass)} · ` : ''}Área: ${val(p.areaDisplay)}${p.unitCount != null ? ` · ${p.unitCount} ${p.unitCount === 1 ? 'unidade' : 'unidades'}` : ''}<br>
          Vacância deste imóvel: ${val(p.vacancyDisplay)} · Inadimplência: ${val(p.delinquencyDisplay)} · Participação na receita do fundo: ${val(p.revenueShareDisplay)}
        </div>
      </div>`).join('');
  }

  if ((fp.financialAssets || []).length) {
    html += `<h4>Papéis e créditos da carteira</h4>` + fp.financialAssets.map((a) => `
      <div class="pf-item">
        <div class="pf-name">${val(a.name)}</div>
        <div class="pf-nums">${a.label ? `${esc(a.label)} · ` : ''}Valor: ${val(a.valueDisplay)} · Participação na carteira: ${val(a.pctDisplay)}${a.maturityDate ? ` · Vencimento: ${esc(a.maturityDate)}` : ''}</div>
      </div>`).join('');
  }

  if ((fp.fundHoldings || []).length) {
    html += `<h4>Fundos investidos</h4>` + fp.fundHoldings.map((a) => `
      <div class="pf-item">
        <div class="pf-name">${val(a.name)}</div>
        <div class="pf-nums">Valor: ${val(a.valueDisplay)} · Participação na carteira: ${val(a.pctDisplay)}</div>
      </div>`).join('');
  }

  const extraLists = [['Terrenos', fp.lands], ['Direitos', fp.rights]];
  for (const [title, list] of extraLists) {
    if ((list || []).length) {
      html += `<h4>${title}</h4>` + list.map((a) => `
        <div class="pf-item">
          <div class="pf-name">${val(a.name)}</div>
          <div class="pf-nums">Valor: ${val(a.valueDisplay)} · Participação na carteira: ${val(a.pctDisplay)}</div>
        </div>`).join('');
    }
  }

  if (!portfolioHasContent(fp)) {
    html += '<p class="not-available">Detalhe da carteira não informado pela fonte neste informe — só os totais do painel acima.</p>';
  }

  html += '</div>';
  return html;
}

/* ------------------------------ recentes --------------------------------- */

function getRecent() {
  try { return JSON.parse(localStorage.getItem('bolsave.recent') || '[]'); } catch { return []; }
}
function pushRecent(ticker) {
  const list = [ticker, ...getRecent().filter((t) => t !== ticker)].slice(0, 8);
  localStorage.setItem('bolsave.recent', JSON.stringify(list));
  renderRecent();
}
function renderRecent() {
  const box = $('recent');
  box.innerHTML = '';
  getRecent().forEach((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t;
    b.addEventListener('click', () => { input.value = t; form.requestSubmit(); });
    box.appendChild(b);
  });
}

/* -------------------------------- busca ---------------------------------- */

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const ticker = input.value.toUpperCase().trim();
  if (!ticker) return;
  await analyze(ticker);
});

async function analyze(ticker) {
  hideStatus();
  resultBox.hidden = true;
  const btn = $('searchBtn');
  btn.disabled = true;
  btn.textContent = 'Analisando…';

  try {
    const res = await fetch(`/api/analyze?ticker=${encodeURIComponent(ticker)}`, { headers: apiHeaders() });
    const data = await res.json().catch(() => null);

    if (!res.ok) {
      const err = (data && data.error) || {};
      if (err.type === 'paywall') {
        updateUsageChip({ plan: 'free', remaining: 0, limit: err.limit });
        openPaywall();
        return;
      }
      if (err.type === 'server_not_configured') {
        showStatus('warn', '⚠️ ' + (err.message || 'Servidor de dados não configurado.'));
        return;
      }
      showStatus('error', err.message || 'Algo deu errado. Tente de novo.');
      return;
    }

    renderResult(data);
    updateUsageChip(data.usage);
    pushRecent(data.symbol);
  } catch (e) {
    showStatus('error', 'Falha de conexão com o servidor. Confira sua internet e tente de novo.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Analisar';
  }
}

async function loadUsage() {
  try {
    const res = await fetch('/api/usage', { headers: apiHeaders() });
    if (res.ok) {
      const u = await res.json();
      updateUsageChip(u);
      syncOwnerUi(u);
    }
  } catch { /* sem chip se falhar */ }
}

/* ------------------------------ renderização ----------------------------- */

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function helpBtn(key) {
  return HELP[key] ? `<button class="help-btn" data-help="${key}" aria-label="O que é ${key}">?</button>` : '';
}

function fmtDateTime(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function renderResult(d) {
  const changeCls = d.changePercent == null ? '' : d.changePercent >= 0 ? 'up' : 'down';
  const changeTxt = d.changePercent == null
    ? ''
    : `${d.changePercent >= 0 ? '▲' : '▼'} ${Math.abs(d.changePercent).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% hoje`;

  const score = d.score || {};
  const hasScore = typeof score.score === 'number';

  // Selo de frescor: quando os dados foram buscados (e se vieram do cache).
  const fetchedTxt = fmtDateTime(d.fetchedAt);
  const freshness = fetchedTxt
    ? (d.cached
        ? `Dados do cache do servidor · buscados em ${fetchedTxt}`
        : `Dados atualizados em ${fetchedTxt}`)
    : (d.cached ? 'Dados do cache do servidor' : '');

  const pointsList = (items) =>
    items && items.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '<p class="not-available">Nada a destacar aqui.</p>';

  // Recorte por plano: o servidor já NÃO envia o conteúdo Premium ao plano
  // gratuito parcial (vem só o marcador d.locked) — aqui exibimos o cadeado.
  // Na DEGUSTAÇÃO do dia (d.tasting), a análise veio completa: mostramos o
  // selo em vez dos cadeados.
  const locked = d.locked || null;
  const tastingHtml = d.tasting
    ? `<div class="tasting-badge">🎁 Degustação completa de hoje — esta análise veio inteira, com tudo o que o Bolsavê Pro mostra.</div>`
    : '';

  const criteriaRows = (score.criteria || [])
    .map((c) => `<tr><td>${esc(c.label)}</td><td>${esc(c.display)}</td><td>${c.points} de ${c.max}</td><td>${esc(c.note)}</td></tr>`)
    .join('');

  const criteriaHtml = locked && locked.scoreDetails
    ? lockCard('Detalhes completos da nota', 'A tabela completa de critérios — com os pontos e a leitura de cada indicador — faz parte do Bolsavê Pro. No plano gratuito, você vê acima o resumo dos pontos a favor, contra e de atenção.')
    : `<div class="criteria">
          <table>
            <thead><tr><th>Critério</th><th>Valor</th><th>Pontos</th><th>Leitura</th></tr></thead>
            <tbody>${criteriaRows}</tbody>
          </table>
        </div>`;

  // "O que faria a nota mudar" — explicação educacional da própria nota.
  const moves = score.whatMoves || { up: [], down: [], missing: [] };
  const movesList = (title, items, cls) =>
    items && items.length
      ? `<div class="${cls}"><h4>${title}</h4><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`
      : '';
  const movesHtml = locked && locked.whatMoves
    ? lockCard('O que faria a nota mudar', 'A explicação do que faria esta nota subir ou cair — e quais dados faltaram — faz parte do conteúdo completo do Bolsavê Pro.')
    : (moves.up.length || moves.down.length || moves.missing.length)
    ? `<div class="moves">
         <h4 class="moves-title">O que faria a nota mudar</h4>
         <div class="points">
           ${movesList('Faria a nota subir', moves.up, 'pro')}
           ${movesList('Faria a nota cair', moves.down, 'con')}
           ${movesList('Dados que faltaram', moves.missing, 'warn')}
         </div>
       </div>`
    : '';

  // Resumo em 30 segundos: nota + até 3 pontos fortes + 1 ponto de atenção.
  const topPros = (score.pros || []).slice(0, 3);
  const topAttention = (score.warnings && score.warnings[0]) || (score.cons && score.cons[0]) || null;
  const summary30 = `
    <div class="summary30">
      <div class="s30-head">⏱ Resumo em 30 segundos</div>
      <p class="s30-score">${hasScore ? `Nota <strong>${score.score} de 100</strong> · ${esc(score.label)}` : '<strong>Sem nota</strong> — dados insuficientes na fonte'}</p>
      ${topPros.length ? `<p class="s30-label">Pontos fortes</p><ul>${topPros.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}
      ${topAttention ? `<p class="s30-label">Ponto de atenção</p><ul><li>${esc(topAttention)}</li></ul>` : ''}
    </div>`;

  const lesson = pickLesson(score, d.isFii);
  const lessonHtml = lesson ? `<div class="lesson">📚 <strong>Lição rápida:</strong> ${esc(lesson)}</div>` : '';

  const indicators = (d.indicators || [])
    .map((i) => `
      <div class="ind">
        <div class="k">${esc(i.label)} ${helpBtn(i.key)}</div>
        <div class="v">${esc(i.display)}</div>
        ${i.source ? `<div class="src">Fonte: ${esc(i.source)}</div>` : ''}
      </div>`)
    .join('');

  let fiiHtml = '';
  if (d.isFii && d.fiiPanel && d.fiiPanel.locked) {
    // Painel completo de FIIs é Premium: o servidor enviou só o marcador.
    fiiHtml = `<h3 class="section-title">Painel do fundo imobiliário</h3>`
      + lockCard('Painel completo de FIIs', 'Carteira detalhada, tipo do fundo e a fonte e a data de cada dado do fundo fazem parte do Bolsavê Pro. No plano gratuito, os indicadores principais do fundo estão na grade acima.');
  } else if (d.isFii && d.fiiPanel) {
    const p = d.fiiPanel;
    // Cada campo do painel é { display, source }; display null = a fonte
    // não informou o dado (nunca exibimos zero no lugar).
    const rows = [
      ['Tipo de fundo', p.fundType, 'fundType'],
      ['Vacância', p.vacancy, 'vacancy'],
      ['Inadimplência', p.defaultRate, 'defaultRate'],
      ['Ativos na carteira', p.assetsCount, 'assetsCount'],
      ['P/VP', p.pvp, 'pvp'],
      ['Dividend Yield', p.dy, 'dy'],
      ['Valor patrimonial por cota', p.navPerShare, 'navPerShare'],
      ['Patrimônio líquido', p.equity, 'equity'],
      ['Cotistas', p.totalInvestors, 'totalInvestors'],
      ['Consistência dos rendimentos', p.consistency, 'consistency'],
      ['Alavancagem', p.leverage, 'leverage'],
      ['Liquidez (vol. médio/dia)', p.liquidity, 'liquidity'],
    ];
    const cells = rows
      .map(([label, cell, key]) => {
        const value = cell && typeof cell === 'object' ? cell.display : cell;
        const source = cell && typeof cell === 'object' ? cell.source : null;
        return `
        <div class="ind">
          <div class="k">${label} ${helpBtn(key)}</div>
          <div class="v">${value != null ? esc(value) : '<span class="not-available">não informado pela fonte</span>'}</div>
          ${value != null && source ? `<div class="src">Fonte: ${esc(source)}</div>` : ''}
          ${key === 'assetsCount' ? portfolioCellExtra(d.fiiPortfolio) : ''}
        </div>`;
      })
      .join('');
    fiiHtml = `<h3 class="section-title">Painel do fundo imobiliário</h3><div class="grid">${cells}</div>${portfolioDetailHtml(d.fiiPortfolio)}`;
  }

  const coverageTxt = score.criteriaTotal
    ? `Nota calculada com ${score.criteriaCount} de ${score.criteriaTotal} indicadores${hasScore && score.cap < 100 ? ` · teto de ${score.cap} pela cobertura` : ''}.`
    : `Nota calculada com ${Math.round((score.coverage || 0) * 100)}% dos dados.`;

  resultBox.innerHTML = `
    <article class="card">
      <div class="asset-head">
        <div>
          <h2>${esc(d.symbol)} ${d.isFii ? '<span class="cache-badge">FII</span>' : ''}</h2>
          <p class="asset-name">${esc(d.name)}${d.sector ? ' · ' + esc(d.sector) : ''}</p>
          ${freshness ? `<p class="freshness">${esc(freshness)}</p>` : ''}
        </div>
        <div class="price">
          <div class="value">${esc(d.priceDisplay)}</div>
          <div class="change ${changeCls}">${changeTxt}</div>
          ${d.cached ? '<span class="cache-badge">cache do servidor</span>' : ''}
        </div>
      </div>

      ${tastingHtml}

      ${summary30}

      <div class="score-row">
        <div class="score-circle" style="--p:${hasScore ? score.score : 0}">
          <span class="num">${hasScore ? score.score : '—'}</span>
          <span class="of">de 100</span>
        </div>
        <div class="score-info">
          <p class="label">${hasScore ? esc(score.label) : 'Sem nota'}</p>
          <p class="summary">${esc(score.summary || '')}</p>
          <p class="coverage">${coverageTxt}</p>
          <button class="toggle-btn" id="detailsBtn" type="button">Ver os detalhes da nota</button>
        </div>
      </div>

      <div id="scoreDetails" hidden>
        <div class="points">
          <div class="pro"><h4>Pontos a favor</h4>${pointsList(score.pros)}</div>
          <div class="con"><h4>Pontos contra</h4>${pointsList(score.cons)}</div>
          <div class="warn"><h4>Pontos de atenção</h4>${pointsList(score.warnings)}</div>
        </div>
        ${criteriaHtml}
        ${movesHtml}
      </div>

      <h3 class="section-title">Indicadores</h3>
      <div class="grid">${indicators}</div>

      ${fiiHtml}

      ${lessonHtml}

      ${resultAdHtml()}
    </article>`;

  resultBox.hidden = false;

  $('detailsBtn').addEventListener('click', () => {
    const det = $('scoreDetails');
    det.hidden = !det.hidden;
    $('detailsBtn').textContent = det.hidden ? 'Ver os detalhes da nota' : 'Esconder os detalhes';
  });

  const portfolioToggle = $('portfolioToggle');
  if (portfolioToggle) {
    portfolioToggle.addEventListener('click', () => {
      const det = $('portfolioDetail');
      if (!det) return;
      det.hidden = !det.hidden;
      portfolioToggle.textContent = det.hidden ? 'Ver a carteira detalhada ▾' : 'Esconder a carteira detalhada ▴';
    });
  }

  resultBox.querySelectorAll('[data-help]').forEach((b) => {
    b.addEventListener('click', () => openHelp(b.getAttribute('data-help')));
  });

  resultBox.querySelectorAll('[data-open-paywall]').forEach((b) => {
    b.addEventListener('click', openPaywall);
  });
}

/* --------------------------------- ajuda --------------------------------- */

function openHelp(key) {
  const h = HELP[key];
  if (!h) return;
  $('helpTitle').textContent = h.title;
  $('helpWhat').textContent = h.what;
  $('helpHow').textContent = 'Como é calculado: ' + h.how;
  $('helpRead').textContent = 'Como interpretar: ' + h.read;
  $('helpExample').textContent = EXAMPLES[key] ? 'Exemplo com dinheiro real: ' + EXAMPLES[key] : '';
  $('helpModal').hidden = false;
}
$('helpClose').addEventListener('click', () => { $('helpModal').hidden = true; });
$('helpModal').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.hidden = true; });

/* ----------------------------- metodologia ------------------------------- */

$('methodBtn').addEventListener('click', () => { $('methodModal').hidden = false; });
$('methodClose').addEventListener('click', () => { $('methodModal').hidden = true; });
$('methodModal').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.hidden = true; });

/* ------------------------------ comparador ------------------------------- */

const CMP_LABELS = {
  pl: 'P/L', roe: 'ROE', dy: 'Dividend Yield', pvp: 'P/VP', margin: 'Margem líquida',
  debt: 'Dívida / PL', vacancy: 'Vacância', defaultRate: 'Inadimplência',
  leverage: 'Alavancagem', liquidity: 'Liquidez (vol. médio/dia)',
  assetsCount: 'Ativos na carteira', fundType: 'Tipo de fundo',
  navPerShare: 'Valor patrimonial por cota', equity: 'Patrimônio líquido',
  totalInvestors: 'Cotistas', consistency: 'Consistência dos rendimentos',
};
const CMP_ORDER = ['pl', 'roe', 'dy', 'pvp', 'margin', 'debt', 'vacancy', 'defaultRate', 'leverage', 'liquidity', 'assetsCount', 'fundType', 'navPerShare', 'equity', 'totalInvestors', 'consistency'];

$('compareForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const a = $('compareA').value.toUpperCase().trim();
  const b = $('compareB').value.toUpperCase().trim();
  if (!a || !b) { showStatus('warn', 'Digite os dois códigos para comparar.'); return; }
  await compare(a, b);
});

async function compare(a, b) {
  hideStatus();
  const box = $('compareResult');
  box.hidden = true;
  const btn = $('compareBtn');
  btn.disabled = true;
  btn.textContent = 'Comparando…';

  try {
    const res = await fetch(`/api/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`, { headers: apiHeaders() });
    const data = await res.json().catch(() => null);

    if (!res.ok) {
      const err = (data && data.error) || {};
      if (err.type === 'paywall') {
        // Comparador é Premium: a recusa NÃO é por limite de análises,
        // então o chip de uso não muda — só abrimos a tela de assinatura.
        openPaywall();
        return;
      }
      if (err.type === 'server_not_configured') {
        showStatus('warn', '⚠️ ' + (err.message || 'Servidor de dados não configurado.'));
        return;
      }
      showStatus('error', err.message || 'Algo deu errado na comparação. Tente de novo.');
      return;
    }

    renderCompare(data.assets);
    updateUsageChip(data.usage);
    data.assets.forEach((d) => pushRecent(d.symbol));
  } catch (e) {
    showStatus('error', 'Falha de conexão com o servidor. Confira sua internet e tente de novo.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Comparar';
  }
}

function renderCompare(assets) {
  const [x, y] = assets;
  const box = $('compareResult');
  const indOf = (d, key) => {
    const found = (d.indicators || []).find((i) => i.key === key);
    return found ? found.display : null;
  };
  const scoreTxt = (d) => {
    const s = d.score || {};
    return typeof s.score === 'number' ? `${s.score} de 100 · ${s.label}` : 'Sem nota (dados insuficientes)';
  };

  const rows = [
    ['Preço', (d) => d.priceDisplay],
    ['Nota fundamentalista', scoreTxt],
    ...CMP_ORDER
      .filter((key) => indOf(x, key) != null || indOf(y, key) != null)
      .map((key) => [CMP_LABELS[key] || key, (d) => indOf(d, key)]),
  ];

  const cell = (v) => (v != null && v !== ''
    ? esc(v)
    : '<span class="not-available">não informado pela fonte</span>');

  box.innerHTML = `
    <article class="card">
      <h3 class="section-title">Comparação lado a lado</h3>
      <div class="criteria compare-table">
        <table>
          <thead>
            <tr><th></th><th>${esc(x.symbol)}<br><span class="asset-name">${esc(x.name)}</span></th><th>${esc(y.symbol)}<br><span class="asset-name">${esc(y.name)}</span></th></tr>
          </thead>
          <tbody>
            ${rows.map(([label, get]) => `<tr><td>${esc(label)}</td><td>${cell(get(x))}</td><td>${cell(get(y))}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
      <p class="compare-note">Comparação educacional com dados públicos da fonte — não é recomendação de investimento.</p>
    </article>`;
  box.hidden = false;
}

/* -------------------------------- paywall -------------------------------- */

function openPaywall() { $('paywall').hidden = false; }
function closePaywall() { $('paywall').hidden = true; }
$('paywallClose').addEventListener('click', closePaywall);
$('paywall').addEventListener('click', (e) => { if (e.target === e.currentTarget) closePaywall(); });

$('subscribeBtn').addEventListener('click', async () => {
  /*
   * INTEGRAÇÃO GOOGLE PLAY BILLING (app Android/TWA):
   * 1. Usar a Digital Goods API: window.getDigitalGoodsService('https://play.google.com/billing')
   * 2. Listar o SKU da assinatura e iniciar a compra via PaymentRequest.
   * 3. Enviar o purchaseToken para POST /api/subscription/verify, que valida
   *    o recibo no servidor (ver lib/subscription.js).
   * Fora do app Android (navegador comum), a Digital Goods API não existe.
   */
  if ('getDigitalGoodsService' in window) {
    showStatus('info', 'Abrindo a assinatura da Play Store…');
    closePaywall();
    // TODO(Play Billing): implementar o fluxo de compra aqui (ver comentário acima).
  } else {
    showStatus('info', 'A assinatura fica disponível dentro do aplicativo Android do Bolsavê, pela Play Store. As análises gratuitas voltam amanhã. 🙂');
    closePaywall();
  }
});

/* ------------------------- acesso do proprietário ------------------------ */
/*
 * Item discreto no rodapé. Estados: 'entry' (só o item "Acesso do
 * proprietário"), 'form' (pedindo o código) e 'active' ("Acesso do
 * proprietário ativo" + remover). A verdade de "ativo" é sempre o plano
 * que o SERVIDOR devolve em /api/usage — o front nunca decide sozinho.
 */
function setOwnerState(state) {
  const btn = $('ownerBtn');
  if (!btn) return; // HTML antigo em cache: sem o bloco, sem erro.
  btn.hidden = state !== 'entry';
  $('ownerForm').hidden = state !== 'form';
  $('ownerActive').hidden = state !== 'active';
}

function syncOwnerUi(u) {
  if (!u) return;
  if (ownerCodeValue && u.plan === 'pro') { setOwnerState('active'); return; }
  if (ownerCodeValue) {
    // Há código guardado, mas o servidor respondeu plano gratuito: o
    // código não confere (errado ou recurso desligado). Removemos do
    // aparelho sem alarde e voltamos ao item de entrada.
    ownerCodeValue = '';
    try { localStorage.removeItem(OWNER_STORAGE_KEY); } catch { /* sem persistência */ }
  }
  setOwnerState('entry');
}

$('ownerBtn').addEventListener('click', () => {
  setOwnerState('form');
  $('ownerMsg').hidden = true;
  $('ownerCodeInput').focus();
});

$('ownerForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = $('ownerCodeInput').value.trim();
  const msg = $('ownerMsg');
  if (!code) { msg.textContent = 'Digite o código.'; msg.hidden = false; return; }
  // O código candidato passa a ir no cabeçalho e o servidor decide.
  ownerCodeValue = code;
  try {
    const res = await fetch('/api/usage', { headers: apiHeaders() });
    const u = res.ok ? await res.json() : null;
    if (u && u.plan === 'pro') {
      try { localStorage.setItem(OWNER_STORAGE_KEY, code); } catch { /* sem persistência */ }
      $('ownerCodeInput').value = '';
      msg.hidden = true;
      updateUsageChip(u);
      setOwnerState('active');
      showStatus('info', 'Acesso do proprietário ativo neste aparelho. Bom teste! 🙂');
      return;
    }
  } catch { /* cai para a mensagem genérica abaixo */ }
  // Não conferiu: não guardamos nada e não revelamos o motivo.
  ownerCodeValue = '';
  msg.textContent = 'Código não reconhecido.';
  msg.hidden = false;
});

$('ownerRemove').addEventListener('click', async () => {
  ownerCodeValue = '';
  try { localStorage.removeItem(OWNER_STORAGE_KEY); } catch { /* sem persistência */ }
  setOwnerState('entry');
  await loadUsage(); // o chip volta a mostrar o plano gratuito
});

/* --------------------------------- início -------------------------------- */

renderRecent();
loadUsage();
loadConfig();
