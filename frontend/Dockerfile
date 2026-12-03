FROM node:22-bookworm-slim AS build
WORKDIR /srv/officetemp/frontend
ENV NEXT_TELEMETRY_DISABLED=1 API_PROXY_TARGET=http://api:8000 NEXT_STANDALONE=1
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && node scripts/check-public-pages.mjs

FROM node:22-bookworm-slim
WORKDIR /srv/officetemp/frontend
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 API_PROXY_TARGET=http://api:8000
COPY --from=build --chown=node:node /srv/officetemp/frontend/.next/standalone ./
COPY --from=build --chown=node:node /srv/officetemp/frontend/.next/static ./.next/static
COPY --from=build --chown=node:node /srv/officetemp/frontend/public ./public
USER node
CMD ["node", "server.js"]
