# 조직 안 묶음 길(neuron)

원칙·지침·기억을 이름 붙인 묶음으로 만들고, 에이전트마다 무엇을 어떻게 받을지 고르는 길이에요. 화면(웹, 에이전트 설정 카드)은 이 길만 부르고, 누가 무엇을 할 수 있나는 답의 `can`대로 그려요. 다른 조직에 내는 공개 묶음(`bundle`)과는 다른 것이라 이름이 `pack`이에요.

켠 묶음은 쓰는 버전의 글로 그 에이전트의 세션 지시 글에 실려요. 고른 것은 **다음에 여는 세션부터** 쓰고, 지금 도는 세션은 그대로예요.

## 조직과 출처

- 이 글의 모든 길은 `?org=<조직>`으로 조직을 골라요. neuron 조직 id나, 이은 계정 층 조직 id예요. 비우면(빈 값도 같아요) 든 조직 하나이고, 여러 조직에 든 번호가 고르지 않으면 401이에요.
- 고른 조직으로 들어올 수 없으면 401 `{ error }`예요. 확인표의 `orgs`에 든 조직인데 neuron이 그 조직과 이어지지 않았으면 `code: "no_neuron_org"`가 함께 와요. 확인표에 없는 조직은 이어졌는지를 가르지 않아요(`code` 없음). 이 401은 로그인이 풀렸다는 뜻이 아닐 수 있어요.
- 한 답에는 한 조직의 것만 있어요. 목록 둘(`/v1/packs`, `/v1/agents/packs`)과 알림(`/v1/packs/waiting`)은 어느 조직인지를 `org: { id, linked }`로 적어요(`linked`는 이은 계정 층 조직 id, 잇지 않았으면 null).
- 다른 출처의 화면도 `Authorization: Bearer <전화망 확인표>`로 불러요. 쿠키는 다른 출처에서 쓰지 못해요. 읽기는 `read` 표로 되고 바꾸기는 쓰기 표가 있어야 해요.

## 묶음

| 길 | 답 |
|---|---|
| `GET /v1/packs` | `{ org, can: { make, code, why }, packs: [{ id, line, by, byNumber, version, updatedAt, counts: { principle, guide, memory }, agents, first, canEdit }] }` |
| `GET /v1/packs/items?q=&sort=&tag=&untagged=&after=` | 담을 수 있는 항목만 id 차례로 50개씩 `{ items: [{ id, sort, line, tags: [이름] }], next }`. `next`를 `after`에 넣어 이어 읽어요(끝이면 null) |
| `GET /v1/packs/tags?sort=` | 담을 수 있는 항목의 태그 `{ tags: [{ name, axis, parent, means, count }], none }` |
| `POST /v1/packs` `{ line, items: [id] }` | 201 `{ ok, id, version: 1 }` |
| `GET /v1/packs/<id>` | 목록의 한 줄에 `items: [{ id, sort, line }]`, `versions: [{ version, by, byNumber, at }]`(새것부터) |
| `PUT /v1/packs/<id>` `{ base, line?, items? }` | `{ ok, id, version }`. `base`는 읽은 버전, `items`는 새 목록 전체 |
| `GET /v1/packs/<id>/<버전>?from=<버전>` | `{ id, line, version, at, items: [{ id, kind, sort, line, body }], from, changes }`. `from`을 비우면 바로 앞 버전과 견줘요 |
| `DELETE /v1/packs/<id>` | `{ ok, id }`. 묶음을 치워요. 받는 에이전트가 있거나 기본 묶음이면 409 `pack_in_use` |

- `sort`는 지식의 종류 셋(`principle` 원칙, `guide` 지침, `memory` 기억), `kind`는 항목 본래의 종류예요.
- 태그는 원칙·지침·기억의 「적용 조건」 칸이고, 낱말은 조직의 분류 표가 정해요. 이 길로 태그를 달거나 고치지는 않아요.
- `tag`는 여러 번 적을 수 있고(10개까지) 모두 맞는 것만 와요. 같은 말로 찾아도 되고, 위 낱말로 찾으면 아래 낱말을 단 것도 와요. `untagged=1`은 태그가 없는 것만이고 `tag`와 같이 쓰지 못해요(400). 없는 태그로 찾으면 빈 목록이에요.
- 태그 목록의 `axis`는 `area`(영역), `concern`(관심), null(분류 표에 없는 태그)이에요. `parent`는 위 낱말의 이름, `means`는 뜻이고 없으면 null이에요. `count`는 그 태그 하나로 찾으면 나오는 수라 아래 낱말 몫도 들어 있어요(더해도 전체 수가 아니에요). 분류 표의 낱말은 0개여도 와요. `none`은 태그가 없는 항목 수예요.
- `items[].body`는 늘 객체이고 본문이 든 칸은 `sort`로 갈라요: `memory`는 `body.body`, `principle`과 `guide`는 `body.text`예요. 그 칸이 없거나 비었거나 글이 아니면 본문이 없는 항목이에요(기억은 `line`이 사실 전부인 때가 많아요). `body`의 다른 칸은 neuron 안쪽 것이라 기대지 않아요.
- `changes`는 `{ added, changed, removed }`이고 저마다 `[{ id, sort, line }]`이에요.
- 버전은 든 글이나 담은 목록이 바뀔 때마다 하나씩 저절로 올라요. 이름만 바꾸면 오르지 않아요.
- 만들기는 조직의 글을 고칠 수 있는 구성원, 고치기와 치우기는 만든 이와 조직 주인·관리자가 해요(`canEdit`). **기본 묶음에 든 묶음은 조직 주인(사람)만** 고쳐요: 고른 적이 없는 모든 에이전트에게 가는 글이라서예요(막히면 `not_org_owner`). 묶음에 담긴 글 자체를 고치는 권한은 이 길이 정하지 않아요.
- 치운 묶음은 목록에도, 하나나 버전을 읽는 길에도 없는 묶음과 같아요(읽기 403, 고치기와 켜기는 409 `no_pack`). 되살리는 길은 없어요. 기록은 neuron에 남아요.
- `agents`는 고른 적이 있는 에이전트 가운데 이 묶음을 받는 수이고, `first`는 기본 묶음인가예요(참·거짓).
- 기본 묶음은 기본에서 뺀 뒤에 치워요. 받는 에이전트가 있어도 치우지 못해요: 그 에이전트가 받는 글은 주인만 바꿔요. 주인이 모두 끈 뒤에 치워요.

## 에이전트마다 받는 법

| 길 | 답 |
|---|---|
| `GET /v1/agents/packs` | `{ org, first: { rev, take, packs: [묶음 id], can }, agents: [{ agent, rev, take, waiting, can, packs: [{ id, line, read, used, latest, waiting, skipped, back, counts }] }] }` |
| `PUT /v1/agents/packs` `{ base, packs: [묶음 id] }` | `{ ok, first }`. 기본 묶음 고치기. `base`는 읽은 `first.rev`, `packs`는 새 목록 전체(비우면 기본 묶음 없음) |
| `GET /v1/packs/waiting` | `{ org, waiting, code, why }`. 홈의 알림 한 줄 |
| `GET /v1/agents/<번호>/packs` | 위 에이전트 하나. 묶음마다 `counts` 대신 `changes`이고, `follows`(기본 묶음을 따르는 중인가, 참·거짓)와 읽는 양(`reading: { size, max }`, 묶음마다 `size`·`over`)이 더 있어요 |
| `POST /v1/agents/<번호>/packs` | `{ ok, now }`. `now`는 바뀐 뒤의 `GET /v1/agents/<번호>/packs`와 같은 모양 |

- 알림의 `waiting`은 **보는 사람이 주인인 에이전트** 가운데 새 버전이 기다리는 것이 있나예요(참·거짓). 주인인지 확인하지 못해 답할 수 없으면 `null`이고 `code`·`why`에 까닭이 와요: 「없음」으로 그리지 않아요. 사람이 아니면 늘 거짓이에요.
- `packs`에는 **켠 묶음만** 있어요. 끈 묶음은 `GET /v1/packs`와 견줘 그려요.
- `agents`에는 고른 적이 있는 에이전트만 있어요. 없는 에이전트의 값은 `first`예요(자동으로 받기, 켠 묶음은 기본 묶음). 하나를 읽으면 기본 묶음이 켠 묶음으로 와요.
- **neuron은 그 에이전트에 neuron이 붙었는지 몰라요.** 붙지 않은 에이전트도 200에 처음 값이 와요. 붙었나는 붙이는 쪽이 제 상태로 판단해요.
- `take`는 `auto`(자동으로 받기)나 `check`(직접 확인하고 받기)예요.
- `read`는 그 묶음을 읽는 법이에요: `always`(늘 읽기, 세션마다 전문)나 `find`(필요할 때 찾기, 제목만 싣고 전문은 에이전트가 찾아 읽어요). 화면의 「안 받음」은 끈 묶음이에요.
- `used`는 쓰는 버전, `latest`는 마지막 버전, 묶음의 `waiting`은 새 버전이 기다리나, `skipped`는 마지막 버전을 건너뛰었나(참·거짓), `back`은 되돌리면 갈 버전(없으면 null)이에요. 에이전트의 `waiting`은 기다리는 묶음의 수예요.
- `counts`(더한·바뀐·뺀 수)와 `changes`는 기다리는 버전이 있을 때만 있고, 없으면 null이에요.

### 읽는 양

에이전트 하나의 답에만 있어요(목록에는 없어요). 모두 글자 수이고, 세션이 묶음을 싣는 것과 같은 셈이에요.

- `reading.size`는 「늘 읽기」 묶음의 전문을 모두 더한 것, `reading.max`는 한 세션에 전문으로 싣는 상한이에요. `size`가 `max`를 넘으면 큰 묶음부터 제목만 실려요. 묶음이 아닌 글(모두가 받는 규칙, 에이전트 자기 기억)은 들지 않아요.
- 묶음의 `size`는 쓰는 버전(`used`)의 전문 크기예요. 「필요할 때 찾기」 묶음에도 와서, 「늘 읽기」로 바꾸면 얼마나 느는지 보여 줄 수 있어요.
- 묶음의 `over`가 참이면 「늘 읽기」로 골랐지만 상한에 밀려 제목만 실려요. 화면은 이 묶음을 「필요할 때 찾기」로 바꾸자고 알려요. 바꾸는 것은 주인이 골라요.
- 많게 잡은 값이에요: 다른 절에 이미 실린 의도를 세션이 빼고 실으면 실제로는 이보다 적고, `over`인 묶음이 전문으로 실릴 수도 있어요.

### 기본 묶음

- 새 에이전트가 켠 채 시작하는 묶음이에요. 정하기 전에는 비어 있어요.
- **고른 적이 없는 에이전트는 모두 기본 묶음을 받아요.** neuron은 어느 에이전트가 새것인지 몰라서, 이미 있던 에이전트도 고른 적이 없으면 받아요. 화면은 기본 묶음을 바꾸기 전에 이것을 알려요.
- 읽는 법은 `always`, 받는 법은 `auto`로 시작해요. 그래서 든 묶음의 새 버전도 다음 세션부터 저절로 받아요.
- 고른 적이 없으면 에이전트 하나의 답에 `follows: true`가 와요. 모두 꺼도 고른 것이라 `false`이고, 끈 것이 다시 켜지지 않아요.
- 처음 고르는 순간(켜기·끄기·받는 법·되돌리기 무엇이든) 그때의 기본 묶음을 켠 채로 갈라져요. 그 뒤에는 기본 묶음이 바뀌어도 그대로예요.
- 고른 적이 없는 에이전트의 `rev`는 기본 묶음이 바뀌면 함께 바뀌어요. 그 전에 읽은 화면의 고름은 `agent_changed`로 막혀요.

### 바꾸기

| 하는 일 | 보내는 것 |
|---|---|
| 켜기(읽는 법 고르기) | `{ do: "on", base: <읽은 rev>, packs: [묶음 id], read?: "always" \| "find" }` |
| 끄기 | `{ do: "off", base: <읽은 rev>, packs: [묶음 id] }` |
| 받는 법 | `{ do: "take", base: <읽은 rev>, take: "auto" \| "check" }` |
| 업데이트 | `{ do: "update", seen: { <묶음 id>: <읽은 latest> } }` |
| 건너뛰기 | `{ do: "skip", seen: { <묶음 id>: <읽은 latest> } }` |
| 되돌리기 | `{ do: "back", seen: { <묶음 id>: <읽은 used> } }` |

- 되돌리기의 `seen`은 `back`이 아니라 **지금 쓰는 버전(`used`)**이에요. 갈 버전은 서버가 정해요.
- 여러 묶음이면 모두 되거나 하나도 안 돼요.
- 켜면 그때의 마지막 버전부터 써요. `read`를 비우면 `always`예요.
- 이미 켠 묶음에 `read`를 주어 켜면 **읽는 법만** 바뀌고 쓰는 버전·건너뜀은 그대로예요. `read`를 비우면 아무것도 바뀌지 않아요.
- 껐다 켜면 전에 고른 읽는 법은 남지 않아요. `off`에 `read`를 주면 400이에요.
- `auto`로 바꾸면 기다리던 버전을 바로 받아요. 건너뛰거나 되돌린 묶음은 다음 버전이 나올 때 받아요.
- 되돌린 묶음과 건너뛴 묶음도 `update`로 마지막 버전에 갈 수 있어요.

### 누가 바꾸나

기본 묶음은 고른 적이 없는 모든 에이전트에게 가는 글이라 **조직 주인(사람)만** 바꿔요. 바꿀 수 있나는 `first.can`이에요(`{ change, code, why }`). 관리자와 에이전트는 못 바꿔요.

에이전트 하나의 바꾸기 여섯은 **모두 그 에이전트의 주인(사람)만** 해요. 켜고 끄는 것도 받는 법도 그 에이전트가 받는 글을 바꾸는 일이라서예요. 그래서 `can`은 일마다 가르지 않고 `{ change, code, why }` 하나예요. 주인인지는 부를 때마다 계정 층에 묻고 neuron에 담아 두지 않아요.

- 요청에 실린 **누른 사람의 전화망 확인표**로 물어요(`GET /org/<이은 조직>/members/<에이전트>/owner/<사람>`). 표가 없는 로그인(neuron 웹의 쿠키)은 아직 물을 수 없어 `owner_unknown`이에요.
- 목록(`GET /v1/agents/packs`)과 알림(`GET /v1/packs/waiting`)은 에이전트가 몇이든 **한 번에** 물어요(`GET /org/<이은 조직>/owner/<사람>`). 사람이 읽으면 목록의 `can`이 에이전트마다 진짜 답이고, 물을 에이전트가 없으면 묻지 않아요.
- 목록의 `owner_unknown`은 지금 모른다는 뜻이에요. 그 에이전트 하나를 읽으면 다시 물으니, 화면은 목록의 답만으로 단추를 잠가 두지 않아요.
- 계정 층의 답은 이렇게 옮겨요. 404 `no_member`는 `not_member`예요. 404 `no_org`는 누른 사람이 그 조직의 구성원이 아니라는 뜻이라 `org_not_linked`가 아니라 `owner_unknown`이에요. 401(확인표가 만료됨)·403·5xx·시간 넘김·모르는 모양도 `owner_unknown`이에요. 한 번에 물은 답에서는 `owned: null`인 에이전트만 `owner_unknown`, 목록에 없는 에이전트는 `not_member`예요.

## 세션에 싣기

- 세션을 세울 때(`prepare`) 그 세션의 에이전트 번호로 켠 묶음을 읽고, 묶음마다 `used` 버전의 글을 받아 지시 글의 마지막 절 「묶음」에 실어요. 켠 묶음이 없으면 지시 글은 전과 똑같아요.
- 「필요할 때 찾기」(`read: "find"`)로 고른 묶음은 짧아도 제목과 id만 실어요. 찾아 읽을 때도 쓰는 버전(`used`)의 글이 나와요. 이 칸을 모르는 옛 판의 세션은 늘 읽기로 실어요. 세션이 모르는 `read` 값이 오면 그 묶음만 제목과 id로 싣고 세션 시작 글에 알려요.
- 「늘 읽기」의 전문은 모든 묶음을 더해 8,000자까지, 작은 묶음부터 실어요. 넘친 묶음은 통째로 제목과 id만 싣고(목록은 더해 3,000자까지), 에이전트가 `pack show <묶음 id> <항목 id>`로 읽어요.
- 지시 글의 다른 절에 이미 전문으로 실린 의도나, 다른 묶음에 실린 의도는 다시 싣지 않고 그 수만 적어요. 이때는 묶음의 버전이 아니라 **다른 절의 지금 글**이 쓰여요.
- 한 묶음을 못 읽으면 그 자리에 못 읽었다고 적고 나머지로 세워요. neuron에 잠깐 닿지 못하면 기기에 남은 지난 사본을 써요. 켠 묶음의 목록부터 못 읽었고 사본도 없으면 묶음 없이 세우고 세션 시작 글에 그렇게 적어요.
- 의도의 적용 조건(`when`)은 보지 않아요: 묶음에 담은 것은 모두 실어요.
- `pack`은 이 에이전트가 켠 묶음과 쓰는 버전, `prepare --loads`는 묶음마다 어떻게 실렸나를 보여요.

## 막힘

모양이 틀리면 400, 볼 수 없으면 403, 없는 동작이면 405예요. 판정으로 막히면 409에 `{ ok: false, blocked: true, code, reason }`이고, 다시 읽으면 되는 것에는 `stale: true`가 붙어요. `can`의 `code`도 같은 이름이에요.

화면의 말은 `code`로 고르고, `reason`과 `why`(한국어)는 기록용으로만 써요. 이름은 더해질 수 있으니 모르는 `code`는 「지금 할 수 없음」으로 그려요.

| `code` | 뜻 |
|---|---|
| `not_owner` | 이 에이전트의 주인이 아님 |
| `not_member` | 이 조직의 에이전트가 아님 |
| `not_org_owner` | 기본 묶음이나 거기 든 묶음을 바꾸려는데 조직 주인(사람)이 아님 |
| `no_neuron_org` | 401에만: 이 조직에 이어진 neuron 조직이 없음 |
| `org_not_linked` | neuron 조직은 있지만, neuron이 이 조직의 주인 정보를 읽도록 아직 이어지지 않음 |
| `owner_unknown` | 주인인지 지금 확인할 수 없음 |
| `cannot_make`, `cannot_edit` | 묶음을 만들거나 고칠 수 없는 사람 |
| `agent_changed`, `first_changed`, `pack_changed`, `used_changed`, `newer_version`, `already_latest`, `not_taken` | 그새 바뀜(`stale`) |
| `no_pack` | 없는 묶음(치운 묶음도) |
| `pack_in_use` | 받는 에이전트가 있거나 기본 묶음이라 치울 수 없음 |
| `no_back` | 되돌릴 앞 버전이 없음 |
| `items_missing`, `items_conversation`, `items_kind`, `items_dropped`, `items_no_record` | 담을 수 없는 항목: 없음, 대화 기억, 지식이 아님, 안 쓰는 글, 바뀐 기록이 없음 |

## 아직 없는 것

- 확인표 없는 로그인(neuron 웹의 쿠키)의 주인 확인: 읽는 서비스 번호가 있어야 해요
- 에이전트가 주인에게 "이 묶음을 받고 싶다"고 청하는 길
- 켜기 전 묶음의 읽는 양, 목록의 읽는 양
- 태그를 묶음에 걸어 새 글이 저절로 들어오게 하기, 화면 주소 칸

## 구현

- 길: `server/src/http.ts`, 문: `server/src/packs.ts`(읽고 쓰기), 판정: `server/src/pack.ts`(순수), 태그: `server/src/pack-tags.ts`(순수), 주인 확인: `server/src/owner-check.ts`(전화망 어댑터), 표와 저절로 오르는 버전: `server/migrations/023_packs.sql`, 치운 때: `024_pack_remove.sql`, 읽는 법: `025_pack_read.sql`, 기본 묶음: `026_pack_firsts.sql`.
- 세션에 싣기: `src/setup/use-cases/agent-packs.ts`(받기), `src/setup/domain/pack-section.ts`(그리기, 순수), `src/contracts/pack-load.ts`(크기와 상한, 서버와 같이 써요), `src/setup/compose.ts`(마지막 절로 잇기).
