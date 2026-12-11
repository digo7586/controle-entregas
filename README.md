# Controle de Entregas

Nova versão do app de controle de entregas do Diegoo (React + Vite + TypeScript).
Mobile-first, PWA instalável, tudo em pt-BR. **Fase nuvem pronta no código**
(servidor + login Google + MySQL), ainda **não publicada**.

## Como rodar

```bash
npm install
npm run dev      # desenvolvimento (modo local, sem login)
npm run build    # build de produção (tsc + vite) em dist/
npm start        # servidor Node: serve dist/ + API /api/* (porta $PORT ou 3000)
npm run test:server  # testes locais do servidor, sem banco real
```

Para testar com o histórico real: abra o app → aba **Estatísticas** →
**Importar backup** → selecione o JSON exportado do app atual
(formato antigo é aceito; importar de novo substitui por `id`, sem duplicar).
Logado na nuvem, é assim que o histórico entra no banco.

## Telas

- **Início** — Hoje / Semana / Quinzena atual / Total geral, iMile e J&T a
  receber **líquido** (bruto − combustível, com bruto e combustível em
  menor), gráfico dos últimos 7 dias (líquido se houver combustível
  lançado, senão bruto rotulado como bruto).
- **Registrar** — data, transportadora, saíram, entregues, km e combustível
  (opcionais), total ao vivo, bônus J&T opcional quando elegível.
  Validação: entregues ≤ saíram.
- **Histórico** — filtros por transportadora, totais, editar/excluir.
- **Receber** — pagamentos quinzenais agrupados por transportadora com
  vencimento pelo calendário abaixo e marcar como pago. O valor em
  destaque é o **líquido a receber** (bruto − combustível do período, o
  dinheiro que sobra na mão), no cartão principal e em cada
  quinzena/transportadora, com "Bruto" e "Combustível estimado −R$ X" em
  menor. Sem dados de combustível, líquido = bruto e a tela avisa
  "sem desconto de combustível (registre abastecimentos)".
- **Combustível** — registro de abastecimentos (data, valor, preço do litro
  pré-preenchido com o último usado/padrão R$ 3,97, litros automáticos e
  editáveis, odômetro do painel e/ou km desde o último), lista com
  editar/excluir, cartões de consumo médio (km/L), custo/km, custo médio por
  dia e por pacote, último abastecimento e previsão de quando acaba.
  Selo "estimativa" enquanto houver menos de 3 abastecimentos.
- **Estatísticas** — totais, média, por transportadora, exportar/importar
  JSON (registros + abastecimentos; backup antigo sem abastecimentos também
  importa) e CSV (só registros), e **Configurações** (tarifas e bônus
  editáveis; valem para registros novos, antigos mantêm o `pricePerPackage`).

## Regras implementadas

- Tarifas padrão: iMile R$ 2,20/pacote; J&T R$ 2,30/pacote.
- Bônus J&T: +R$ 10 (editável) se saíram 120+ (editável) e todos entregues —
  continua opcional (checkbox), como no app atual.
- Lucro líquido = bruto − combustível. Prioridade por dia: valor manual
  lançado no registro > km do dia × custo/km > custo médio diário dos
  abastecimentos. Quando estimado, a tela rotula "(estimativa)".
  Na tela **Receber** (e nos cartões "a receber" do Início) o destaque é
  esse líquido: o combustível de cada dia é atribuído à
  quinzena/transportadora dos registros daquele dia; com iMile e J&T no
  mesmo dia, o custo do dia é rateado proporcional ao bruto de cada uma
  no dia (sem bruto, proporcional aos pacotes), fechando nos centavos.
  Cálculo em `src/lib/payments.ts` (`groupPayments`/`totalsToReceive`),
  verificação em `node scripts/verify-fuel.mjs`.
- Consumo pelo método do tanque: km do intervalo ÷ litros do abastecimento
  que fecha o intervalo. Km do intervalo: diferença de odômetro >
  km manual > soma dos km dos registros de entrega no período. Médias
  ponderadas. **Como registrar:** a cada abastecimento, anotar valor, preço
  do litro e o km do painel (odômetro); no registro do dia, informar os km
  rodados quando souber. Cálculos em `src/lib/fuel.ts`, verificação em
  `node scripts/verify-fuel.mjs [backup.json]`.
- Calendário de pagamento:
  - iMile: dias 1–15 → dia 25 do mês seguinte; 16–fim → dia 10 do 2º mês seguinte.
  - J&T: dias 1–15 → dia 30 do mesmo mês (ou último dia); 16–fim → dia 15 do mês seguinte.

## Arquitetura / decisões

- Camada de dados isolada em `src/data/`: interface assíncrona
  `DeliveryRepository` (registros, configurações, marcas de pagamento,
  abastecimentos), com duas implementações — `ApiRepository` (nuvem) e
  localStorage (só no aparelho). Seleção por `VITE_DATA_MODE=api|local`
  (sem a variável: produção = api, dev = local) em `src/data/index.ts`.
  As telas só conhecem a interface.
- PWA: `public/manifest.webmanifest`, ícones 192/512 e service worker básico
  (`public/sw.js`, registrado só em produção).
- Estado vazio limpo, sem dados de exemplo. Nenhum dado real no código.

## Nuvem (servidor, login, banco)

- **Servidor** `server/` (Express + mysql2): serve o `dist/` com fallback
  SPA e expõe `/api/*` espelhando a `DeliveryRepository`, tudo escopado
  pelo usuário logado. `GET /api/health` sem auth (informa estado do banco).
  Pool com reconexão/retry — banco dormindo (Railway) acorda na 1ª chamada;
  o front mostra "acordando o servidor…" se demorar.
- **Login com Google** (sem senha própria): front usa Google Identity
  Services (`VITE_GOOGLE_CLIENT_ID`); `POST /api/auth/google` verifica o ID
  token (assinatura/audiência, `GOOGLE_CLIENT_ID`), cria/atualiza o usuário
  por e-mail e emite sessão própria em cookie httpOnly (JWT HS256,
  `JWT_SECRET`, 30 dias). `GET /api/auth/me`, `POST /api/auth/logout`.
  Sem Client ID configurado, a tela de login avisa em vez de quebrar.
  E-mail logado e botão Sair ficam em Estatísticas → Conta.
- **Banco** MySQL no Railway, banco separado: `server/schema.sql`
  idempotente (`usuarios`, `registros`, `abastecimentos`, `configuracoes`,
  `pagamentos_marcados`, tudo com `user_id` FK; ids UUID string, datas
  `DATE`, valores `DECIMAL`). O servidor roda o schema na inicialização
  (e de novo no 1º uso se o banco estava dormindo).
- **Variáveis de ambiente**: ver `.env.example`. Runtime: `PORT`,
  `NODE_ENV=production`, `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME`,
  `GOOGLE_CLIENT_ID`, `JWT_SECRET`. Build do front: `VITE_GOOGLE_CLIENT_ID`
  (mesmo Client ID), `VITE_DATA_MODE=api`.
- **Importar o histórico**: depois de logar, Estatísticas → Importar backup
  → JSON/CSV exportado do app atual. Importa para a nuvem, substituindo por
  `id` (pode repetir sem duplicar).

### Ordem de deploy (Render + Railway)

1. **Railway**: criar o banco `controle_entregas` no MySQL existente
   (`CREATE DATABASE controle_entregas;`) e anotar host/porta do proxy TCP
   público + usuário/senha. O schema é criado pelo servidor na 1ª subida
   (ou rodar `server/schema.sql` na aba Data, um comando por vez).
2. **Google Cloud**: criar OAuth Client ID (tipo Web) e cadastrar as
   **origens JavaScript autorizadas**: a URL final do Render
   (ex.: `https://controle-entregas.onrender.com`) e, para teste local,
   `http://localhost:5173`/`http://localhost:3000`.
3. **Render**: Web Service a partir do repo — Build: `npm install && npm run build`;
   Start: `npm start`. Definir as variáveis acima (incl. `VITE_*`, que
   entram no build). Health check: `/api/health`.
4. Abrir a URL, entrar com o Google e importar o backup em Estatísticas.

## TODOs

1. **Calendário antigo**: períodos anteriores a 21/09/2026 mantêm o calendário
   antigo no app atual, mas a regra exata não foi levantada. Hoje vale a regra
   nova para todos os períodos (`src/lib/payments.ts`, TODO no arquivo).
   Confirmar a regra antiga se os vencimentos antigos precisarem bater.
2. Publicar no Render, card no portfólio e empacotar como app
   (PWA instalável já cobre o uso no celular; Capacitor é opção depois).
