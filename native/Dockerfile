FROM node:24-bookworm-slim AS base
WORKDIR /srv/native
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund
COPY admission.mjs media.mjs group.mjs bridge.mjs serve.mjs ./
FROM base AS lab
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY smoke.mjs exercise-stdio.mjs ./
USER node
CMD ["node", "exercise-stdio.mjs"]
FROM base AS gateway
USER node
CMD ["node", "serve.mjs"]
