FROM node:22-alpine
RUN apk add --no-cache font-liberation
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY config ./config
COPY slack ./slack
COPY src ./src
RUN npm run build

ENV CORPO_DB_PATH=/data/corpo.sqlite
ENV NODE_ENV=production
VOLUME ["/data"]

ENTRYPOINT ["node", "dist/cli.js"]
CMD ["mcp", "--http", "8787", "--host", "0.0.0.0"]
