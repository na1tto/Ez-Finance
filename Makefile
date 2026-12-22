.DEFAULT_GOAL := help
PWSH ?= pwsh
LOCAL = $(PWSH) -NoLogo -NoProfile -File scripts/dev.ps1
# make check RACE=-race enables the Go race detector (requires a C compiler).
RACE ?=
# make setup BROWSER=0 skips Chromium installation.
BROWSER ?= 1

# Setup
.PHONY: help setup install-browser tools doctor

# Listar os comandos locais.
help:
	@$(LOCAL) help

# Instalar dependências e ferramentas.
setup:
	npm ci
	npm --prefix web ci
	go -C api mod download
	go -C api mod download -modfile=tools.mod
ifeq ($(BROWSER),1)
	@$(LOCAL) install-browser
endif

# Instalar o Chromium do Playwright.
install-browser:
	@$(LOCAL) install-browser

# Exibir versões das ferramentas.
tools:
	@$(LOCAL) tools

# Alias de tools.
doctor: tools

# Stack local
.PHONY: supabase-start supabase-stop supabase-status db-start db-stop db-status migration migrate-up

# Iniciar a stack deste clone.
supabase-start:
	@$(LOCAL) supabase-start

# Parar a stack e preservar os dados.
supabase-stop:
	@$(LOCAL) supabase-stop

# Conferir a stack e exibir as URLs.
supabase-status:
	@$(LOCAL) supabase-status

# Alias de supabase-start.
db-start: supabase-start

# Alias de supabase-stop.
db-stop: supabase-stop

# Alias de supabase-status.
db-status: supabase-status

# Criar um arquivo de migração.
migration:
	@$(LOCAL) migration -Name "$(name)"

# Aplicar as migrações pendentes.
migrate-up:
	@$(LOCAL) migrate-up

# Execução
.PHONY: api web

# Executar a API em primeiro plano.
api:
	@$(LOCAL) api

# Executar o Vite em primeiro plano.
web:
	@$(LOCAL) web

# Gate
.PHONY: check check-changed pre-pr ci-go ci-web ci-repo ci-security ci-security-go ci-container format test-helpers verify-go-modules lint-go lint-commits lint-ps typecheck-web test test-api test-web-unit build build-api build-web

# Executar as verificações offline.
check: ci-go ci-web ci-repo

# Executar o gate local apenas para as áreas alteradas.
check-changed:
	node scripts/check-changed.mjs

# Executar o gate local completo antes de abrir PR (offline + PSScriptAnalyzer + commitlint).
pre-pr: check lint-ps lint-commits

ci-go: format verify-go-modules build-api
	@$(PWSH) -NoLogo -NoProfile -File scripts/check-go-coverage.ps1 $(RACE)
	go -C api vet ./...
	go -C api vet -tags=integration ./...
	go -C api test -tags=integration -run "^$$" ./...
	go -C api tool -modfile=tools.mod golangci-lint run ./...

# Gate web (sem Docker): formatação, ESLint sem avisos, tipos, Vitest com cobertura e bundle.
ci-web:
	npm --prefix web run format:check
	npm --prefix web run lint
	npm --prefix web run test:coverage
	npm --prefix web run build

ci-repo: test-helpers
	@$(PWSH) -NoLogo -NoProfile -File scripts/check-repo.ps1
	npm run lint:openapi

ci-security: ci-security-go
	npm --prefix web audit --audit-level=high

ci-security-go:
	go -C api tool -modfile=tools.mod govulncheck ./...

# Construir a imagem de deploy, conferir a origem única (SPA + /v1) e varrer vulnerabilidades. Exige Docker.
ci-container:
	node scripts/smoke-container.mjs --scan

# Conferir a formatação Go.
format:
	@$(LOCAL) format

# Validar os helpers locais.
test-helpers:
	@$(LOCAL) test-helpers

# Baixar e verificar os módulos Go.
verify-go-modules:
	go -C api mod download
	go -C api mod verify
	go -C api mod download -modfile=tools.mod
	go -C api mod verify -modfile=tools.mod

# Executar o linter Go (golangci-lint).
lint-go:
	go -C api tool -modfile=tools.mod golangci-lint run ./...

# Validar as mensagens de commit com commitlint.
lint-commits:
	npm run lint:commits

# Validar scripts PowerShell com PSScriptAnalyzer.
lint-ps:
	@$(PWSH) -NoLogo -NoProfile -File scripts/check-powershell.ps1

# Conferir tipos TypeScript da aplicação web sem emitir arquivos.
typecheck-web:
	npm --prefix web exec tsc -- --noEmit

# Executar os testes unitários.
test: test-api test-web-unit

# Executar testes Go e vet.
test-api:
	go -C api test $(RACE) ./...
	go -C api vet ./...

# Executar os testes unitários web.
test-web-unit:
	npm --prefix web test

# Compilar API e web.
build: build-api build-web

# Compilar os pacotes da API.
build-api:
	go -C api build ./...

# Gerar o bundle web de produção.
build-web:
	npm --prefix web run build

# Provas locais
.PHONY: ci-integration ci-e2e test-sql integration test-rls test-expenses test-monthly test-transactions test-signup test-web-signup test-web-csp test-web test-web-stage2 test-web-stage2-pilot smoke

ci-integration:
	@$(PWSH) -NoLogo -NoProfile -File scripts/ci-stack.ps1 integration

ci-e2e:
	@$(PWSH) -NoLogo -NoProfile -File scripts/ci-stack.ps1 e2e

# Executar os testes pgTAP.
test-sql:
	@$(LOCAL) test-sql

# Executar as provas Go de integração.
integration:
	@$(LOCAL) integration

# Verificar o isolamento de identidades no PostgreSQL.
test-rls:
	@$(LOCAL) test-rls

# Verificar a criação de despesas por HTTP.
test-expenses:
	@$(LOCAL) test-expenses

# Verificar o resumo mensal por HTTP.
test-monthly:
	@$(LOCAL) test-monthly

# Verificar as operações HTTP de transações.
test-transactions:
	@$(LOCAL) test-transactions

# Provar o cadastro com confirmação em uma stack descartável.
test-signup:
	@$(LOCAL) test-signup

# Executar as jornadas de cadastro com Auth simulado.
test-web-signup:
	npm --prefix web run test:signup-mock
	npm --prefix web run test:signup-zoom

# Construir a web, servi-la pela API Go em porta livre e reprovar violações da CSP. Sem Docker nem Supabase.
test-web-csp:
	npm --prefix web run test:csp

# Executar a jornada no navegador.
test-web:
	@$(LOCAL) test-web

# Executar a jornada do estágio 2.
test-web-stage2:
	@$(LOCAL) test-web-stage2

# Exigir a aprovação do piloto Wallet.
test-web-stage2-pilot:
	@$(LOCAL) test-web-stage2-pilot

# Executar a prova HTTP com limpeza de fixtures.
smoke:
	@$(LOCAL) smoke
