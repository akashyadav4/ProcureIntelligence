# Production image of the frontend (Next.js standalone output). The backend address is not built in: set PROCINTEL_API_URL and
# PROCINTEL_MONITORING_TOKEN when the container starts (see .env.example); with neither set the app uses the hosted demo backend.
ARG NODE_IMAGE=node:24-alpine

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM ${NODE_IMAGE} AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
# the James demo account keeps its SQLite file here (PRISM_DEMO_DB_PATH); mount a volume to keep it
RUN mkdir -p /app/.prism && chown node:node /app/.prism
USER node
EXPOSE 3000
CMD ["node", "server.js"]
