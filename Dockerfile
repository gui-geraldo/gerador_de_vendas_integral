FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production ESTADO_DIR=/app/vivo

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY web ./web
COPY data/seed.json ./data/seed.json

# Pasta do que muda na demo (volume). Tudo roda como usuário sem privilégio.
RUN mkdir -p /app/vivo && chown node:node /app/vivo
USER node

EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", "src/main.ts"]
