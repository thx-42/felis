# syntax=docker/dockerfile:1

# Build context is this directory:
#   docker build -t felis-computer docker/computer
# The desktop's text goes through Pango, which ignores .woff2 fonts: without a
# conversion it silently falls back to a proportional font, even in terminals.
FROM debian:13-slim AS fonts
RUN apt-get update \
 && apt-get install --no-install-recommends -y woff2 \
 && rm -rf /var/lib/apt/lists/*
COPY theme/home/geist.woff2 theme/home/geist-mono.woff2 /fonts/
RUN cd /fonts \
 && woff2_decompress geist.woff2 \
 && woff2_decompress geist-mono.woff2

FROM debian:13-slim

# Desktop packages for the agent computer. The apt lists are removed in the
# same layer so they never reach the final image.
RUN apt-get update \
 && apt-get install --no-install-recommends -y \
      bash \
      ca-certificates \
      chromium \
      curl \
      fonts-dejavu-core \
      fonts-liberation \
      fonts-noto-color-emoji \
      git \
      hsetroot \
      less \
      lxterminal \
      nodejs \
      npm \
      openbox \
      pcmanfm \
      procps \
      python3 \
      tint2 \
      tini \
      unzip \
      x11-utils \
      x11vnc \
      xvfb \
 && rm -rf /var/lib/apt/lists/*

# uv runs MCP servers published on PyPI (`uvx`), as npx runs those on npm.
COPY --from=ghcr.io/astral-sh/uv:0.13.13 /uv /uvx /usr/local/bin/

# The browser an agent drives through MCP: Playwright MCP on the image's own
# Chromium, so no browser is downloaded.
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm install --global --no-fund --no-audit @playwright/mcp@0.0.86 \
 && npm cache clean --force

# The language servers behind the agent's `lsp` tool, and the script that asks
# them one question. Its tests run outside the image (docker/computer/lsp).
RUN npm install --global --no-fund --no-audit \
      typescript-language-server@5.3.0 typescript@5.9.3 pyright@1.1.414 \
 && npm cache clean --force
COPY lsp/package.json lsp/felis-lsp.mjs /opt/felis-lsp/
COPY lsp/lib/ /opt/felis-lsp/lib/
RUN cd /opt/felis-lsp \
 && npm install --omit=dev --no-fund --no-audit --no-package-lock \
 && npm cache clean --force \
 && chmod 755 felis-lsp.mjs \
 && ln -s /opt/felis-lsp/felis-lsp.mjs /usr/local/bin/felis-lsp

# Unprivileged desktop user (no sudo) with a persistent home volume.
# MCP servers run as `mcp`, whose home (its own volume) and processes the agent
# cannot read: their secrets and the browser's sessions stay out of its reach.
RUN groupadd --gid 1000 agent \
 && useradd --uid 1000 --gid agent --create-home --home-dir /home/agent \
      --shell /bin/bash agent \
 && groupadd --gid 1001 mcp \
 && useradd --uid 1001 --gid mcp --create-home --home-dir /home/mcp \
      --shell /usr/sbin/nologin mcp \
 && chmod 700 /home/mcp \
 && mkdir -p /tmp/.X11-unix \
 && chmod 1777 /tmp/.X11-unix

COPY --chmod=755 start-desktop.sh /usr/local/bin/start-desktop.sh
COPY --chmod=755 theme/felis-browser /usr/local/bin/felis-browser
COPY --chmod=755 felis-browser-mcp /usr/local/bin/felis-browser-mcp

# felis's look, system-wide so a fresh or reset home volume still gets it:
# fonts, window theme, dock, terminal colors, browser home page and settings.
COPY theme/home/ /usr/share/felis/home/
COPY theme/icons/ /usr/share/felis/icons/
COPY theme/apps/ /usr/share/felis/apps/
COPY theme/wallpaper.png /usr/share/felis/wallpaper.png
COPY theme/themerc /usr/share/themes/felis/openbox-3/themerc
COPY theme/tint2rc /etc/xdg/tint2/tint2rc
COPY theme/lxterminal.conf /usr/share/lxterminal/lxterminal.conf
COPY theme/chromium-policy.json /etc/chromium/policies/managed/felis.json
COPY --from=fonts /fonts/*.ttf /usr/share/fonts/felis/
COPY openbox-menu.xml /etc/xdg/openbox/menu.xml
RUN fc-cache -f \
 && sed -i \
      -e 's|<name>Clearlooks</name>|<name>felis</name>|' \
      -e 's|<titleLayout>NLIMC</titleLayout>|<titleLayout>LIMC</titleLayout>|' \
      -e 's|<name>sans</name>|<name>Geist</name>|g' \
      -e 's|<size>8</size>|<size>10</size>|g' \
      -e 's|<number>4</number>|<number>1</number>|' \
      /etc/xdg/openbox/rc.xml

ENV DISPLAY=:1 \
    HOME=/home/agent

USER agent
WORKDIR /home/agent

EXPOSE 5900
VOLUME ["/home/agent"]

# The VNC server listens on 5900 once the desktop is up. /dev/tcp is a bash
# builtin, so the check needs no extra package.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/5900"]

ENTRYPOINT ["tini", "--", "/usr/local/bin/start-desktop.sh"]
