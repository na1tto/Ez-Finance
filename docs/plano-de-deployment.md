# Plano de deployment — Ez-Finance com custo-alvo zero

Proposta para beta em produção, sobre `6c76266` (`main`). Escopo: GitHub Actions → imagem → hospedagem HTTPS da web e API → Supabase Auth/PostgreSQL. Assume tráfego baixo, acesso por convite e projeto novo; não usa crédito promocional nem pressupõe contratação de plano pago.

## Decisão: um deploy, uma origem, um banco gerenciado

| Componente | Escolha inicial | Motivo |
| --- | --- | --- |
| API Go (decidido); web inicialmente na mesma origem (proposta) | **Cloud Run Free Tier**, um container Linux/amd64, HTTPS em `run.app` | Escala a zero e rollback por revisão. Exige faturamento habilitado e pode cobrar excedentes: **custo-alvo zero, não teto zero**.[14][18] |
| Auth + PostgreSQL | **Supabase Free** em produção e staging isolado | Até dois projetos ativos gratuitos, 500 MB de banco e 5 GB de egress. Pode pausar após uma semana de inatividade; backups automáticos de plano pago não fazem parte da proposta.[3] |

**Decisão:** API no Cloud Run para o beta de baixo tráfego. Servir a web no mesmo container é a proposta inicial, não uma exigência da escolha da API. Usar o endereço HTTPS incluso; não comprar domínio nem provisionar load balancer, CDN, NAT ou conector VPC. Render Free sem meio de pagamento e Koyeb Free ficam fora do roteiro; só reavaliar se a restrição de faturamento mudar.[17][19]

**Cloudflare Free:** Workers não hospeda o binário Go como está; Containers requer Workers Paid.[1] Pages Free pode servir `dist` em `pages.dev` e poupar tráfego estático do backend; manter a mesma origem exigiria uma Function para `/v1` com quota própria, ou separar as origens e somar CORS e dois rollbacks.[15][20] Começar com um container, medir e só então separar se houver benefício.

**Região (decidido em 10/12/2026, ajustado em 11/12/2026): EUA, por ambiente.** O Supabase de staging foi criado em `us-west-2` (Oregon) e o de produção em `us-east-1` (Virgínia); para manter API e banco na mesma costa, o Cloud Run de staging roda em `us-west1` e o de produção em `us-east4`. Cada round-trip entre as costas custaria cerca de 65 ms, e uma requisição faz uns 5. Contexto da escolha original: se dados nos EUA forem aceitáveis, escolher Cloud Run `us-east4` com Supabase North Virginia (`us-east-1`).[5][13] Medir login, leitura e tráfego de uma conexão no Brasil antes de convidar usuários. Se residência primária no Brasil for requisito, avaliar Cloud Run `southamerica-east1` + Supabase `sa-east-1`: São Paulo está em Tier 2 no Cloud Run e não se deve assumir a franquia de rede norte-americana.[5][14] Conferir também logs, backups e subprocessadores.

**Fluxo:** navegador → hospedagem HTTPS (SPA e `/v1`) → PostgreSQL. O navegador fala diretamente com Supabase Auth e a API valida a sessão no mesmo projeto antes de operar no banco. A pipeline publica a imagem; migrations são uma etapa separada e autorizada.

## Como manter o uso nas franquias

- **Cloud Run:** faturamento por requisição, mínimo 0 e máximo inicial 1 no serviço, sem instância aquecida; ajustar concorrência em staging. O máximo limita escala e conexões, mas pode ser excedido temporariamente e não é trava de custo. A franquia mensal por conta de faturamento inclui 2 milhões de requisições, 180.000 vCPU-s e 360.000 GiB-s, com referência de preço em `us-central1`. Rede tem franquia separada e condições geográficas: não pressupor cobertura para egress ao Brasil. Medir por SKU após a defasagem de cobrança.[14][21]
- **Guardas de faturamento:** projeto Google dedicado e alertas com destinatário verificado. Avaliar *Spend Cap* do Cloud Run: o limite usa custo bruto estimado sem créditos, pode pausar o serviço e não cobre outros SKUs. Alertas e cap não garantem fatura zero. Se sair da franquia sem autorização de gasto, pausar publicação ou trocar para Render Free sem meio de pagamento.[22]
- **Registro e segredos:** build local ou GitHub Actions dentro da franquia do repo. Para Cloud Run, Artifact Registry na mesma região: preservar os digests atual e anterior, limpar candidatos antigos e conferir o limite de 0,5 GB antes de publicar. Usar Secret Manager com versão explícita e identidade restrita ao segredo de cada ambiente; monitorar versões, acessos e logs dentro das franquias.[18][23]
- **Supabase Free:** medir tamanho e egress; testar reativação manual em staging. Definir responsável, exportação diária cifrada em armazenamento próprio fora do Git e da origem, com dados, Auth e instruções de reprovisionamento. Fazer restauração isolada e conferir login, vínculo aos UUIDs, catálogo, RLS e grants. Não presumir que dump padrão traga tudo. Sem backup diário e restore demonstrados, não admitir dados financeiros reais.[3][24]

## P0 — Preparar o release

**Contrato de porta e identidade no Cloud Run** (porta feita: ver [CI](contexto/CI.md)): adaptar o bootstrap para, na ausência de `API_ADDR`, usar `0.0.0.0:$PORT` quando `PORT` for injetado; conservar loopback local sem ambas. Não configurar `PORT` como variável manual no Cloud Run. Usar `DATABASE_URL` do Secret Manager. Configurar `TRUSTED_PROXY_HOPS=1`: o front-end do Cloud Run acrescenta o IP do cliente como última entrada de `X-Forwarded-For`, e o limite por IP precisa dela (com `0`, todos os clientes dividiriam o bucket do proxy). Manter os padrões de `RATE_LIMIT_*` (IP 300/min com rajada 100; leitura 120/min, rajada 30; escrita 120/min, rajada 100 por titular) até haver dados de uso; os buckets ficam em memória, como os comprovantes, e valem por instância. Validar partida, porta e TLS antes de liberar tráfego.

1. **Destravar login remoto somente para uma futura revisão.** *Feito: allowlist `hostedAuthUrls` com os dois projetos, só em build de produção e só com chave publishable.* A guarda em [`web/src/auth/client.ts`](../web/src/auth/client.ts#L3-L24) mantinha o app restrito a loopback antes da allowlist. O harness de cadastro admite `127.0.0.1:57321` apenas com `VITE_EZ_FINANCE_TEST_MODE=1` em build de desenvolvimento (`import.meta.env.DEV`); isso não é allowlist de produção. Para um eventual beta hospedado, testar uma allowlist HTTPS explícita por ambiente e rejeitar URL inesperada, `sb_secret_` e `service_role`. O bundle recebe apenas `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLIC_KEY`. Manter o Auth do navegador alinhado ao `SUPABASE_URL`/`SUPABASE_PUBLIC_KEY` do Go e testar login/refresh/logout. Como a sessão persiste no `localStorage`, validar CSP com `connect-src` restrito à própria origem e ao Supabase exato.

   **Cadastro aberto continua local.** Não habilitar signup em produção, não enviar convites ou um segundo e-mail e não considerar Mailpit entrega externa. O piloto real usa apenas Supabase e Mailpit descartáveis conforme [desenvolvimento local](desenvolvimento.md#cadastro-local-com-confirmação-real). Antes de qualquer convite futuro, aprovar SMTP próprio, URLs exatas, recuperação de conta e uma prova ponta a ponta separada; a SPA não implica autorização para abrir cadastro.[12]
2. **Empacotar uma imagem por ambiente.** *Feito: `Dockerfile`, `server.WithWeb` e o job `container` do Check; ver [CI](contexto/CI.md).* Dockerfile multi-stage, a partir dos lockfiles e versões de Go/Node do projeto, bases pinadas por digest, build web e Go, usuário não root e CAs de TLS disponíveis. No runtime, só binário e arquivos estáticos; sem `.env`, código-fonte, Node ou credenciais de build. Montar a SPA na composição HTTP, sem alterar o contrato financeiro: `/v1` e `/v1/*` sempre vão ao Chi, inclusive rotas desconhecidas; fallback para `index.html` apenas para navegação, nunca para asset ausente ou API. Manter método, query, `Authorization`, `X-Operation-Id`, status e corpo. Como o Vite incorpora as chaves públicas por ambiente, a imagem validada em staging e a de produção terão digests diferentes: mesma origem Git/toolchain, builds rastreáveis, validar a imagem de produção antes de publicá-la. Não reutilizar bundle de staging em produção. Preparar essa mudança em PR próprio, com testes de roteamento e smoke do container.
3. **Usar o HTTPS do provedor.** Configurar URLs exatas para o Auth e testar o endereço publicado, sem domínio próprio. Aplicar `Cache-Control: no-store` em todo `/v1`, inclusive erros e probes; servir `index.html` revalidável e cache longo apenas para assets com hash. Uma URL pública nunca substitui sessão e RLS; manter cadastro aberto desativado.
4. **Provisionar banco e Auth separadamente por ambiente.** Runtime com `DATABASE_URL` no Secret Manager, login dedicado `NOINHERIT`, membro somente de `authenticated`, sem privilégios diretos nas tabelas financeiras, sem superuser ou `BYPASSRLS`. Não usar `postgres`, a identidade de migrations ou `service_role` na aplicação. Usar o Supavisor em **session mode, porta 5432** quando a origem só tem IPv4; usar `sslmode=verify-full` com a CA da conexão e validar nome/TLS/papel de dentro do container. Começar com `DB_MAX_OPEN=5`, `DB_MAX_IDLE=2` e reservar folga para réplicas coexistentes, Auth e migrations. Revisar exposição do Data API (desabilitar se não for necessário e confirmar que Auth segue funcionando); manter RLS e testar isolamento no banco, independentemente da configuração de borda.[8]
5. **Revalidar dependências e testes.** Não trocar o gate de PR [`check.yml`](../.github/workflows/check.yml). Resolver ou registrar exceção com justificativa e prazo para os dois alertas `high` de `npm --prefix web audit` (`vite` direto e `source-map-js` transitivo); adicionar triagem Go (`govulncheck`) e varredura da imagem. Executar `make test-sql`, `make integration` e `make test-web-stage2` em Supabase local descartável, não no hospedado. O runner atual depende de guardas Windows; não relaxá-las para habilitar Linux. Para a primeira release, rodar essas provas em ambiente Windows isolado e anexar evidência sanitizada ao gate manual; automatizar depois conforme [CI](contexto/CI.md).

## P0 — Primeira publicação e roteiro recorrente

| Ordem | Passo | Evidência e condição para avançar |
| --- | --- | --- |
| 1 | Após `Check` verde, publicar imagem candidata por digest no Artifact Registry. Preparar variantes de staging e produção a partir do mesmo SHA revisado. | Registrar SHA, digests, resultados dos gates e configuração pública esperada. Ações fixadas por SHA; job de PR sem segredos; identidade de deploy não recebe acesso ao banco. |
| 2 | Staging isolado: conferir projeto/ref e Migration History; usar CLI fixado em `2.120.0` e identidade DDL exclusiva em job/aprovação próprios. Revisar o dry run e aplicar exclusivamente as migrations versionadas. | Para base nova, as duas migrations trazem catálogo e regras, não usuários nem lançamentos. Para base existente, **parar** e usar [adoção](adocao-base-existente.md). Nunca usar `db reset`, `migration repair` por tentativa, fixtures, seed de testes ou acesso remoto inferido do clone. |
| 3 | Implantar staging por digest. Verificar `/v1/health` e `/v1/ready` por HTTPS e executar smoke real. | Health `200`; readiness `200`; login/refresh/logout e duas contas sintéticas; criar/repetir POST sem duplicar total, consultar mês, editar/excluir e reconciliar com `X-Operation-Id`. Confirmar isolamento, `401` sem sessão, `429` com `Retry-After` ao exceder o limite (e IPs distintos com buckets distintos, prova de `TRUSTED_PROXY_HOPS`), `/v1` sem fallback HTML, deep link da SPA e ausência de cache na API. Testar partida a frio, perda de resposta e indisponibilidade de Auth/DB sem reenvio de PUT/DELETE. |
| 4 | Abrir deploy manual de produção, apenas de `main` e com aprovação registrada. Serializar implantação e migration por ambiente, sem cancelar execução em andamento. Desligar auto-deploy do provedor para não contornar o gate. | Revisar a identidade do destino, SHA/digest, backup recuperável e compatibilidade com a release anterior. Confirmar que proteção/aprovação do GitHub Environment está disponível no plano/repositório; senão, manter o primeiro deploy manual no painel por um responsável identificado e registrar a aprovação. |
| 5 | Aplicar primeiro apenas migrations compatíveis com a versão antiga. Implantar a imagem por digest; em releases seguintes, testar revisão etiquetada a 0% antes de mover 100% do tráfego. A URL da tag pode ser pública; manter Auth e removê-la após o teste. Confirmar a revisão ativa, não só o sucesso do comando de deploy.[25] | Usar expansão → mudança do app → contração em outro release. Se migration falhar ou for interrompida, abortar e comparar histórico/schema antes de repetir. Se a imagem falhar após expansão, manter versão anterior contra o schema compatível. |
| 6 | Pelo domínio de produção, repetir checks de health/ready e login/leitura com conta sintética própria, sem gravar dados reais. Abrir para a primeira coorte convidada só após o smoke e observar por 15 min. | Zero falhas no smoke; acompanhar 5xx, latência, erros de Auth, saturação do pool e conexões. Alerta inicial: 3 falhas seguidas do probe de prontidão em 1 minuto de intervalo; no lançamento, qualquer falha de isolamento, cache indevido ou regressão do smoke interrompe novos convites e dispara triagem. |

Usar `/v1/health` como probe de processo e `/v1/ready` como gate da promoção. Não reiniciar em série por falha transitória no banco. Usar checagens frequentes durante a publicação, não polling permanente que impeça escala a zero. Se Supabase pausar, reativar no painel, confirmar readiness/Auth e só então reabrir. Logs estruturados sem Bearer, cookies, DSN, e-mail, corpo ou dados financeiros.

## Reversão, restauração e limite de escala

- **Regressão da aplicação:** direcionar 100% do tráfego à revisão anterior validada no Cloud Run. Confirmar compatibilidade do schema e credencial ainda válida; se houve rotação, reimplantar digest anterior com segredos vigentes. Sem versão boa, fechar acesso e corrigir em staging. Após reverter, repetir health/ready/login/leitura e conferir revisão/digest e tráfego ativos.[25]
- **Falha no banco, dado ou migration:** rollback de imagem não recupera dados. Suspender escritas se houver suspeita de corrupção, preservar evidência sanitizada, verificar histórico e optar por correção incremental ou restauração isolada. Provar que o backup restaura Auth, vínculos de usuários, catálogo, RLS e dados financeiros; documentar janela de perda/tempo de recuperação e obter aprovação antes de trocar o destino. Como ponto de partida, validar em ensaio RPO de até 24 h e RTO de até 4 h como metas propostas, não como garantias do provedor; se perder um dia de lançamentos for inaceitável, orçar PITR separado antes de abrir o acesso.[3]
- **Comprovantes:** PUT/DELETE guardam recibos em memória do processo. Uma réplica não evita perda de comprovante na escala a zero, deploy ou restart. Demonstrar em staging que um recibo perdido permanece inconclusivo, nunca dispara outra escrita e não trata `404` isolado como exclusão. Não usar canário percentual; persistir recibos ou definir outra semântica antes de aumentar o número de instâncias. Ver [arquitetura](arquitetura-api.md#identidade-e-comprovantes).
- **Riscos residuais:** instância única, banco/Auth regionalizado, retenção do plano e risco de esgotamento de conexões. Nomear responsável de plantão e testar alertas, rotação e rollback no staging. Antes de convidar contas reais, definir política de privacidade, canal de suporte e processo para exportação/exclusão de conta, inclusive efeito nos backups.

## Evidência desta análise

`make check` passou no Windows (helpers, testes Go/web, vet e builds); os hashes dos SQL versionados conferiram. Uma execução sem cache dos testes de Auth e recibos também passou, incluindo falha e timeout do verificador e confirmação só após commit bem-sucedido. O `npm audit` saiu com status 1 por dois alertas altos. Havia duas stacks Supabase locais já em execução; não foram usadas ou alteradas pela análise. Ainda falta executar a prova descartável de SQL/RLS/navegador para o release e demonstrar em staging conexão TLS/pooler, domínio publicado, login, comportamento em falha, rollback por digest e restauração. Não há deploy ou teste em produção realizado.

A revisão para planos gratuitos não alterou código nem provisionou recursos. Faturamento real, egress para o Brasil e limites efetivos de armazenamento precisam ser medidos antes de ampliar o beta.

## Sources

[1] https://developers.cloudflare.com/workers/platform/pricing

[3] https://supabase.com/pricing

[5] https://supabase.com/docs/guides/platform/regions

[8] https://supabase.com/docs/guides/database/connecting-to-postgres

[12] https://supabase.com/docs/guides/auth/auth-smtp
[13] https://cloud.google.com/run/docs/locations
[14] https://cloud.google.com/run/pricing
[15] https://developers.cloudflare.com/pages/functions/routing
[17] https://render.com/docs/free
[18] https://cloud.google.com/free/docs/free-cloud-features
[19] https://www.koyeb.com/docs/reference/instances
[20] https://developers.cloudflare.com/pages/functions/pricing
[21] https://docs.cloud.google.com/run/docs/configuring/max-instances
[22] https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps
[23] https://cloud.google.com/artifact-registry/pricing
[24] https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
[25] https://docs.cloud.google.com/run/docs/rollouts-rollbacks-traffic-migration
