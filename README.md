# Bolsavê — pacote de deploy

**Bolsavê** — análise fundamentalista de ações e FIIs da B3.
*Antes de investir, veja além.*

Este pacote é a versão implantável (deploy) do Bolsavê para hospedagem
pública com servidor próprio. É a partir da URL pública deste app que se
gera a versão da Play Store (TWA/APK).

O usuário digita o código do ativo (ex.: `PETR4`, `HGLG11`) e vê: preço,
indicadores fundamentalistas, nota de 0 a 100 com justificativa curta logo
abaixo do valor, pontos a favor/contra/atenção, detalhes da nota atrás de
um botão, ajuda "?" em cada indicador (com exemplo em dinheiro real),
painel próprio de FIIs (tipo, vacância, inadimplência, ativos da carteira,
P/VP, DY, alavancagem e liquidez — só com dados reais da fonte) e o rodapé
educacional de que o conteúdo **não é recomendação de investimento** e a
decisão final é do usuário.

Melhorias de qualidade/informação já incluídas neste pacote:

- **Resumo em 30 segundos:** cartão no topo da análise com a nota, até 3
  pontos fortes e 1 ponto de atenção, antes da ficha completa.
- **"O que faria a nota mudar":** nos detalhes da nota, o que faria a nota
  tender a subir/cair (derivado dos próprios indicadores) e quais dados
  faltaram — explicação educacional da metodologia, não recomendação.
- **Cobertura visível:** "nota calculada com X de Y indicadores".
- **Fonte e data nos dados do FII:** cada dado próprio do fundo (vacância,
  inadimplência, alavancagem, ativos, tipo) mostra a fonte e, quando a
  fonte fornece, a data do relatório gerencial (ex.: "brapi.dev ·
  relatório gerencial de out/2026"). Dado não informado aparece como
  **"não informado pela fonte"** — ausência nunca vira zero.
- **Selo de frescor:** "dados atualizados em [data/hora]" na análise, com
  selo de cache quando a resposta vem do cache do servidor.
- **"Como a nota é calculada":** seção com a metodologia aberta (critérios
  e pesos de ações e FIIs, regras de cobertura/teto) e o aviso de índice
  educacional. Os pesos exibidos espelham `lib/score.js`.
- **Microlição educativa:** uma frase com o erro clássico ligado ao
  indicador que mais merece atenção naquela análise (ex.: escolher FII só
  pelo DY sem olhar vacância/inadimplência).
- **Comparador de 2 ativos (Premium):** `GET /api/compare?a=PETR4&b=VALE3`
  e a seção "Comparar dois ativos" no front — preço, nota, indicadores
  principais e (para FIIs) P/VP, DY, vacância e inadimplência lado a lado,
  usando a mesma análise (cache + trava anti-bug valem para os dois).
  É recurso só do plano pago: a rota recusa não-assinantes com `402`.
- **Plano gratuito híbrido:** quem não assina tem, todo dia, **1 análise
  completa grátis** — a primeira do dia (a "degustação") vem inteira,
  igual à do assinante. Da 2ª à 5ª análise do dia, o conteúdo é
  **parcial**: preço, nota com justificativa curta, resumo em 30
  segundos, indicadores principais e pontos resumidos — com **cadeados**
  em "o que faria a nota mudar", nos detalhes completos da nota e no
  painel completo de FIIs. O recorte é feito **no servidor**
  (`lib/gating.js` + registro da degustação em `lib/usage.js`): o
  conteúdo pago não é enviado ao cliente, não é só escondido na tela.
- **Carteira detalhada de FIIs:** no painel completo do fundo, o item
  "Ativos na carteira: N" abre a composição oficial do informe
  trimestral da CVM (via rotas v2 da brapi — ver a seção própria
  abaixo): alocação por classe de ativo com percentuais, imóveis com
  endereço/área/vacância/participação na receita (tijolo), CRIs com
  emissor e valor (papel) e fundos investidos (FoF), sempre com a data
  de referência do informe. Faz parte do painel completo: no gratuito
  parcial, o bloco nem é enviado.
- **Página institucional (vitrine):** a raiz `/` serve uma página
  estática leve com a logomarca v3, o slogan, o que o app faz, como
  funciona o plano gratuito, o **preço de fundador em destaque**
  (R$ 9,90/mês para os 500 primeiros, com a observação de que a
  contagem é por assinaturas iniciadas), o aviso educacional, o contato
  e o link da política de privacidade. O botão **"Abrir o app"** leva
  para **`/app`**, onde roda o aplicativo; o botão da Play Store fica
  em estado **"Em breve"** enquanto o app não é publicado (sem link).
  É a página para divulgar no Instagram/WhatsApp.

---

## Rotas públicas do site

| Rota | O que serve |
|---|---|
| `/` | Página institucional (vitrine) — `public/index.html` + `landing.css` |
| `/app` | O aplicativo — `public/app.html` + `app.js` + `style.css` |
| `/privacidade.html` | Política de privacidade (linkada do rodapé das duas páginas) |
| `/manifest.webmanifest` | Manifesto PWA com `start_url` e `scope` em `/app` |
| `/api/*` | API de análises, uso, config e assinatura (ver `server.js`) |

---

## Estrutura do pacote

```
bolsave-deploy/
├── server.js            # Servidor Node (node:http, sem dependências) + API
├── lib/
│   ├── score.js         # Motor da nota fundamentalista (ações e FIIs)
│   ├── fii-detail.js    # FIIs nas rotas v2 da brapi: indicadores, imóveis + composição CVM
│   ├── usage.js         # Contador freemium (5/dia por dispositivo) + registro da degustação diária
│   ├── gating.js        # Recorte free × Premium (e exceção da degustação) aplicado no servidor
│   └── subscription.js  # Assinaturas — integração Google Play Billing (stub marcado)
├── public/
│   ├── index.html       # Página INSTITUCIONAL (vitrine servida em /)
│   ├── landing.css      # Estilos da página institucional
│   ├── app.html         # O APLICATIVO (busca, resultado, ajuda, paywall) — servido em /app
│   ├── app.js
│   ├── style.css
│   ├── privacidade.html # Política de privacidade — servida em /privacidade.html
│   ├── manifest.webmanifest   # Manifesto PWA (start_url/scope em /app; necessário para o TWA)
│   └── icon-192.png / icon-512.png / icon-1024.png   # Logomarca v3 (olho com íris)
├── test/
│   └── run-tests.js     # Suíte automatizada (brapi simulada) — npm test
├── package.json
├── .env.example
└── README.md
```

Requisitos: **Node.js 18 ou superior** (usa `fetch` nativo). Não há
dependências npm — é só `node server.js`.

---

## Como o app funciona (regras importantes)

- **A chave da brapi fica só no servidor**, na variável de ambiente
  `BRAPI_TOKEN`, e viaja apenas no cabeçalho `Authorization: Bearer` das
  chamadas à API. Ela nunca vai para o cliente e nunca aparece em URL.
- **Cache no servidor** por ativo, com TTL de **20 minutos**: a segunda
  busca do mesmo ativo dentro da janela responde do cache (selo "cache do
  servidor"), economizando a cota da API.
- **TRAVA ANTI-BUG (essencial):** a análise só é exibida se o símbolo
  devolvido pela brapi for **exatamente** o pedido **e** houver preço
  válido. Se algo divergir, o servidor responde o erro tipado
  `symbol_mismatch` e nada é exibido. Sem chave configurada, responde
  `server_not_configured` com aviso claro. **Nunca** exibimos dados de
  outro ativo no lugar do pedido.
- **Classificação de FII em seis etapas (correções de 2026-12-21):**
  a
  cotação classifica na etapa 1 (algum campo próprio de fundo:
  tipo/vacância/inadimplência/nº de ativos). Há FIIs cuja cotação não
  traz NENHUM desses campos — caso real: **CPTS11** (fundo de fundos),
  que só se denuncia pelo setor "Fundos Imobiliários" e era tratado
  como ação (nota com critérios errados, suprimida por baixa
  cobertura, sem painel nem carteira). Na etapa 2, quando a etapa 1
  diz FII ou o setor é "Fundos Imobiliários", a rota
  `/v2/fii/indicators` confirma o fundo (com a mesma trava de símbolo
  exato) e preenche os indicadores que a cotação não trouxe: P/VP,
  DY de 12 meses, valor patrimonial por cota, patrimônio, cotistas,
  tipo e a alavancagem derivada de ativo total/patrimônio; o nº de
  ativos e a vacância consolidada vêm do informe da carteira. A
  cotação continua a fonte primária — a rota v2 só preenche lacunas
  (única exceção: o DY oficial de 12 meses vence o DY estimado a
  partir dos dividendos pagos). O que nem assim vier fica "não
  informado pela fonte" (ex.: vacância de fundo de fundos), e a
  cobertura/teto da nota tratam disso. Na **etapa 3** (varredura
  completa de 2026-12-21: 2.341 ativos testados em produção, 83
  fundos FII/FIAGRO escapando das etapas 1–2), a cotação de alguns
  fundos não traz **nem o setor** — casos reais: **BTCI11**, RURA11
  e boa parte dos FIAGROs. Para esses, o gatilho é o próprio ticker:
  se o ativo ainda não foi classificado e o ticker tem o perfil de
  fundo (sufixo **11**), a sonda à rota `/v2/fii/indicators` acontece
  do mesmo jeito; se ela devolver o fundo, ele é FII, com a mesclagem
  idêntica à da etapa 2. Ações comuns (sem sufixo 11) nunca pagam
  essa consulta extra; tickers 11 que não são FII (ETFs, units)
  pagam uma única consulta que volta vazia e seguem exatamente como
  antes, sem erro. Na **etapa 4** (reteste em produção após a etapa
  3: dos 139 fundos não reconhecidos, 59 foram corrigidos e 80
  restaram — 34 FIAGROs, 19 FI-Infra, 13 FIP e até FIIs comuns), a
  rota de indicadores se mostrou insuficiente: ela **não cobre** a
  maioria desses fundos, mas a rota da **carteira** cobre — o
  informe trimestral da CVM existe para o **BTCI11** (59 itens, 82%
  em CRIs) mesmo sem ele constar dos indicadores. Para o ticker com
  perfil de fundo que nenhuma etapa anterior classificou, a sonda
  passa a ser a carteira (`/v2/fii/portfolio`): se o informe existir
  e tiver itens (`totalItems > 0`), o ativo **é** um fundo — ação e
  ETF não têm informe de FII na CVM, então a sonda deles volta vazia
  e eles seguem como antes. A carteira obtida na sonda é
  **reaproveitada** no payload (não há segunda busca), e os
  indicadores desses fundos são os da cotação mais o que a carteira
  preenche (nº de ativos, vacância consolidada) — sem inventar nada:
  a cobertura da nota decide honestamente se ela aparece (o BTCI11,
  com P/VP, DY e liquidez, exibe nota; um fundo sem dado suficiente
  segue com "dados insuficientes", mas agora classificado como
  fundo, com painel e carteira). Na **etapa 5** (fallback de
  liquidez, medido nos payloads reais de produção), os 53 fundos
  classificados pelas etapas 3–4 exibiam P/VP, DY, consistência e
  nº de ativos, mas a nota seguia suprimida com cobertura 2/5: a
  cotação real deles **não traz nenhum** dos campos do caminho
  primário de liquidez (`averageDailyVolume10Day/3Month` ou campo
  de liquidez em reais), embora negocie todo dia. A cotação da
  brapi não traz campo de volume financeiro em reais — o único
  volume é `regularMarketVolume`, em **cotas negociadas no dia**.
  O `normalize()` agora deriva a liquidez **só como último
  recurso** (quando o caminho primário resulta null): um campo de
  volume financeiro em reais (`financialVolume`,
  `regularMarketFinancialVolume`, `volumeFinanceiro`), se a fonte
  um dia o entregar, tem prioridade; sem ele, vale o volume
  financeiro do dia = cotas negociadas × preço atual. Com isso,
  BTCI11, VGIA11, RURA11 e os demais fundos do grupo passam a 3/5
  de cobertura (P/VP, DY e liquidez) e a nota é exibida, com o
  teto proporcional à cobertura. Volume **ausente ou zero não vira
  liquidez** (ausência nunca vira número): o indicador segue null
  e a nota continua suprimida nesses casos. E o caminho primário
  não muda: quem já tinha liquidez por ele (ações e FIIs das
  etapas 1–2) produz exatamente os mesmos valores e notas de
  antes. Na **etapa 6** (reconhecimento pelo nome oficial; medição
  de 2026-12-21 sobre os 40 fundos fora da cobertura: 32 são
  FI-Infra/FIP que nem o Status Invest cobre — limite da fonte),
  restaram FIIs de verdade — **STAY11**, **MAGM11** e **RJDA11** —
  que o Status Invest exibe completos (DY, P/VP, valor
  patrimonial, liquidez) a partir dos dados de **mercado**, e cuja
  cotação da brapi traz esses mesmos dados. Nenhuma sonda os
  reconhecia: sem setor, sem campo de fundo, fora do
  `/v2/fii/indicators` e sem carteira no `/v2/fii/portfolio`. O
  sinal que resta está na própria cotação e é regulado pela CVM:
  o **nome oficial** do fundo (`longName`/`shortName`) — as
  expressões registrais "Fundo de Investimento Imobiliário",
  "Fiagro" (ou a forma completa, "Fundo de Investimento nas
  Cadeias Produtivas Agroindustriais") ou o token delimitado
  "FII", casados sem acento/caixa e **nunca por substring solta**.
  Por isso "Fundo de Índice" (ETFs como o BOVA11) não classifica,
  e uma incorporadora com "Imobiliária" no nome social também não
  (falta a expressão completa e falta o token). Na **etapa 6.1**
  (ajuste de 2026-12-21, medido em produção), o reconhecimento
  passou a cobrir também as formas de **"Classe" da Resolução
  CVM 175**, que os fundos novos usam no lugar do "Fundo":
  "Classe de Investimento Imobiliário" e, para o FIAGRO, "Classe
  de Investimento nas/em Cadeias Produtivas Agroindustriais",
  "Classe Fiagro" e "Classe de Investimento Fiagro" (tipo Fiagro)
  — com o mesmo rigor de expressões completas. Foi o caso real do
  **MAGM11**, cujo nome oficial é "MAG Multiestrategia CLASSE De
  Investimento Imobiliario Responsabilidade Limitada": sem
  "Fundo" e sem o token "FII", ele escapava da etapa 6 original.
  E o que não é FII/FIAGRO segue fora: "Classe de Investimento em
  Direitos Creditórios" é **FIDC** (outro regime, fora de escopo)
  e "Classe de Índice" é ETF — nenhuma das duas formas classifica.
  Classificados, os
  indicadores são os da cotação (com o fallback de liquidez da
  etapa 5) e a nota sai pela cobertura (P/VP + DY + liquidez =
  3/5, com teto); o valor patrimonial por cota vem do `bookValue`
  das estatísticas da cotação quando nenhuma etapa anterior o
  trouxe (é o "VP" exibido pela fonte — o do BTCI11, inclusive,
  para os fundos das etapas anteriores); o tipo só sai do nome
  quando inequívoco (**Fiagro**) e, nos demais casos, segue não
  informado. Vacância, inadimplência e carteira seguem
  honestamente ausentes (`fiiPortfolio` null, painel com "não
  informado"), porque as rotas da CVM da brapi não cobrem esses
  fundos. Junto, o cache tem namespace
  versionado (`bolsave-analysis:v7`): ao subir uma correção de
  formato/classificação, incremente a versão para os payloads
  antigos serem abandonados na hora, sem esperar o TTL.
- **Preço sempre com centavos:** o `priceDisplay` usa formato de
  preço próprio (`fmtPrice`, 2 casas decimais — R$ 6,54, R$ 41,21).
  O `fmtMoney` arredondado para reais inteiros continua apenas nos
  valores grandes (patrimônio, liquidez, valores da carteira).
- **Nota fundamentalista com teto por cobertura:** se a fonte entregar
  menos da metade dos indicadores, a nota **não é exibida** ("dados
  insuficientes"); com cobertura parcial, a nota máxima possível cai na
  proporção da cobertura. Dividend Yield extremo e P/VP muito baixo
  (desconto profundo) são tratados como **risco/atenção**, nunca como
  ponto positivo automático.

---

## Carteira detalhada de FIIs (informe trimestral da CVM)

Ao analisar um FII, o servidor busca também a **composição oficial da
carteira** que o fundo declara à CVM, em duas rotas da API v2 da brapi
(plano Pro já assinado — sem custo novo), implementadas em
`lib/fii-detail.js`. Uma terceira rota do mesmo módulo,
`GET {BRAPI_BASE_URL}/v2/fii/indicators?symbols=TICKER`, entrega os
indicadores atuais do fundo (`priceToNav`, `dividendYield12m`,
`navPerShare`, `equity`, `totalAssets`, `totalInvestors`,
`segmentType`...) e é a base das **etapas 2 e 3 da classificação de
FII** descrita em "Como o app funciona". A rota `/v2/fii/portfolio`,
por sua vez, é a base da **etapa 4**: a cobertura dela é maior que a
do indicators, então a existência de um informe com itens confirma
o fundo que nenhuma etapa anterior reconheceu (e o resultado da
sonda é o próprio `fiiPortfolio` do payload, sem busca duplicada):

- `GET {BRAPI_BASE_URL}/v2/fii/properties?symbols=TICKER` — imóveis
  físicos do informe trimestral: `name`, `address` (endereço com
  cidade/UF no texto), `propertyClass`, `area` (m²), `unitCount`,
  `vacancyRate`, `delinquencyRate` e `revenueShare` (participação do
  imóvel na receita do fundo) por imóvel, mais o `summary` do fundo
  (quantidade, área total, vacância ponderada). As taxas são **frações
  decimais** na fonte (0,0543 = 5,43%).
- `GET {BRAPI_BASE_URL}/v2/fii/portfolio?symbols=TICKER` — composição
  da carteira do informe trimestral: `allocations` por classe de ativo
  (`assetClass`, `count`, `value`), `financialAssets` (nos fundos de
  papel, os CRIs com `issuer`, `value` e `maturityDate`),
  `fundHoldings` (nos fundos de fundos, as cotas de outros FIIs),
  `properties` (a mesma lista de imóveis), `lands`, `rights` e o
  `summary` (`totalItems`, `declaredValue` e totais por grupo).

O resultado normalizado vai no payload como **`fiiPortfolio`**:
`{ referenceDate, referenceDisplay, source, totalItems,
declaredValue, summaryVacancy, propertiesCount, totalArea,
allocations[], properties[], financialAssets[], fundHoldings[],
lands[], rights[] }`,
com valores crus e versões formatadas (`valueDisplay`, `pctDisplay`,
`areaDisplay`...) lado a lado. Os percentuais das alocações usam como
base a soma dos valores declarados das classes (confere com o
`declaredValue` da fonte); os dos itens, o `declaredValue`.

Regras de confiança do detalhe:

- **Trava anti-bug também aqui:** só aproveitamos o item cujo `symbol`
  é exatamente o pedido. Símbolo divergente, lista vazia ou falha de
  rede/HTTP em uma rota significam apenas "sem detalhe daquela rota" —
  a análise principal **nunca** quebra por causa do detalhe
  (`fiiPortfolio: null` e o painel segue com o número de ativos da
  cotação). Falha de transporte ganha uma nova tentativa automática.
- Se a rota de imóveis falhar/divergir, a lista de imóveis cai para a
  que vem dentro da carteira (`/portfolio`).
- **Ausência nunca vira zero:** a própria fonte entrega `value: null`
  para a classe "imóveis" em `allocations` (imóvel não tem valor
  declarado no informe) — o percentual dessa classe é `null` e o front
  mostra "não informado pela fonte", nunca 0%. O mesmo vale para
  vacância/inadimplência/participação de cada imóvel.
- O dado é **trimestral** (é o informe mais recente de cada fundo): o
  front exibe a referência ("informe trimestral da CVM de set/2026")
  junto do bloco.
- O bloco fica **no cache junto da análise integral** (TTL de 20 min)
  e faz parte do **painel completo de FIIs**: `lib/gating.js` o remove
  (`fiiPortfolio = null`, `locked.fiiPortfolio = true`) nas respostas
  parciais do plano gratuito; na degustação do dia e no Premium, vai
  integral. No front, o item "Ativos na carteira" do painel ganha o
  botão **"Ver a carteira detalhada"**, que abre/fecha o bloco; quando
  a fonte não entrega o detalhe, a célula mostra "Detalhe da carteira
  não informado pela fonte" e o número de ativos continua visível.

---

## Modelo freemium (desenho de 2026-12-19; modelo HÍBRIDO aprovado em 2026-12-21)

### Plano gratuito

- **5 análises por dia**, por usuário/dispositivo (identidade via
  cabeçalho `X-Device-Id`, gerado no aparelho; sem ele, usa-se o IP).
  O dia vira à meia-noite no fuso **America/Sao_Paulo**. A contagem é
  **por ativo distinto**: analisar o mesmo ativo várias vezes no mesmo
  dia conta uma única vez. Só contam análises concluídas com sucesso
  (uma análise que falha — ex.: trava anti-bug — não consome vaga nem a
  degustação). O limite é configurável por `FREE_DAILY_LIMIT`.
- **DEGUSTAÇÃO DIÁRIA (a parte "isca" do híbrido):** a **primeira**
  análise de ativo distinto do dia vem **COMPLETA** — payload integral,
  sem nenhum recorte, igual à do assinante — com o selo **"Degustação
  completa de hoje"** no front. `lib/usage.js` registra qual foi esse
  ativo (`tastingSymbol`); se o visitante voltar a ele no mesmo dia,
  continua recebendo a análise completa, mesmo vindo do cache. A
  resposta traz `tasting: true` e o objeto `usage` informa
  `tastingUsed`/`tastingSymbol` para o front exibir o estado ("Você
  ainda tem a degustação completa de hoje" / "Degustação de hoje usada
  em PETR4").
- **Conteúdo PARCIAL da 2ª à 5ª análise do dia:** preço, nota com
  justificativa curta, "Resumo em 30 segundos", indicadores principais
  e pontos a favor/contra/atenção **resumidos** (no máximo 2/2/1 itens).
- **Blocos bloqueados nas análises parciais (com cadeado e convite à
  assinatura):**
  - a seção **"O que faria a nota mudar"**;
  - os **detalhes completos da nota** (tabela de critérios com pontos);
  - o **painel completo de FIIs** (carteira detalhada, tipo do fundo,
    fonte/data de cada dado e campos avançados);
  - o **comparador de 2 ativos** (inteiro — a rota `/api/compare`
    responde `402 paywall` com `feature: "compare"` para não-assinantes,
    antes de buscar qualquer dado e sem consumir análises gratuitas).
- **Anúncios leves:** banner no rodapé da tela de busca e banner ao
  final da análise (ver a seção "Anúncios (AdMob)" abaixo).
- Ao atingir o limite diário, a API responde `402 { type: "paywall" }`
  e o app exibe a **tela de assinatura**.

### Plano Premium (Bolsavê Pro)

- Análises **ilimitadas** e **conteúdo completo** (todos os blocos
  acima), comparador liberado e **sem anúncios**.
- **Preços:** **R$ 9,90/mês** para os **500 primeiros** assinantes
  (preço de fundador, travado enquanto a assinatura estiver ativa) e
  **R$ 19,90/mês** (preço cheio) depois disso. **7 dias grátis** de
  teste na oferta da Play Store.
- **Quem decide o plano é o servidor:** a análise completa fica no
  cache do servidor e `lib/gating.js` gera a cópia de cada plano por
  requisição — no gratuito parcial, os blocos pagos chegam como
  `null`/vazios com o marcador `locked` no payload
  (`score.whatMoves = null`, `score.criteria = []`,
  `score.detailsLocked = true`, `fiiPanel = { locked: true }`,
  `fiiPortfolio = null`).
  A única exceção é a degustação do dia: quando o ativo pedido é o
  registrado em `lib/usage.js` como degustação daquele visitante,
  `lib/gating.js` devolve o payload integral com `tasting: true` e
  `locked: null`. Esconder só no cliente NÃO é considerado proteção.
- **Como o Premium será reconhecido:** por
  `subscription.isSubscriber(identity)` no servidor (hoje, stub que
  retorna `false` — ver a próxima seção) ou pelo **acesso do
  proprietário** (abaixo), que usa o mesmo caminho de gating. Quando o
  Play Billing for integrado, a assinatura validada libera o plano sem
  nenhuma mudança no gating. A identidade é o `X-Device-Id` (e, no
  futuro, a conta do usuário).

### Acesso do proprietário (dono)

Para o dono do Bolsavê testar o app publicado **sem pagar a própria
assinatura** (e sem depender do Play Billing), o servidor reconhece o
aparelho dele como Premium por um código secreto:

- **Ligar/desligar:** defina a variável de ambiente
  **`OWNER_UNLOCK_CODE`** no painel da hospedagem com um código forte.
  O código vive **só** nessa variável — nunca no código-fonte, nunca
  em log, nunca em resposta da API. **Sem a variável (ou vazia), o
  recurso fica desligado** e qualquer cabeçalho é ignorado.
- **Como funciona:** o aparelho envia o código no cabeçalho
  `X-Owner-Code` das chamadas à API. O servidor confere em tempo
  constante (`lib/subscription.js`, `isOwnerCode`) e, se conferir,
  trata aquele visitante **como assinante** pelo mesmo `isPremium` das
  rotas: análises ilimitadas e sempre completas, comparador liberado,
  sem anúncios e **sem consumir a cota gratuita** (nem a degustação).
  Código errado = plano gratuito normal, sem nenhuma mensagem que
  revele a existência do recurso (a tela mostra só "código não
  reconhecido" ao tentar ativar).
- **Como o dono ativa no aparelho:** no rodapé do app há um item
  discreto **"Acesso do proprietário"**. Ele toca, digita o código uma
  única vez e o app guarda o código **só naquele aparelho**
  (localStorage, chave `bolsave.ownerCode`) e passa a enviá-lo. Com o
  código aceito, o item vira **"Acesso do proprietário ativo"**, com a
  opção **"remover deste aparelho"** (apaga o código do aparelho e o
  app volta ao plano gratuito). Se um dia o código for trocado no
  servidor, o código antigo guardado deixa de conferir e o app o
  remove do aparelho sozinho na abertura.
- **Trocar o código:** basta mudar `OWNER_UNLOCK_CODE` na hospedagem e
  reiniciar o serviço; o dono digita o código novo no aparelho.

### Contador

- O contador atual é **em memória** (ver `lib/usage.js`): reiniciar o
  servidor zera os contadores do dia **e o registro da degustação**, e
  várias instâncias contam separado. Para produção em escala, troque os
  `Map` por Redis/banco mantendo a mesma interface (`getUsage` /
  `hasAnalyzed` / `registerAnalysis` / `getTasting`).

### Assinatura paga — Google Play Billing (integração marcada)

O plano pago será vendido **dentro do app Android** como assinatura da
Play Store (**Google Play Billing**), com **7 dias de teste grátis**
configurados na oferta da assinatura no Google Play Console.

> **Rota A aplicada (21/12/2026):** enquanto a cobrança não está ligada,
> os textos do front dizem a verdade desta versão — o paywall abre com
> "O Bolsavê Premium está chegando" / "Assinatura em breve, pela Play
> Store", o botão de assinatura é um botão **desativado** "Premium em
> breve" (sem ação de compra) e os preços aparecem apenas como **anúncio
> do lançamento**; a vitrine (`public/index.html`) marca a seção do Pro
> como "em breve" e enquadra os 7 dias grátis como oferta do lançamento;
> a política de privacidade descreve assinatura e anúncios como futuros.
> **Na versão em que o Play Billing for ligado, restaurar os textos
> completos** (botão de assinar ativo com os 7 dias grátis, subtítulo de
> venda, nota de cancelamento) no paywall, na vitrine e na privacidade —
> e virar a declaração de anúncios no Console no mesmo dia em que o
> AdMob for ativado.

No pacote, a verificação de assinatura está isolada em
**`lib/subscription.js`**, claramente marcada com `TODO(Play Billing)`:

- `isSubscriber(identity)` retorna `false` enquanto a integração não
  existe — ninguém vira "Pro" por atalho no cliente.
- `POST /api/subscription/verify` responde `501 play_billing_not_configured`.
- `GET /api/subscription/status` informa o plano atual e se o billing está
  configurado.

Para integrar de verdade (quando o app Android for publicado):

1. No Play Console, crie a assinatura e a oferta com **trial de 7 dias**.
2. No app (TWA), compre com a **Digital Goods API**
   (`window.getDigitalGoodsService('https://play.google.com/billing')`) e
   envie o `purchaseToken` ao servidor — o ponto de entrada já está
   desenhado em `public/app.js`, no botão de assinatura do paywall
   (hoje desativado com "Premium em breve", pela Rota A).
3. No servidor, valide o token na **Google Play Developer API**
   (`purchases.subscriptionsv2.get`), usando as variáveis
   `GOOGLE_PLAY_PACKAGE_NAME` e `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`,
   vincule a assinatura ao usuário/dispositivo num banco de dados e
   acompanhe cancelamentos via RTDN (Pub/Sub). O passo a passo completo
   está no cabeçalho de `lib/subscription.js`.

---

## Anúncios (AdMob) — slots reservados, desligados por padrão

O plano gratuito exibe **anúncios leves**: um banner discreto **fixo no
rodapé da tela de busca** e um banner **ao final da análise**. Nada de
intersticial (anúncio de tela cheia), em nenhuma hipótese. O plano
Premium é **sem anúncios**.

Como está implementado neste pacote:

- Os slots são **configuráveis por ambiente**: `ADMOB_ENABLED`
  (padrão `false`), `ADMOB_SLOT_SEARCH` e `ADMOB_SLOT_RESULT` (IDs dos
  blocos de anúncio do AdMob). O servidor expõe a configuração pública
  em `GET /api/config` — os IDs só são expostos quando os anúncios
  estão ligados.
- **Desligados (padrão): o front não renderiza nada** — nenhum banner,
  nenhum placeholder visível, nenhum espaço vazio.
- **Ligados:** o front cria os contêineres marcados
  (`#adSlotSearch` no rodapé e `.ad-slot-result` ao fim da análise, com
  `data-ad-unit` = ID do bloco), **apenas para quem está no plano
  gratuito** (o front confere o plano devolvido pela API; a fonte da
  verdade do plano continua sendo o servidor).

**Decisão para a versão Android/TWA:** na TWA, o caminho recomendado é
o **AdMob nativo no wrapper Android** (o contêiner nativo do banner é
posicionado sobre a área do slot da página), porque o AdMob foi feito
para apps nativos e a TWA roda o site dentro do app. A alternativa
"web" (AdSense dentro da página) fica reservada para uma eventual
versão web aberta fora da loja. Os slots deste pacote já deixam os dois
pontos de integração marcados no HTML/JS.

**O que falta para ligar de verdade:**

1. Criar a conta no **Google AdMob** e o app Bolsavê nela.
2. Criar os dois blocos de anúncio (banner) e obter os IDs.
3. Configurar `ADMOB_ENABLED=true` e os dois `ADMOB_SLOT_*` na
   hospedagem.
4. No wrapper Android (Bubblewrap/app nativo), implementar o banner
   nativo do AdMob posicionado nos slots e a regra "não exibir para
   assinantes" (o app consulta `/api/subscription/status`).
5. Declarar "contém anúncios" na ficha da Play Store e incluir o AdMob
   na política de privacidade e na seção "Segurança dos dados".

---

## Variáveis de ambiente

| Variável | Obrigatória | Descrição |
|---|---|---|
| `BRAPI_TOKEN` | Sim (para analisar) | Chave mestra da brapi.dev (plano Pro). Só no servidor. |
| `OWNER_UNLOCK_CODE` | Não | Código secreto do acesso do proprietário (ver "Acesso do proprietário" abaixo). Só no servidor; vazio/ausente = recurso desligado. |
| `PORT` | Não | Porta do servidor (padrão `3000`; a hospedagem costuma injetar). |
| `FREE_DAILY_LIMIT` | Não | Análises gratuitas por dia/dispositivo (padrão `5`). |
| `BRAPI_BASE_URL` | Não | Base da API brapi (padrão `https://brapi.dev/api`). |
| `GOOGLE_PLAY_PACKAGE_NAME` | Futuro | Pacote Android do app, para verificar assinaturas. |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Futuro | Credencial da conta de serviço do Play Developer API. |
| `ADMOB_ENABLED` | Não | Liga os slots de anúncio do plano gratuito (`true`). Padrão: desligado. |
| `ADMOB_SLOT_SEARCH` | Se ligar anúncios | ID do bloco AdMob do banner do rodapé da tela de busca. |
| `ADMOB_SLOT_RESULT` | Se ligar anúncios | ID do bloco AdMob do banner ao final da análise. |

Copie `.env.example` para `.env` ao rodar localmente (o Node 20+ lê com
`node --env-file=.env server.js`; em produção, configure as variáveis no
painel da hospedagem, sem arquivo `.env`).

---

## Rodar localmente

```bash
cd bolsave-deploy
cp .env.example .env   # preencha BRAPI_TOKEN
node --env-file=.env server.js
# abra http://localhost:3000 (página institucional) — o app fica em http://localhost:3000/app
```

---

## Teste rápido da trava anti-bug (e do freemium)

Com o servidor rodando localmente:

1. **Sem chave configurada** — suba o servidor sem `BRAPI_TOKEN`:
   ```bash
   PORT=3000 node server.js
   curl http://localhost:3000/api/analyze?ticker=PETR4
   ```
   Esperado: HTTP `503` com
   `{"error":{"type":"server_not_configured", ...}}` — e no app, o aviso
   claro "Servidor de dados não configurado". Nenhum dado é exibido.

2. **Ativo válido com chave** — configure `BRAPI_TOKEN` com a chave Pro e
   repita a busca de `PETR4` (e de um ativo fora da lista gratuita, como
   `BBAS3`):
   ```bash
   curl http://localhost:3000/api/analyze?ticker=BBAS3
   ```
   Esperado: HTTP `200` com preço, indicadores e nota do **próprio**
   BBAS3 (símbolo retornado idêntico ao pedido).

3. **Símbolo divergente (a trava em ação)** — a trava compara o símbolo
   retornado com o pedido antes de montar qualquer tela. Se a fonte
   devolver outro símbolo (ou preço inválido), a resposta é HTTP `502`
   com `{"error":{"type":"symbol_mismatch", ...}}` e **nenhum dado de
   outro ativo é exibido**. (Este comportamento foi validado no pacote
   com uma brapi simulada que devolvia símbolo trocado de propósito.)

4. **Limite freemium (por ativo distinto)** — suba com
   `FREE_DAILY_LIMIT=2` e analise 3 ativos **diferentes** do mesmo
   dispositivo: os 2 primeiros respondem `200` (o campo `usage` mostra
   `used` subindo) e o 3º responde HTTP `402` com
   `{"error":{"type":"paywall", ...}}` — no app, abre a tela de
   assinatura. Repetir um ativo já analisado no dia continua respondendo
   `200` sem consumir vaga.

5. **Degustação e recorte do plano gratuito (híbrido)** — na PRIMEIRA
   análise do dia de um usuário gratuito, a resposta de `/api/analyze`
   vem COMPLETA: `plan: "free"`, `tasting: true`, `locked: null`,
   `score.whatMoves` presente e `usage.tastingSymbol` igual ao código
   pedido. Da 2ª análise em diante, confira o recorte parcial:
   `tasting: false`, `score.whatMoves: null`, `score.criteria: []`,
   `score.detailsLocked: true`, listas de pontos cortadas (≤ 2/2/1) e,
   para um FII, `fiiPanel: { "locked": true }`. Revisitar o ativo da
   degustação no mesmo dia continua retornando a análise completa.
   O conteúdo completo irrestrito (com `score.whatMoves` — `up`,
   `down`, `missing` — e a cobertura
   `score.criteriaCount`/`score.criteriaTotal`) fora da degustação só
   vai para assinantes; nesta fase ele pode ser conferido pela unidade
   de `lib/gating.js` (ver a suíte automatizada).

6. **Comparador (Premium)** — sem assinatura, qualquer comparação é
   recusada:
   ```bash
   curl "http://localhost:3000/api/compare?a=PETR4&b=HGLG11" -H "X-Device-Id: teste1"
   ```
   Esperado: HTTP `402` com
   `{"error":{"type":"paywall","feature":"compare", ...}}` — e o
   contador de análises gratuitas **não** se move. (Para assinantes, o
   compare devolve as duas análises completas; a trava anti-bug vale
   para os dois lados, igual à análise individual.)

7. **Acesso do proprietário** — suba o servidor com
   `OWNER_UNLOCK_CODE=um-codigo-forte` e repita análises com o
   cabeçalho do dono:
   ```bash
   curl "http://localhost:3000/api/analyze?ticker=VALE3" -H "X-Device-Id: dono" -H "X-Owner-Code: um-codigo-forte"
   curl "http://localhost:3000/api/usage" -H "X-Device-Id: dono"
   ```
   Esperado: a análise vem com `plan: "pro"` e conteúdo completo mesmo
   sendo a 2ª ou a 6ª do dia, e o `/api/usage` **sem** o cabeçalho
   mostra `used: 0` — a cota gratuita do aparelho não foi consumida.
   Com o código errado (ou sem a variável no servidor), tudo se
   comporta como o plano gratuito normal. No app, o dono ativa pelo
   item "Acesso do proprietário" no rodapé.

> **Suíte automatizada:** `npm test` (ou `node test/run-tests.js`)
> sobe uma brapi simulada e o servidor de verdade e verifica 354 itens:
> trava anti-bug, limite por ativo distinto, cache, o modelo híbrido
> (1ª análise do dia completa como degustação, 2ª em diante parcial,
> revisita à degustação sempre completa, 6º ativo distinto em paywall),
> o recorte do plano gratuito parcial (blocos pagos ausentes/marcados),
> o comparador recusado sem consumir vagas, o **acesso do
> proprietário** (código certo = Premium completo sem consumir a cota
> e com o comparador liberado; código errado = gratuito normal; sem a
> variável `OWNER_UNLOCK_CODE`, o cabeçalho é ignorado; o código nunca
> aparece nas respostas; item discreto presente no front), a unidade de
> `lib/gating.js` (assinante vê tudo, degustação integral, parcial
> recortado e o payload do cache nunca é mutado), `/api/config` dos
> anúncios (desligado por padrão; slots expostos quando ligado), o
> paywall do front com os benefícios e preços atuais e a **carteira
> detalhada de FIIs** (a brapi simulada serve também as rotas
> `/v2/fii/properties` e `/v2/fii/portfolio`: detalhe integral na
> degustação para tijolo e papel, referência do informe, percentual
> null em classe sem valor, `fiiPortfolio = null` no parcial, fundo
> sem detalhe sem quebrar a análise, símbolo divergente ignorado e
> fallback da lista de imóveis para a carteira) e as **rotas públicas**
> (`/` serve a página institucional — slogan, preço de fundador com a
> contagem por assinaturas iniciadas, botão para `/app`, Play Store em
> "Em breve", aviso educacional, contato e link da privacidade —,
> `/app` serve o aplicativo e o manifest aponta `start_url`/`scope`
> para `/app`), a **classificação de FII em seis etapas** (a brapi
> simulada serve também as rotas `/v2/fii/indicators` e
> `/v2/fii/portfolio`: o CPTS11, cuja cotação não traz nenhum campo
> de fundo, sai classificado como FII com nota pelos critérios de
> FII, painel e carteira; o HGLG11 prova que a cotação continua a
> fonte primária, com a rota v2 só preenchendo lacunas; o BTCI11,
> cuja cotação não traz nem o setor e que a rota de indicators NÃO
> devolve, é classificado pela etapa 4 — sonda pela carteira do
> informe da CVM — com nota pelos critérios presentes (P/VP, DY e
> liquidez), a carteira da sonda reaproveitada no payload e o valor
> patrimonial por cota vindo do `bookValue` da cotação; o
> VGIA11 cobre o mesmo caminho para os FIAGROs; os contadores de
> chamadas às rotas no mock provam que o ETF BOVA11 é sondado nas
> duas rotas e segue inalterado, enquanto PETR4 e VALE3 nunca são
> sondados em rota nenhuma; e o STAY11, o MAGM11 e o RJDA11 —
> fora do indicators e sem carteira — são classificados pela
> etapa 6, pelo nome oficial na cotação, com nota 3/5 e
> `fiiPortfolio` null, enquanto a incorporadora IMOB11, com
> "Imobiliária" no nome social, segue ação; e a **etapa 6.1**
> reconhece as formas "Classe" da CVM 175 — a fixture do MAGM11
> traz o nome oficial real medido em produção, "MAG
> Multiestrategia CLASSE De Investimento Imobiliario
> Responsabilidade Limitada", e os FIAGROs fictícios CAGRO11,
> NAGRO11 e SAGRO11 cobrem "Classe Fiagro" e as formas longas
> "nas/em Cadeias Produtivas Agroindustriais", com tipo Fiagro,
> enquanto o FIDC11 ("Classe de Investimento em Direitos
> Creditórios") e o CIDX11 ("Classe de Índice") seguem não-FII),
> o **fallback de liquidez da etapa 5**
> (o KNCA11, cuja cotação não traz nenhum campo de liquidez mas
> traz o volume do dia em cotas, sai com a liquidez derivada —
> cotas × preço —, o critério pontuado e a nota exibida com
> cobertura 3/5; o SNAG11, sem volume nenhum, e o RZAG11, com
> volume zero, seguem sem liquidez e com a nota suprimida em 2/5 —
> ausência nunca vira número) e o **preço com centavos**
> (`priceDisplay` com 2 casas decimais). Passou integralmente em
> 2026-12-21.

---

## Publicação em hospedagem pública

O app precisa de uma **URL pública HTTPS** (exigência também do TWA).
Opções:

### Render (mais simples)
1. Suba esta pasta para um repositório Git (GitHub).
2. No Render: **New → Web Service**, conecte o repositório.
3. Build Command: *(nenhum)* · Start Command: `node server.js`.
4. Em **Environment**, defina `BRAPI_TOKEN` (e ajuste `FREE_DAILY_LIMIT`
   se quiser).
5. Publique. A URL fica no formato `https://bolsave.onrender.com`.

### Railway
1. **New Project → Deploy from GitHub repo** (ou `railway up` pela CLI).
2. Start Command: `node server.js` (a Railway injeta `PORT`).
3. Em **Variables**, defina `BRAPI_TOKEN`.
4. Em **Settings → Networking**, gere o domínio público.
5. A política de privacidade já vai no pacote em `public/privacidade.html`:
   o link para o Play Console é `https://SEU-DOMINIO/privacidade.html`
   (contato bolsave.app@gmail.com, já com a cláusula dos anúncios leves
   do plano gratuito via AdMob).

### VPS (ex.: Ubuntu com Nginx + HTTPS)
1. Instale Node.js 20+ e copie a pasta para o servidor.
2. Rode com um gerenciador de processos, ex.:
   `BRAPI_TOKEN=... PORT=3000 pm2 start server.js --name bolsave`
   (ou um serviço `systemd` equivalente).
3. Configure o Nginx como proxy reverso para `127.0.0.1:3000` no seu
   domínio e emita o certificado HTTPS com **Let's Encrypt (certbot)**.

> Em qualquer opção: confira se `https://SEU-DOMINIO/api/usage` responde,
> se `https://SEU-DOMINIO/` mostra a página institucional e se a busca
> de um ativo funciona em `https://SEU-DOMINIO/app` antes de gerar o
> app Android.

---

## Gerar o app Android (TWA) com Bubblewrap

Com a URL pública HTTPS no ar:

```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest https://SEU-DOMINIO/manifest.webmanifest
# responda: nome Bolsavê, pacote app.bolsave (já criado no Play Console em 2026-12-21 — permanente, não trocar), cores #0B1220,
# ícone a partir de public/icon-512.png
bubblewrap build
```

> **ATENÇÃO — a URL do app agora é `/app`:** desde a página
> institucional, a raiz `/` é a vitrine e o APLICATIVO roda em
> **`https://SEU-DOMINIO/app`**. O `manifest.webmanifest` já declara
> `start_url: "/app"` e `scope: "/app"`, então o `bubblewrap init` com
> a URL do manifest acima continua correto — o TWA gerado abre direto
> no aplicativo, sem passar pela vitrine. Se a ferramenta pedir a URL
> do site/app em algum passo, informe **`https://SEU-DOMINIO/app`**,
> nunca a raiz. A página institucional continua acessível no navegador
> comum, fora do app instalado.

Isso gera o **APK/AAB** para enviar ao Google Play Console. Pontos de
atenção:

- Publique o arquivo de verificação em
  `https://SEU-DOMINIO/.well-known/assetlinks.json` (o Bubblewrap mostra a
  impressão digital SHA-256 da chave de assinatura) — sem isso, o app abre
  com a barra do navegador.
- A conta de desenvolvedor do Google Play custa US$ 25 (uma vez). Contas
  pessoais novas exigem **teste fechado com 12+ testadores por 14 dias**
  antes da produção.
- Crie no Play Console a **assinatura** do Bolsavê Pro com **oferta de 7
  dias grátis**; o SKU criado lá é o que a integração de billing de
  `lib/subscription.js` vai consumir.
- Mantenha o posicionamento **educacional** (sem recomendação de
  investimento) na ficha da loja e na política de privacidade (LGPD).

---

## Pendências conhecidas

- **Textos "em breve" da Rota A (21/12/2026):** paywall, vitrine e
  política de privacidade anunciam a assinatura como lançamento futuro
  porque a cobrança ainda não existe. Ao ligar o Play Billing, restaurar
  os textos completos de venda nesses três lugares (ver a nota na seção
  "Assinatura paga — Google Play Billing").
- Integração real do Google Play Billing (verificação de recibos no
  servidor) — módulo marcado em `lib/subscription.js`. Enquanto ela não
  existe, **nenhum cliente é Premium neste pacote** (`isSubscriber` =
  `false`) e todo mundo recebe o plano gratuito híbrido (degustação
  completa do dia + análises parciais) — comportamento esperado e
  testado. A única exceção é o **acesso do proprietário**
  (`OWNER_UNLOCK_CODE`), para o dono testar o app como assinante.
- Anúncios: slots reservados e configuráveis, **desligados por padrão**.
  Falta criar a conta/blocos no AdMob e implementar o banner nativo no
  wrapper Android (ver a seção "Anúncios (AdMob)").
- Configurar no Play Console a assinatura com os dois preços
  (fundador R$ 9,90/mês para os 500 primeiros e cheio R$ 19,90/mês) e a
  oferta de 7 dias grátis. **Correção importante:** o preço de fundador
  NÃO é uma oferta introdutória (preço introdutório dura no máximo 52
  cobranças e depois renova pelo preço do plano base — não trava).
  O desenho certo é um plano base mensal único nascendo a R$ 9,90/mês,
  com a oferta de 7 dias grátis para novos clientes; ao atingir os 500
  primeiros assinantes, muda-se o preço do plano base para R$ 19,90/mês
  (vale só para compras novas; os fundadores ficam na coorte legada a
  R$ 9,90 enquanto mantiverem a assinatura — nunca migrar essa coorte).
  Detalhe completo em
  `~/workspace/proactivity/bolsave-preco-fundador/configuracao-preco-fundador-play-store.md`.
- Persistência do contador freemium e das assinaturas em banco/Redis
  (hoje: memória do processo).
- Vacância/inadimplência de FIIs dependem de a brapi entregar esses campos
  no plano contratado; o painel mostra "não informado pela fonte" quando
  a fonte não entrega, e a cobertura da nota cai de acordo. A data do
  relatório gerencial ao lado dos dados do fundo só aparece quando a
  fonte entrega algum campo de data do relatório (ex.: `reportDate`);
  sem esse campo, exibimos apenas a fonte, sem inventar data.
- Histórico de análises do plano pago: a lista de recentes hoje é local
  (aparelho); a versão sincronizada entra junto com contas de usuário.
