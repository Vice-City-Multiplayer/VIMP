FROM node:24-slim AS build

RUN npm install -g pnpm@10

WORKDIR /opt/sixm

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/apps/landing/package.json packages/apps/landing/

RUN pnpm install --frozen-lockfile --filter @sixm/landing

COPY packages/apps/landing packages/apps/landing

WORKDIR /opt/sixm/packages/apps/landing

RUN pnpm build

FROM nginxinc/nginx-unprivileged:1.27-alpine

COPY packages/apps/landing/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /opt/sixm/packages/apps/landing/dist /usr/share/nginx/html

EXPOSE 8080
