# syntax=docker/dockerfile:1
FROM oven/bun:1.4.5 AS base
WORKDIR /app

FROM base AS deps
ARG BUN_CONFIG_REGISTRY=https://registry.npmjs.org
ENV BUN_CONFIG_REGISTRY=$BUN_CONFIG_REGISTRY
WORKDIR /app
COPY package.json bun.lock ./
COPY bun-patches ./bun-patches
COPY packages/ui/package.json ./packages/ui/
COPY packages/web/package.json ./packages/web/
COPY packages/electron/package.json ./packages/electron/
COPY packages/vscode/package.json ./packages/vscode/
COPY packages/mobile/package.json ./packages/mobile/
COPY packages/sdk/package.json ./packages/sdk/
RUN bun install --frozen-lockfile --ignore-scripts

FROM deps AS server-builder
WORKDIR /app
COPY . .
ARG OPENCHAMBER_WEB_BASE=/
ENV OPENCHAMBER_WEB_BASE=$OPENCHAMBER_WEB_BASE
# The server imports @openchamber/sdk at runtime, and deps installed with
# --ignore-scripts, so the root postinstall never built it. Build it here
# so the runtime stage can copy the output.
RUN bun run --cwd packages/sdk build
RUN bun run --cwd packages/web build:server

FROM server-builder AS builder
RUN cd packages/web && NODE_OPTIONS=--max-old-space-size=6144 ../../node_modules/.bin/vite build

FROM node:26-slim AS node-runtime

FROM oven/bun:1.4.5 AS runtime
WORKDIR /home/openchamber

COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
COPY --from=node-runtime /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
  && ln -s /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
  && apt-get update -o APT::Update::Error-Mode=any && apt-get install -y --no-install-recommends \
  bash \
  bzip2 \
  ca-certificates \
  git \
  less \
  libatomic1 \
  openssh-client \
  python3 \
  && rm -rf /var/lib/apt/lists/*

# Replace the base image's 'bun' user (UID 1000) with 'openchamber'
# so mounted volumes with 1000:1000 ownership work correctly.
RUN userdel bun \
  && groupadd -g 1000 openchamber \
  && useradd -u 1000 -g 1000 -m -s /bin/bash openchamber \
  && chown -R openchamber:openchamber /home/openchamber

# Switch to openchamber user
USER openchamber

ENV NPM_CONFIG_PREFIX=/home/openchamber/.npm-global
ENV PATH=${NPM_CONFIG_PREFIX}/bin:${PATH}

RUN npm config set prefix /home/openchamber/.npm-global && mkdir -p /home/openchamber/.npm-global && \
  mkdir -p /home/openchamber/.local /home/openchamber/.config /home/openchamber/.ssh /home/openchamber/workspaces

# cloudflared 2026.3.0 - update digest explicitly when upgrading
COPY --from=cloudflare/cloudflared@sha256:6d91c121b803126f7a5344005d17a9324788fc09d305b6e2560ec6040a7ae283 /usr/local/bin/cloudflared /usr/local/bin/cloudflared

ENV NODE_ENV=production
# The base image ships with the POSIX locale, which makes bash readline treat
# every byte of a multibyte character separately in the built-in terminal.
ENV LANG=C.UTF-8

COPY scripts/docker-entrypoint.sh /home/openchamber/openchamber-entrypoint.sh

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/web/node_modules ./packages/web/node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/packages/web/package.json ./packages/web/package.json
COPY --from=builder /app/packages/sdk/package.json ./packages/sdk/package.json
COPY --from=builder /app/packages/sdk/dist ./packages/sdk/dist
COPY --from=builder /app/packages/web/build ./packages/web/build
COPY --from=builder /app/packages/web/dist ./packages/web/dist

FROM runtime AS vos
USER root
RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
  && apt-get update -o APT::Update::Error-Mode=any && apt-get install -y --no-install-recommends \
  curl iproute2 iptables nftables poppler-utils tini util-linux \
  python3-docx python3-openpyxl python3-pypdf python3-venv \
  python3-lxml python3-pil python3-typing-extensions python3-xlsxwriter \
  && rm -rf /var/lib/apt/lists/* \
  && python3 -m venv --system-site-packages /usr/local/office-python \
  && /usr/local/office-python/bin/python -m pip install --no-cache-dir --no-deps python-pptx==1.0.2 \
  && mv /home/openchamber /usr/local/lib/openchamber
WORKDIR /usr/local/lib/openchamber
COPY ictrek.app/runtime ./vos
COPY ictrek.app/src/README.*.md ./vos/
RUN mv vos/skills vos-skills \
  && ln -s /usr/local/lib/openchamber/vos-skills/vos-platform/vos-call /usr/local/bin/vos-call
EXPOSE 8080
ENTRYPOINT ["/bin/bash", "/usr/local/lib/openchamber/vos/entrypoint.sh"]

FROM runtime AS standalone

EXPOSE 3000

ENTRYPOINT ["sh", "/home/openchamber/openchamber-entrypoint.sh"]
