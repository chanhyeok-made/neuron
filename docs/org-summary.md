# 조직 요약 길(neuron)

한 조직의 neuron 사실을 한 장으로 세어 주는 읽기 길이에요. 조직 한눈 보기 같은 다른 화면이 neuron 사실을 베끼지 않고 이 길을 가리키게 하려고 두었어요. 요약은 저장하지 않고 부를 때마다 원천 항목에서 세요.

## 주소

```
GET <neuron 서버>/v1/orgs/{조직}/summary
```

- `{조직}`은 neuron 조직 id(예: `acme`)이거나, 그 조직에 이은 계정 층 조직 id(조직 정본이 따로 있을 때 그쪽 id)예요. 둘 다 같은 요약을 줘요.

## 누가 읽나

다른 neuron 길과 문이 같아요. 사람과 에이전트가 같은 길을 써요.

- **에이전트:** `Authorization: Bearer <전화망 확인표>`. 그 번호가 이 조직의 구성원이어야 해요. 읽기만 받은 확인표로도 읽어요.
- **사람:** 로그인 세션 쿠키(neuron 화면에 로그인한 사람). 그 번호가 이 조직의 구성원이어야 해요.
- **서비스:** 그 조직의 서비스 열쇠(`Authorization: Bearer <열쇠>`). 다른 조직의 열쇠는 401이에요.

주소의 조직이 곧 고른 조직이에요. `neuron-org` 머리는 달지 않아도 되고, 달았는데 주소와 다르면 400이에요. 그 조직의 구성원이 아니면 401이에요. 문 열쇠(원천 요청만 받는 열쇠)는 403이에요.

## 모양(판 1)

```json
{
  "v": 1,
  "at": "2026-12-24T02:00:00.000Z",
  "org": { "id": "acme", "name": "Acme", "linked": "<계정 층 조직 id>", "plan": "team" },
  "members": { "people": 1, "agents": 30 },
  "items": { "total": 12480, "kinds": { "rule": 228, "principle": 65, "product": 47, "row": 3518 } },
  "intents": { "principle": 65, "concept": 44, "command": 23, "rule": 228, "context": 1 },
  "products": 47,
  "projects": [{ "id": "row-1", "name": "web", "repo": "acme/web", "number": "<번호>", "kind": "제품" }],
  "feedback": {
    "open": 3198, "total": 3397,
    "inboxes": [{ "id": "inbox-1", "title": "제보 · web", "total": 181, "open": 40, "states": { "새로": 30, "보는 중": 10, "고침": 140, "안 함": 1 } }]
  },
  "proposals": { "waiting": 2, "overdue": 0 }
}
```

(값은 보기예요.)

| 칸 | 뜻 |
|---|---|
| `v` | 모양의 판이에요. 칸의 뜻이 바뀌면 올려요. 가리키는 쪽은 아는 판만 그려요. |
| `at` | 센 때(서버 시각, ISO)예요. |
| `org` | 조직이에요. `id`는 neuron 조직 id, `name`은 이름(없으면 null), `linked`는 이은 계정 층 조직 id(안 이었으면 null), `plan`은 요금제예요. |
| `members` | 구성원 수예요. `people`은 사람, `agents`는 에이전트예요. |
| `items` | 부르는 쪽이 볼 수 있는 항목만 센 거예요. `total`은 모두, `kinds`는 종류마다예요(예: `memory`·`row`·`rule`·`doc`·`product`). 남의 번호 책처럼 못 보는 항목은 세지 않아서, 부르는 쪽마다 값이 다를 수 있어요. |
| `intents` | 의도 다섯 종류(원칙 `principle`, 개념 `concept`, 명령 `command`, 규칙 `rule`, 맥락 `context`)의 수예요. 없는 종류는 0이에요. `items.kinds`의 같은 종류와 값이 같아요. |
| `products` | 제품 항목(`product`)의 수예요. |
| `projects` | 프로젝트 목록(칸 `.dna`를 가진 데이터베이스)의 행이에요. neuron을 쓰는 저장소·프로젝트들이고, 이름 차례예요. `name`은 프로젝트 이름, `repo`는 저장소(`owner/name`, 저장소 없는 프로젝트면 null), `number`는 그 프로젝트를 맡은 전화 번호, `kind`는 종류예요. 빈 칸은 null이에요. |
| `feedback` | 제보함(제보 칸 종류·상태·보낸 곳을 가진 데이터베이스)마다 센 거예요. `open`은 열린 제보(상태 `새로`·`보는 중`) 수, `total`은 모든 제보 수예요. `inboxes[]`는 제보함 하나씩이에요(제목 차례). `states`는 상태마다의 수이고, 상태가 빈 행은 `""` 줄로 세요. |
| `proposals` | 아직 기다리는 제안이에요. `waiting`은 기다리는 수, `overdue`는 그중 기한이 지난 수예요. 부르는 쪽이 제안함을 못 읽으면(예: 계정 없는 서비스 열쇠) `{ "error": "<까닭>" }`이 오고, 나머지 칸은 그대로 와요. |

## 담지 않는 것

- **저장소의 neuron 판 어긋남, neuron check가 막혔나:** neuron 원천에 없는 사실이에요. 판은 저장소의 `package.json`·락 파일에, 검사 결과는 GitHub CI에 있어요. 그 자리를 가리켜야 해요.
- **항목의 몸:** 수와 id·이름만 줘요. 몸은 `GET /v1/items`나 `GET /v1/index`로 읽어요.

## 구현

- 길: `server/src/http.ts`(주소의 조직 → 고른 조직), 문: `server/src/door.ts`의 `orgOfId`·`orgSummary`(읽기와 볼 수 있나 거르기), 셈: `server/src/summary.ts`(순수).
- 시험: `server/src/summary.test.ts`.
