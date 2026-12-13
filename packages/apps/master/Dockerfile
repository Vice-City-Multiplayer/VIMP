FROM node:24-slim

RUN npm install -g pnpm@10

WORKDIR /opt/vmp

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/contracts/package.json packages/shared/contracts/
COPY packages/shared/udp/package.json packages/shared/udp/
COPY packages/apps/server/package.json packages/apps/server/
COPY packages/apps/master/package.json packages/apps/master/
COPY packages/apps/launcher/package.json packages/apps/launcher/
COPY packages/apps/web/package.json packages/apps/web/
COPY packages/apps/mod/package.json packages/apps/mod/

RUN pnpm install --frozen-lockfile --filter @vodka-mp/master...

COPY packages/shared/contracts packages/shared/contracts
COPY packages/shared/udp packages/shared/udp
COPY packages/apps/server packages/apps/server
COPY packages/apps/master packages/apps/master

WORKDIR /opt/vmp/packages/apps/master

RUN pnpm build

RUN groupadd -g 10001 app && useradd -u 10001 -g app -m app \
    && chown -R 10001:10001 /opt/vmp/packages/apps/master /home/app
USER 10001:10001

ENV PORT=7787 \
    DATABASE_URL=sqlite::memory: \
    LOG_LEVEL=info \
    LOG_PRETTY=false

EXPOSE 7787

CMD ["node", "dist/server.js"]
