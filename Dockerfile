# neuron 서버 이미지: server/src를 한 파일로 묶어(npm run build:server) 마이그레이션 SQL과 함께 싣는다.
# 일은 인자로 고른다: `node server/dist/main.js migrate`(표 주인 DATABASE_URL), `node server/dist/main.js serve`(앱 역할 DATABASE_URL, PORT 기본 8080)
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
# 묶기에 쓰는 것만 있으면 된다: 설치 스크립트(내장 Postgres 바이너리 등)는 돌리지 않는다
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY server ./server
# 서버는 메모리 색인 같은 순수 계약을 꾸러미와 같은 코드로 쓴다(그리는 함수는 하나, principle:code.one-implementation)
COPY src/contracts ./src/contracts
RUN npm run -s build:server

FROM node:22-alpine
ARG GIT_COMMIT=unknown
ENV NODE_ENV=production NEURON_COMMIT=$GIT_COMMIT
WORKDIR /app
COPY --from=build /src/server/dist ./server/dist
COPY server/migrations ./server/migrations
USER node
EXPOSE 8080
CMD ["node", "server/dist/main.js", "serve"]
