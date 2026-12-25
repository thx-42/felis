# syntax=docker/dockerfile:1

FROM node:26-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS build
WORKDIR /app
RUN npm install -g pnpm@12.25.1 \
 && npm cache clean --force
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches patches
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY apps/spawner/package.json apps/spawner/
# Build scripts are replayed for the packages that need them, without the
# git-only prepare hook (lefthook cannot install outside a repository).
RUN pnpm install --frozen-lockfile --ignore-scripts \
 && pnpm rebuild esbuild
COPY . .
# The pages say when they are a nightly build (D-251).
ARG FELIS_VERSION=dev
ENV VITE_FELIS_VERSION=$FELIS_VERSION
RUN pnpm --filter @felis/web exec vite build
# felis-node is one file, installed over SSH on a user's server (D-136).
RUN pnpm --filter @felis/spawner bundle

FROM build AS deps
WORKDIR /prod
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches patches
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY apps/spawner/package.json apps/spawner/
# esbuild stays, at the version that compiles the agents' apps (D-234).
# Optional peers of Better Auth (build tools, React), the SQLite sources and
# Codex's voice host are never loaded by the server.
RUN pnpm install --prod --frozen-lockfile --ignore-scripts --filter "@felis/server..." --filter "@felis/spawner..." \
 && cd node_modules/.pnpm \
 && rm -rf esbuild@0.1* esbuild@0.25* @esbuild*@0.1* @esbuild*@0.25* @esbuild-kit* drizzle-kit@* @types+* react@* react-dom@* \
      better-sqlite3@*/node_modules/better-sqlite3/deps \
 && rm -rf @openai+codex@*-linux-*/node_modules/@openai/codex/vendor/*/codex-resources/voice

FROM node:26-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS runtime
WORKDIR /app
# The Codex and Claude binaries verify TLS with the system's root certificates.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN groupadd --system --gid 1001 felis \
 && useradd --system --uid 1001 --gid felis --home-dir /data felis \
 && mkdir -p /data /run/felis-spawner \
 && chown felis:felis /data /run/felis-spawner
# Which release this is, and the key its updates are signed with (D-237). Both
# are given by the release only (the key as the one line inside its PEM): a local build neither knows nor replaces itself.
ARG FELIS_VERSION=dev
ARG FELIS_UPDATE_PUBLIC_KEY=
RUN if [ -n "$FELIS_UPDATE_PUBLIC_KEY" ]; then \
  printf -- '-----BEGIN PUBLIC KEY-----\n%s\n-----END PUBLIC KEY-----\n' "$FELIS_UPDATE_PUBLIC_KEY" \
    > /app/update-key.pem; fi
ENV NODE_ENV=production \
    FELIS_VERSION=$FELIS_VERSION \
    FELIS_UPDATE_KEY_FILE=/app/update-key.pem \
    FELIS_LISTEN=0.0.0.0:8787 \
    FELIS_DATA_DIR=/data \
    FELIS_WEB_DIR=/app/apps/web/dist
COPY --from=deps /prod ./
COPY --chmod=755 scripts/docker-pnpm.sh /usr/local/bin/pnpm
COPY apps/server/src apps/server/src
COPY apps/server/drizzle apps/server/drizzle
COPY packages/shared/src packages/shared/src
COPY apps/spawner/src apps/spawner/src
# Tests, browser journeys and test helpers never run in the runtime image.
RUN find apps/server/src apps/spawner/src packages/shared/src \
      -type f \( -name '*.test.ts' -o -name '*.test.tsx' \) -delete \
 && find apps/server/src apps/spawner/src packages/shared/src \
      -type d \( -name e2e -o -name testing \) -prune -exec rm -rf {} +
COPY --from=build /app/apps/spawner/dist/felis-node.mjs /app/felis-node.mjs
COPY --from=build /app/apps/web/dist apps/web/dist
USER felis
EXPOSE 8787
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8787/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "apps/server/src/main.ts"]
