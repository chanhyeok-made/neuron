neuron은 원칙·규칙(의도)을 원천 한 곳에 두고, 저장소마다 에이전트의 지시 글·훅·검사를 그 원천에서 세우는 틀이에요. 키도 계정도 없이 내 기계의 폴더 하나(파일 원천)로 시작할 수 있어요.

이 글은 받은 트리만으로 첫 세션까지 가는 길이에요. 이 길은 시험이 글자째 따라 돌아요. 우리 층을 뺀 트리를 꺼내 키 없이 돌리고, 그동안 맺은 연결을 셉니다.

## 무엇이 나가나

**싱크를 주지 않으면 세션 내용은 나가지 않고, 네트워크는 당신이 준 자리에만 닿는다.**

싱크는 재기를 받는 곳이에요. 조직 값의 `metrics`(`host`·`key`)나, 재기 어댑터가 읽는 환경 변수(그 어댑터의 `env` 칸이 이름을 정해요)로 줘요. 주지 않으면 세션 사건을 쌓지도 보내지도 않아요. 싱크 말고 네트워크에 닿는 곳은 아래 다섯이고, 모두 받은 사람이 준 자리예요. neuron을 만든 쪽에게 가는 것은 하나도 없어요.

- 조직 값에 `registry`를 주면, 명령마다 `npm exec`로 그 레지스트리에서 neuron 꾸러미를 받아요. `registry`가 없으면 받지 않고 `NEURON_PACKAGE_DIR`로 준 폴더를 써요.
- neuron이 `node_modules`에 깔린 저장소에서는 세션을 열 때마다 `git fetch`로 그 저장소 자신의 origin을 봐요. 깔린 neuron이 origin의 것보다 뒤졌는지 보려는 것이에요.
- 선언한 원천이 원격 원천이면 그 원천으로 가요. 파일 원천은 네트워크에 닿지 않아요.
- 조직 값에 `phone`을 주고 띄우는 쪽이 그 전화망의 환경 변수를 주면, 세션을 끝낼 때 사람 글을 보는 훅이 그 전화망에서 대화를 읽어요.
- Codex의 사용자 층 훅을 믿기로 기록할 때 `codex app-server`를 띄워요. 그 안의 네트워크는 재지 않았다.

## 키 없이 첫 세션까지

필요한 것은 Node 22 이상과 git이에요. 가장 짧은 길은 공개 npm에서 바로 부르는 명령 하나예요(받기·설치 없이). 세울 저장소 폴더에서 불러요. `<꾸러미>`는 이 트리를 공개 npm에 게시한 이름이에요(`@<범위>/<제품>` 꼴).

```sh
npx <꾸러미> start acme
```

`start`가 하는 일은 셋이에요.
- **집(원천):** 원칙·규칙·메모리가 놓일 곳을 `~/.neuron/acme/home`(내 기계의 폴더, 파일 원천)에 세워요. Notion에 두려면 `--notion <쪽 주소>`를 주고 `NEURON_NOTION_KEY`에 그 쪽에 더한 연결의 토큰을 둬요.
- **조직 값 파일:** `~/.neuron/acme/org.json`을 써요(아래 「조직 값」). 다시 부르면 이 파일의 집을 그대로 써요.
- **프로젝트:** 지금 폴더가 저장소(`.git`)면 거기에, 아니면 `~/.neuron/acme/work`에 지시 글·훅·의도 사본을 세우고 **프로젝트 id**를 알려요.

끝에 나온 `확인:` 줄대로 `node .neuron/agent.mjs boot`가 `## 프로젝트 메모리`로 시작하는 글을 내면 이은 거예요. 이제 그 폴더에서 Claude Code나 Codex를 열면 같은 글과 훅이 저절로 실려요.

### 받은 트리로(네트워크 없이)

이 트리를 받아 설치한 폴더를 `NEURON_PACKAGE_DIR`로 주면 같은 명령이 네트워크 없이 돌아요(조직 값에 레지스트리를 넣지 않고 그 폴더를 써요).

```sh
git clone <이 저장소 주소> dna
(cd dna && npm ci)
export NEURON_PACKAGE_DIR="$PWD/dna"
```

아래 길은 `NEURON_PACKAGE_DIR`가 받은 폴더(절대 경로)를 가리키는 셸에서 차례로 돌려요.

<!-- 따라 하기 시험: 시작 -->
```sh
# 1. 세울 저장소
mkdir -p acme/app && cd acme/app && git init -q

# 2. 집(~/.neuron/acme)·조직 값 파일·이 저장소의 프로젝트를 한 명령으로
node "$NEURON_PACKAGE_DIR/bin/neuron.mjs" start acme

# 3. 첫 세션: 하네스가 세션을 열 때 부르는 시작 훅을 손으로 돌려 세션에 실릴 글을 봐요
node .neuron/agent.mjs boot
```
<!-- 따라 하기 시험: 끝 -->

세션을 띄우는 쪽(세션 생성기)이 세션 설정(`NEURON_SESSION_CONFIG`)을 주면, `start`가 낸 `프로젝트 id: …` 줄의 값을 `projectId`로 주고 조직 값 파일 경로를 `NEURON_ORG`로 줘요. 파일 원천처럼 키가 없는 원천은 이 값으로만 프로젝트를 골라요. `start --json`은 같은 값을 JSON 한 줄(`org`·`source`·`project.dir`·`project.id`)로 내요.

**나눠 세우기:** `start`는 `home new <이름> --source '<원천 선언 JSON>' --json`(집), 그 답의 `home`을 넣은 조직 값 파일, `NEURON_ORG=<파일> init`(프로젝트)을 잇기만 해요. 집을 다른 원천에 세우거나 조직 값을 손으로 짜려면 이 셋을 따로 불러요.

**neuron 조직으로 옮기기:** `start`로 세운 자리는 같은 id 그대로 neuron 조직에 들여요. 파일 집과 프로젝트 id는 그대로 두니 언제든 돌아갈 수 있어요.

1. 사람: neuron 웹에 로그인해 조직을 만들고, 자리에 줄 열쇠를 받아요.
2. 조직 값 파일에 `neuron.url`·`neuron.aud`를 넣고, 열쇠를 환경 변수(예: `NK`)에 둬요.
3. `node .neuron/neuron.mjs render sync --key-env NK`로 원천(전역 원칙·규칙·메모리·제보·바뀐 기록)을 같은 id로 들여요. 다시 돌려도 바뀐 것만 써요.
4. `node .neuron/neuron.mjs render diff --key-env NK`가 "다름 0, 지금만 0, neuron만 0"이면 두 길이 같아요.
   도구 묶음 훅(꾸러미가 올린 `hook` 항목)은 사람이 처음 켜기를 허락해야 그려요: 조직 주인에게 항목 id를 담아 허락을 부탁하고, 받은 허락을 `node .neuron/neuron.mjs render approve <항목 id…> --approval <대화 id>#<차례> --key-env NK`로 적어요.
5. 그 뒤로 세션의 `prepare`는 확인표가 있으면 문서를 neuron에서만 읽어요(기기 사본을 지나요: neuron이 잠깐 막히면 지난 사본으로 열고, 사본이 없으면 분명히 실패해요).

## 조직 값

조직 값은 neuron이 어느 조직으로 도는지 정하는 JSON 파일이에요. `NEURON_ORG`에 그 파일의 경로(또는 JSON 글)를 주고, `init`이 저장소의 `.neuron/org.json`에 사본을 남겨요. 사본이 생긴 뒤에는 `NEURON_ORG` 없이도 그 조직으로 돌아요.

- 꼭 있어야 하는 칸은 셋이에요: `name`(조직 이름), `people`(`approver` 허락하는 사람, `coordinator` 조정), `home`(`home new`의 답).
- 나머지 칸(`registry`, `repo`, `app`, `ways`, `phone`, `metrics`, `standIn`, `macDesk`, `harnesses`)은 쓸 때만 둬요. 칸의 모양은 `src/contracts/org-shape.ts`가 한 곳이에요. 틀리면 neuron이 어디서 온 값의 어느 칸인지 짚어 멈춰요.
- 조직 값을 아직 주지 않았으면 `home new`만 돌고, 다른 명령은 조직 값을 달라고 멈춰요.
- 집을 neuron 조직에 세울 때는 `home` 칸을 칸째 뺀 초안(`name`·`people`·`neuron`의 `url`·`aud`·`org`)을 `NEURON_ORG`로 줘요. 초안으로도 `home new`만 돌아요(자세한 것은 저장소 README의 "dna 집 세우기").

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
