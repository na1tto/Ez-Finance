# Imagem única da API Go e da SPA, servidas na mesma origem (ver docs/plano-de-deployment.md).
# As bases são fixadas por digest; o Dependabot (ecossistema docker) propõe as atualizações.

FROM node:22.18.0-bookworm-slim@sha256:752ea8a2f758c34002a0461bd9f1cee4f9a3c36d48494586f60ffce1fc708e0e AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY web/ ./
# Valores públicos incorporados ao bundle: uma imagem por ambiente. Nunca passe segredos aqui.
ARG VITE_SUPABASE_URL=""
ARG VITE_SUPABASE_PUBLIC_KEY=""
# Tipos, lint e testes já rodam no gate (job web); aqui só o bundle.
RUN VITE_SUPABASE_URL="$VITE_SUPABASE_URL" VITE_SUPABASE_PUBLIC_KEY="$VITE_SUPABASE_PUBLIC_KEY" \
    npm exec -- vite build

FROM golang:1.26.12-bookworm@sha256:3b99e9aac875be108f84977411858dff8155b1ee26f154a4c025139f7b3353ff AS api
ENV CGO_ENABLED=0 GOTOOLCHAIN=local GOFLAGS=-mod=readonly
WORKDIR /src/api
COPY api/go.mod api/go.sum ./
RUN go mod download && go mod verify
COPY api/ ./
RUN go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

# Sem shell, Node, código-fonte ou .env; usuário 65532 (nonroot) e CAs de TLS da base.
FROM gcr.io/distroless/static-debian13:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5
COPY --from=api /out/api /app/api
COPY --from=web /src/web/dist /app/web
# CA pública do banco, usada por DATABASE_URL com sslmode=verify-full (origem em docs/contexto/CI.md).
COPY api/certs/supabase-ca.crt /app/certs/supabase-ca.crt
ENV WEB_DIR=/app/web PORT=8080
EXPOSE 8080
USER 65532:65532
ENTRYPOINT ["/app/api"]
