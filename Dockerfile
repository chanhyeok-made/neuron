# neuron 서버 이미지: server/src를 한 파일로 묶어(npm run build:server) 마이그레이션 SQL과 함께 싣는다.
# 일은 인자로 고른다: `node server/dist/main.js migrate`(표 주인 DATABASE_URL), `node server/dist/main.js serve`(앱 역할 DATABASE_URL, PORT 기본 8080)
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
# 묶기에 쓰는 것만 있으면 된다: 설치 스크립트(내장 Postgres 바이너리 등)는 돌리지 않는다
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY server ./server
# 서버는 메모리 색인 같은 순수 계약과 그리기(compose·모듈·문이 고른 입구)를 꾸러미와 같은 코드로 쓴다(그리는 함수는 하나, principle:code.one-implementation).
# 그리기 쪽(입구·compose·모듈)은 묶지 않는다: 실행 때 bin/load.mjs로 원본을 읽는다(server/scripts/build.ts)
COPY src ./src
COPY bin ./bin
COPY intents ./intents
COPY skills ./skills
COPY docs ./docs
COPY LICENSE NOTICE ./
RUN npm run -s build:server && npm run -s build:web

FROM node:22-alpine
ARG GIT_COMMIT=unknown
ENV NODE_ENV=production NEURON_COMMIT=$GIT_COMMIT
WORKDIR /app
# 그리기 쪽 원본(.ts)은 묶지 않고 실행 때 bin/load.mjs로 읽는다(자리의 명령과 같은 길이라야 훅 스크립트 글이 같다, server/scripts/build.ts): 꾸러미의 dependencies(tsx)만 깐다
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY --from=build /src/server/dist ./server/dist
COPY server/migrations ./server/migrations
COPY --from=build /src/server/web/index.html /src/server/web/emer.tokens.css ./server/web/
COPY --from=build /src/server/web/dist ./server/web/dist
# 서버 그리기는 꾸러미 파일(판·전역 사본·스킬 선반·복사 파일)을 자기 꾸러미에서 읽는다: 꾸러미가 싣는 파일(package.json의 files)과 같은 것을 둔다
COPY --from=build /src/bin ./bin
COPY --from=build /src/src ./src
COPY --from=build /src/intents ./intents
COPY --from=build /src/skills ./skills
COPY --from=build /src/docs ./docs
COPY --from=build /src/LICENSE /src/NOTICE ./
USER node
EXPOSE 8080
CMD ["node", "server/dist/main.js", "serve"]
