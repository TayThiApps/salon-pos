# syntax=docker/dockerfile:1

# --------------------------------------------------
# BUILD STAGE
# --------------------------------------------------
FROM oven/bun:1.4.5 AS build

WORKDIR /app

# Install dependencies using the committed lockfile.
COPY package.json bun.lock ./

RUN bun install --frozen-lockfile

# Copy application source.
COPY . .

# Public browser configuration, injected at build time.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY

ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL}
ENV VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY}

# Generate a standalone Node.js server.
ENV NITRO_PRESET=node-server

RUN bun run build

# --------------------------------------------------
# RUNTIME STAGE
# --------------------------------------------------
FROM node:22-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

# Copy only the standalone Nitro production output.
COPY --from=build --chown=node:node /app/.output ./.output

# Run without root privileges.
USER node

EXPOSE 3000

CMD ["node", ".output/server/index.mjs"]
