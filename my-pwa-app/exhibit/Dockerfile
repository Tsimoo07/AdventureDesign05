# Build context: my-pwa-app
FROM node:24-bookworm-slim AS web
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY src ./src
COPY public ./public
COPY api ./api
COPY server ./server
COPY *.json *.ts index.html ./
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app/exhibit
COPY exhibit/package*.json ./
RUN npm ci --omit=dev && mkdir data && chown node:node data
COPY exhibit/*.mjs exhibit/receivers.json ./
COPY --from=web /app/dist /app/dist
USER node
ENV PORT=4180
EXPOSE 4180
CMD ["node","server.mjs"]
