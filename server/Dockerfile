# Development image: nodemon + bind mount for fast iteration.
# The production, multi-stage version is Dockerfile.prod.
#
# Debian-based (node:22-slim), not Alpine: onnxruntime-node (used for local
# embeddings) ships a glibc-linked native binary that cannot load on
# Alpine's musl libc.
FROM node:22-slim

WORKDIR /usr/src/app

# Only package.json is copied (not the lockfile) so npm resolves native
# packages (sharp, onnxruntime-node, @napi-rs/canvas) for the Linux x64
# glibc target of this image instead of whatever platform generated the
# lockfile (e.g. Windows). The cache clean avoids reusing a stale prebuilt
# binary from an earlier build.
COPY package.json ./
RUN npm cache clean --force && npm install --os=linux --cpu=x64 --libc=glibc

# docker-compose.dev.yml bind-mounts the source over this; the COPY just
# keeps the image runnable on its own.
COPY . .

EXPOSE 8000

CMD ["npm", "run", "dev"]
