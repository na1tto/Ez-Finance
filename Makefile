.DEFAULT_GOAL := help
PWSH ?= pwsh
LOCAL = $(PWSH) -NoLogo -NoProfile -File scripts/dev.ps1
# make check RACE=-race enables the Go race detector (requires a C compiler).
RACE ?=
# make setup BROWSER=0 skips Chromium installation.
BROWSER ?= 1

.PHONY: format verify-go-modules test-api test-web-unit build-api build-web install-browser doctor db-start db-stop db-status migration test-sql help setup tools check test test-helpers api web build supabase-start supabase-stop supabase-status migrate-up integration test-rls test-expenses test-monthly test-transactions test-web test-web-stage2 smoke
.PHONY: test-web-stage2-pilot
help:
	@$(LOCAL) help
doctor: tools
db-start: supabase-start
db-stop: supabase-stop
db-status: supabase-status
migration:
	@$(LOCAL) migration -Name "$(name)"
test-sql:
	@$(LOCAL) test-sql
setup:
	npm ci
	npm --prefix web ci
	go -C api mod download
ifeq ($(BROWSER),1)
	@$(LOCAL) install-browser
endif
install-browser:
	@$(LOCAL) install-browser
tools:
	@$(LOCAL) tools
format:
	@$(LOCAL) format
check: format test-helpers verify-go-modules test build
verify-go-modules:
	go -C api mod download
	go -C api mod verify
test: test-api test-web-unit
test-api:
	go -C api test $(RACE) ./...
	go -C api vet ./...
test-web-unit:
	node --experimental-strip-types --test web/tests/finance.test.mjs
test-helpers:
	@$(LOCAL) test-helpers
api:
	@$(LOCAL) api
web:
	@$(LOCAL) web
build: build-api build-web
build-api:
	go -C api build ./...
build-web:
	npm --prefix web run build
supabase-start:
	@$(LOCAL) supabase-start
supabase-stop:
	@$(LOCAL) supabase-stop
supabase-status:
	@$(LOCAL) supabase-status
migrate-up:
	@$(LOCAL) migrate-up
integration:
	@$(LOCAL) integration
test-rls:
	@$(LOCAL) test-rls
test-expenses:
	@$(LOCAL) test-expenses
test-monthly:
	@$(LOCAL) test-monthly
test-transactions:
	@$(LOCAL) test-transactions
test-web:
	@$(LOCAL) test-web
test-web-stage2:
	@$(LOCAL) test-web-stage2
test-web-stage2-pilot:
	@$(LOCAL) test-web-stage2-pilot
smoke:
	@$(LOCAL) smoke
