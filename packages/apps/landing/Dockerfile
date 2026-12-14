FROM node:24-slim AS build

RUN npm install -g pnpm@10

WORKDIR /opt/vimp

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/apps/landing/package.json packages/apps/landing/

RUN pnpm install --frozen-lockfile --filter @vimp/landing

COPY packages/apps/landing packages/apps/landing

WORKDIR /opt/vimp/packages/apps/landing

RUN pnpm build

FROM nginxinc/nginx-unprivileged:1.27-alpine

COPY packages/apps/landing/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /opt/vimp/packages/apps/landing/dist /usr/share/nginx/html

EXPOSE 8080
