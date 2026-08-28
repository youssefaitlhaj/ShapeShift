# Production image for the ShapeShift API.
#
# Built from the repository root so the pnpm workspace and lockfile are in
# context:  docker build -f apps/api/Dockerfile .
#
# Node 24 runs the TypeScript sources directly via --experimental-strip-types,
# the same way the dev container does, so there is no build output to keep in
# step with what runs locally.
FROM node:24-bookworm-slim

# OpenSSL is required by Prisma's query engine; the slim image omits it.
RUN apt-get update && apt-get install -y --no-install-recommends \
        openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ARG PNPM_VERSION=11.21.0
RUN npm install -g "pnpm@${PNPM_VERSION}" && npm cache clean --force

WORKDIR /app

# The whole workspace is copied before installing because the api package's
# postinstall runs `prisma generate`, which needs the schema already in place.
COPY . .

# Only the API and its dependencies -- the web app has no business in this image.
RUN pnpm install --frozen-lockfile --filter @shapeshift/api...

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

USER node

# Migrations run at start rather than at build: the database is not reachable
# while the image is being built, and a fresh deploy must not serve traffic
# against a schema that has not been applied yet.
#
# The binaries are invoked directly rather than through `pnpm exec`. Before
# running anything, pnpm verifies that node_modules matches the lockfile -- and
# because this image installs a deliberately partial tree (`--filter
# @shapeshift/api...`, no web app), that check decides the workspace is stale
# and tries to run `pnpm install` at container start. In a read-only, offline
# runtime that fails, and the container exits before the server ever starts.
CMD ["sh", "-c", "apps/api/node_modules/.bin/prisma migrate deploy --schema apps/api/prisma/schema.prisma && node --experimental-strip-types apps/api/src/server.ts"]
