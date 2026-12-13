FROM node:24-slim

RUN npm install -g pnpm@10

WORKDIR /opt/vimp

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/apps/docs packages/apps/docs

RUN pnpm install --frozen-lockfile --filter @vimp/docs

WORKDIR /opt/vimp/packages/apps/docs

RUN pnpm build

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

EXPOSE 3000

CMD ["pnpm", "start"]
