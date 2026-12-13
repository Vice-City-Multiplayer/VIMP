FROM node:24-slim

RUN npm install -g pnpm@10

WORKDIR /opt/vmp

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/contracts/package.json packages/shared/contracts/
COPY packages/shared/udp/package.json packages/shared/udp/
COPY packages/opt/vmps/server/package.json packages/opt/vmps/server/
COPY packages/opt/vmps/master/package.json packages/opt/vmps/master/
COPY packages/opt/vmps/launcher/package.json packages/opt/vmps/launcher/
COPY packages/opt/vmps/web/package.json packages/opt/vmps/web/
COPY packages/opt/vmps/mod/package.json packages/opt/vmps/mod/

RUN pnpm install --frozen-lockfile --filter @vodka-mp/master...

COPY packages/shared/contracts packages/shared/contracts
COPY packages/shared/udp packages/shared/udp
COPY packages/opt/vmps/server packages/opt/vmps/server
COPY packages/opt/vmps/master packages/opt/vmps/master

WORKDIR /opt/vmp/packages/opt/vmps/master

RUN pnpm build

RUN groupadd -g 10001 app && useradd -u 10001 -g app -m app \
    && chown -R 10001:10001 /opt/vmp/packages/opt/vmps/master /home/opt/vmp
USER 10001:10001

ENV PORT=7787 \
    DATABASE_URL=sqlite::memory: \
    LOG_LEVEL=info \
    LOG_PRETTY=false

EXPOSE 7787

CMD ["node", "dist/server.js"]
