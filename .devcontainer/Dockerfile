# Development image for ShapeShift.
#
# Everything needed to work on this project lives here, so a new machine needs only
# Docker installed -- no Node, no pnpm, no Postgres, no Claude Code on the host.
#
# Node 24 (LTS) rather than 25+: corepack was removed from later Node
# distributions, and pinning an explicit pnpm version keeps builds reproducible.
FROM node:24-bookworm

ARG PNPM_VERSION=11.21.0

# ripgrep and less are here because Claude Code uses them for search and paging;
# postgresql-client gives you psql against the db service.
RUN apt-get update && apt-get install -y --no-install-recommends \
        git \
        curl \
        ca-certificates \
        postgresql-client \
        ripgrep \
        less \
        procps \
    && rm -rf /var/lib/apt/lists/*

# Claude Code itself is baked in; credentials are NOT -- you log in at runtime and
# the session persists in the claude-config volume. That keeps the image free of
# secrets and lets a different account use the same image on another laptop.
RUN npm install -g "pnpm@${PNPM_VERSION}" @anthropic-ai/claude-code \
    && npm cache clean --force

# Named volumes inherit ownership from the image path they cover. Creating these
# directories as node:node up front is what stops Docker from mounting them
# root-owned, which would make `pnpm install` fail with EACCES.
RUN mkdir -p \
        /workspace/node_modules \
        /workspace/packages/core/node_modules \
        /workspace/apps/api/node_modules \
        /workspace/apps/web/node_modules \
        /workspace/.pnpm-store \
        /home/node/.claude \
        /commandhistory \
    && chown -R node:node /workspace /home/node /commandhistory

USER node
WORKDIR /workspace

# Share one pnpm content-addressable store across installs so rebuilds are fast.
#
# The store sits at /workspace/.pnpm-store rather than under $HOME on purpose:
# pnpm insists the store share a filesystem with node_modules so it can hardlink,
# and silently relocates a home-directory store next to the workspace. Left alone
# it would land in the bind mount and write tens of MB of Linux packages back onto
# the host repo. Naming the path here lets docker-compose cover it with a volume.
RUN printf 'store-dir=/workspace/.pnpm-store\n' > /home/node/.npmrc

# The bind-mounted repo is owned by the host user, whose UID may not match the
# container's `node` (1000). Without this, git refuses to operate on /workspace
# with a "dubious ownership" error on many Linux hosts.
RUN git config --global --add safe.directory /workspace

# Keep shell history across container rebuilds.
ENV HISTFILE=/commandhistory/.bash_history
ENV PNPM_HOME=/home/node/.local/share/pnpm
ENV PATH=$PNPM_HOME:$PATH

# The container is a long-running workspace, not a one-shot process.
CMD ["sleep", "infinity"]
