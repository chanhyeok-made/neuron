dna는 원칙·규칙(의도)을 원천 한 곳에 두고, 저장소마다 에이전트의 지시 글·훅·검사를 그 원천에서 세우는 틀이에요. 키도 계정도 없이 내 기계의 폴더 하나(파일 원천)로 시작할 수 있어요.

이 글은 받은 트리만으로 첫 세션까지 가는 길이에요. 이 길은 시험이 글자째 따라 돌아요. 우리 층을 뺀 트리를 꺼내 키 없이 돌리고, 그동안 맺은 연결을 셉니다.

## 무엇이 나가나

**싱크를 주지 않으면 세션 내용은 나가지 않고, 네트워크는 당신이 준 자리에만 닿는다.**

싱크는 재기를 받는 곳이에요. 조직 값의 `metrics`(`host`·`key`)나, 재기 어댑터가 읽는 환경 변수(그 어댑터의 `env` 칸이 이름을 정해요)로 줘요. 주지 않으면 세션 사건을 쌓지도 보내지도 않아요. 싱크 말고 네트워크에 닿는 곳은 아래 다섯이고, 모두 받은 사람이 준 자리예요. dna를 만든 쪽에게 가는 것은 하나도 없어요.

- 조직 값에 `registry`를 주면, 명령마다 `npm exec`로 그 레지스트리에서 dna 꾸러미를 받아요. `registry`가 없으면 받지 않고 `DNA_PACKAGE_DIR`로 준 폴더를 써요.
- dna가 `node_modules`에 깔린 저장소에서는 세션을 열 때마다 `git fetch`로 그 저장소 자신의 origin을 봐요. 깔린 dna가 origin의 것보다 뒤졌는지 보려는 것이에요.
- 선언한 원천이 원격 원천이면 그 원천으로 가요. 파일 원천은 네트워크에 닿지 않아요.
- 조직 값에 `phone`을 주고 띄우는 쪽이 그 전화망의 환경 변수를 주면, 세션을 끝낼 때 사람 글을 보는 훅이 그 전화망에서 대화를 읽어요.
- Codex의 사용자 층 훅을 믿기로 기록할 때 `codex app-server`를 띄워요. 그 안의 네트워크는 재지 않았다.

## 키 없이 첫 세션까지

필요한 것은 Node 22 이상과 git이에요. 먼저 이 트리를 받아 설치해요.

```sh
git clone <이 저장소 주소> dna
(cd dna && npm ci)
export DNA_PACKAGE_DIR="$PWD/dna"
```

아래 길은 `DNA_PACKAGE_DIR`가 받은 폴더(절대 경로)를 가리키는 셸에서 차례로 돌려요.

<!-- 따라 하기 시험: 시작 -->
```sh
# 1. dna 집: 원칙·규칙·메모리가 놓일 원천이에요. 여기서는 내 기계의 폴더(파일 원천)예요
mkdir -p acme && cd acme
node "$DNA_PACKAGE_DIR/bin/neuron.mjs" home new acme --source "{\"kind\":\"file\",\"origin\":\"$PWD/home\"}" --json > home.json

# 2. 조직 값 파일: 답의 home에 이름과 사람(허락하는 사람·조정)을 붙여요
node -e 'const fs = require("fs"); const { home } = JSON.parse(fs.readFileSync("home.json", "utf8")); fs.writeFileSync("org.json", JSON.stringify({ name: "acme", people: { approver: "나", coordinator: "나" }, home }, null, 2))'
export DNA_ORG="$PWD/org.json"

# 3. 프로젝트: 저장소 하나에 dna를 세워요(지시 글·훅·의도 사본)
mkdir app && cd app && git init -q
node "$DNA_PACKAGE_DIR/bin/neuron.mjs" init

# 4. 첫 세션: 하네스가 세션을 열 때 부르는 시작 훅을 손으로 돌려 세션에 실릴 글을 봐요
node .neuron/agent.mjs boot
```
<!-- 따라 하기 시험: 끝 -->

`boot`가 `## 프로젝트 메모리`로 시작하는 글을 내면 첫 세션까지 선 거예요. 이제 이 폴더에서 Claude Code나 Codex를 열면 같은 글과 훅이 저절로 실려요.

세션을 띄우는 쪽(세션 생성기)이 세션 설정(`DNA_SESSION_CONFIG`)을 주면, `init`이 낸 `프로젝트 id: …` 줄의 값을 `projectId`로 줘요. 파일 원천처럼 키가 없는 원천은 이 값으로만 프로젝트를 골라요.

## 조직 값

조직 값은 dna가 어느 조직으로 도는지 정하는 JSON 파일이에요. `DNA_ORG`에 그 파일의 경로(또는 JSON 글)를 주고, `init`이 저장소의 `.neuron/org.json`에 사본을 남겨요. 사본이 생긴 뒤에는 `DNA_ORG` 없이도 그 조직으로 돌아요.

- 꼭 있어야 하는 칸은 셋이에요: `name`(조직 이름), `people`(`approver` 허락하는 사람, `coordinator` 조정), `home`(`home new`의 답).
- 나머지 칸(`registry`, `repo`, `app`, `ways`, `phone`, `metrics`, `standIn`, `harnesses`)은 쓸 때만 둬요. 칸의 모양은 `src/contracts/org-shape.ts`가 한 곳이에요. 틀리면 dna가 어디서 온 값의 어느 칸인지 짚어 멈춰요.
- 조직 값을 아직 주지 않았으면 `home new`만 돌고, 다른 명령은 조직 값을 달라고 멈춰요.

## 어느 문으로 도나

명령과 선언 파일은 층 표(`src/<층>/frame.json`)의 `door` 칸이 고른 문으로 돌아요. 이 트리처럼 층 표가 하나도 없으면 보기 문(`src/example`)으로 돌아요. 층 표가 있는데 읽지 못하거나 문이 깨졌으면 보기 문으로 가지 않고 멈춰요. `selftest`의 첫 줄과 조직 값을 달라고 멈추는 글에 `dna 문:` 한 줄이 나와요.

## 더 읽을 글

- [틀·끼울 자리·우리 층의 선](framework-line.md)
- [틀의 문](frame-door.md)
- [원천 어댑터](source-adapter.md)
- [하네스 어댑터](harness-adapter.md)
- [원천 검증한 검사 자리 목록](places-resolve.md)
- [선언 칸](config-reference.md)
- [검사 바닥](floor.md)
