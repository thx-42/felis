# syntax=docker/dockerfile:1

# Build context is this directory:
#   docker build -t felis-dev docker/dev
FROM debian:13-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0

# Debian 13 ships Node.js 20, below the 22 a modern project expects, so Node
# comes from the official archive; each architecture's tarball is pinned and
# checked against its SHA-256.
ARG NODE_VERSION=22.23.5

# What a project needs to build, test and reach Git over SSH. The apt lists
# are removed in the same layer so they never reach the final image.
RUN apt-get update \
 && apt-get install --no-install-recommends -y \
      build-essential \
      ca-certificates \
      clang \
      cmake \
      curl \
      gdb \
      git \
      inotify-tools \
      openssh-client \
      python3 \
      python3-venv \
      ripgrep \
      socat \
 && rm -rf /var/lib/apt/lists/*

ARG TARGETARCH
RUN set -eux; \
    case "$TARGETARCH" in \
      amd64) node_arch=x64; \
             node_sha=c54118104acc524633b5abe106bbf44a53126ec8b4e5fa105cb92b5d7de8a1a1 ;; \
      arm64) node_arch=arm64; \
             node_sha=8bd3dc69eee8f3f226315a80d7d1d4faccf217a4c8fae500168ac2e38f3bdba3 ;; \
      *) echo "unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    node_tar="node-v${NODE_VERSION}-linux-${node_arch}.tar.gz"; \
    curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/${node_tar}"; \
    echo "${node_sha}  ${node_tar}" | sha256sum -c -; \
    tar -xzf "${node_tar}" -C /usr/local --strip-components=1 --no-same-owner; \
    rm "${node_tar}"

# The unprivileged owner of the repository and its home. Everything a project
# installs lives there, so no extra capability is needed.
RUN groupadd --gid 1000 dev \
 && useradd --uid 1000 --gid dev --create-home --home-dir /home/dev \
      --shell /bin/bash dev \
 && mkdir -p /workspace \
 && chown dev:dev /workspace /home/dev

# The tools a project declares (mise.toml or .tool-versions: Rust, Go,
# Python, Java…) are installed by mise into the project's home volume
# (D-173). The binary is pinned and checked against its SHA-256.
ARG MISE_VERSION=2026.12.5
RUN set -eux; \
    case "$TARGETARCH" in \
      amd64) mise_arch=x64; \
             mise_sha=144e9d71401f86e975375a1b466e8ee419f2e0c3f7a5d5d217e436545e1cc624 ;; \
      arm64) mise_arch=arm64; \
             mise_sha=6a229559d0f862ab0d336bea6878fe969b4833c3ee334506fb1c9b20c65365c6 ;; \
    esac; \
    curl -fsSLo /usr/local/bin/mise \
      "https://github.com/jdx/mise/releases/download/v${MISE_VERSION}/mise-v${MISE_VERSION}-linux-${mise_arch}"; \
    echo "${mise_sha}  /usr/local/bin/mise" | sha256sum -c -; \
    chmod 0755 /usr/local/bin/mise; \
    printf '%s\n' 'eval "$(mise activate bash)"' > /etc/profile.d/mise.sh

# The project's editor is VS Code itself (D-171): code-server, pinned and
# checked, started on demand on the project's loopback, behind felis.
ARG CODE_SERVER_VERSION=4.149.0
RUN set -eux; \
    case "$TARGETARCH" in \
      amd64) cs_arch=amd64; \
             cs_sha=2a6afc1696d11214b03ac6114e7a46e87d6454efb022f9d5bee4d1fd10e510c1 ;; \
      arm64) cs_arch=arm64; \
             cs_sha=f9b22c68c3a6a4ecacd06ff6ad800f2913af33c6c87dfa5715f0b54fedbc7067 ;; \
    esac; \
    cs_tar="code-server-${CODE_SERVER_VERSION}-linux-${cs_arch}.tar.gz"; \
    curl -fsSLO "https://github.com/coder/code-server/releases/download/v${CODE_SERVER_VERSION}/${cs_tar}"; \
    echo "${cs_sha}  ${cs_tar}" | sha256sum -c -; \
    mkdir -p /opt/code-server; \
    tar -xzf "${cs_tar}" -C /opt/code-server --strip-components=1 --no-same-owner; \
    rm "${cs_tar}"; \
    ln -s /opt/code-server/bin/code-server /usr/local/bin/code-server

# Git asks felis for a credential, and a human allows each use (D-154): the
# helper talks to a relay that the spawner runs in the container, through a
# socket in /run/felis.
COPY felis/git-credential.mjs felis/git-bridge.mjs /usr/local/lib/felis/
RUN mkdir -p /run/felis \
 && chown dev:dev /run/felis \
 && git config --system credential.helper \
      '/usr/local/bin/node /usr/local/lib/felis/git-credential.mjs' \
 && git config --system credential.useHttpPath true

# Every command, a login shell or not (agents' tools), finds the tools mise
# installed; the project's own mise file is trusted without a question.
ENV PATH=/home/dev/.local/share/mise/shims:$PATH \
    MISE_TRUSTED_CONFIG_PATHS=/workspace \
    MISE_YES=1

USER dev
WORKDIR /workspace

CMD ["sleep", "infinity"]
