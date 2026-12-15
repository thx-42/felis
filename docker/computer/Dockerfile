# syntax=docker/dockerfile:1

# Build context is this directory:
#   docker build -t felis-computer docker/computer
# The desktop's text goes through Pango, which ignores .woff2 fonts: without a
# conversion it silently falls back to a proportional font, even in terminals.
FROM debian:13-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0 AS fonts
RUN apt-get update \
 && apt-get install --no-install-recommends -y woff2 \
 && rm -rf /var/lib/apt/lists/*
COPY theme/home/geist.woff2 theme/home/geist-mono.woff2 /fonts/
RUN cd /fonts \
 && woff2_decompress geist.woff2 \
 && woff2_decompress geist-mono.woff2

FROM debian:13-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0

# Desktop packages for the agent computer. The apt lists are removed in the
# same layer so they never reach the final image.
RUN apt-get update \
 && apt-get install --no-install-recommends -y \
      acl \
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
      scrot \
      tint2 \
      tini \
      unzip \
      x11-utils \
      x11vnc \
      xdotool \
      xauth \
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

# Each agent gets two users of its own when it first comes (`felis-seat`). The
# `agent` group is what they share: the /shared folder, once the home of the
# computer's only user. /legacy-mcp is that time's MCP home (uid 1001), read
# only to hand its sessions down. /home/agent still leads to the old files, and
# git trusts the repositories of /shared whichever agent made them.
RUN groupadd --gid 1000 agent \
 && useradd --uid 1000 --gid agent --no-create-home --home-dir /shared \
      --shell /usr/sbin/nologin agent \
 && mkdir -p /shared /legacy-mcp /seats /run/felis \
 && chmod 700 /legacy-mcp \
 && ln -s /shared /home/agent \
 && git config --system --add safe.directory '/shared/*' \
 && mkdir -p /tmp/.X11-unix \
 && chmod 1777 /tmp/.X11-unix

COPY --chmod=755 felis-computer felis-seat felis-desktop /usr/local/bin/
COPY felis-profile.sh /etc/profile.d/felis.sh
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

WORKDIR /shared
VOLUME ["/shared", "/seats"]

# Root only waits: the spawner runs everything else as a seat's own users.
ENTRYPOINT ["tini", "-g", "--", "/usr/local/bin/felis-computer"]
