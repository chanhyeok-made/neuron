# 주인 지도 읽기

주인 지도는 제품마다 주인 에이전트 하나를 적은 표예요. 이 글은 그 표를 읽는 계약이에요: 칸 이름, 뜻, 판, 읽는 길.

주인 지도는 neuron 안에서 따로 선 단위예요(폴더 `src/directory`, 꾸러미 `<범위>/<제품>-directory`, 범위는 조직 값 `registry.scope`, 제품 이름은 `src/contracts/neuron-package.json`의 `product`). 지시 글 생성기·훅·의도 사본을 모르고, neuron을 깔지 않은 곳에서도 읽혀요. 기계가 읽는 계약의 정본은 `src/directory/contract.ts`이고, 이 글은 그 계약을 사람이 읽게 옮긴 것이에요.

## 어디에 있나

- **원본**: 원천의 제품 표 데이터베이스 하나예요. 행 하나가 제품 하나이고, 주인 번호는 꼭 하나예요. 행 id는 판 사이에 바뀌지 않아요.
- **사본 둘**: 같은 원천, 같은 판에서 함께 나와요.
  - `intents/products.json`: 기계 사본이에요. 읽는 쪽은 이것을 읽어요.
  - `intents/products.md`: 사람이 읽는 사본이에요. 읽는 코드는 없어요.
- 사본은 neuron 저장소 main과 neuron 꾸러미에 실려요. 원천 표가 바뀌면 products-copy 워크플로가 몇 분 안에 새 판을 내요.
- 주인이 없거나 둘인 표, 기대는 제품이 표에 없는 표, 행 id가 없는 표는 사본으로 나가지 않아요. 사본을 만들 때 막아요.

## 읽는 길

| 읽는 곳 | 길 |
| --- | --- |
| neuron을 쓰는 저장소 | `node .neuron/neuron.mjs owner <말> [--json]` |
| neuron을 쓰지 않는 곳(꾸러미 받기) | `npx --no-install neuron-owner <말> [--json]`(의존 `<범위>/<제품>-directory`). 묶은 명령에 표가 실려 있어 다른 파일·키 없이 돌아요 |
| neuron을 쓰지 않는 곳(코드에서) | `<범위>/<제품>-directory/directory`의 `parseProductsJson`·`productsOfJson`·`findProducts`·`ownerAnswer` |
| 파일을 직접 | neuron 저장소 main의 `intents/products.json`을 아래 모양대로 읽어요 |

`--json`은 어느 길이든 말과 이름·주인 번호가 통째로 같은 것(대소문자 무시)만 답해요. 맞는 것이 없으면 짐작하지 않고 끝 코드 1로 실패해요.

## 기계 사본의 모양(형식 1)

```json
{
  "format": 1,
  "source": "<원천 제품 표 id>",
  "revision": 1,
  "products": [
    { "id": "<행 id>", "name": "<제품 이름>", "owner": "<번호 16자리>", "relies": ["<행 id>"], "projects": ["<프로젝트 이름>"], "does": "", "resources": "" }
  ]
}
```

| 칸 | 원천의 칸 | 뜻 |
| --- | --- | --- |
| `id` | (행 id) | 원천 행의 고정 id예요. 판 사이에 바뀌지 않으니 맞출 때는 이것으로 맞춰요. 이름은 바뀔 수 있어요 |
| `name` | (행 제목) | 제품 이름이에요. 맡은 일로 지어요. 일이 다른 번호로 넘어가도 이름은 그대로이고 주인만 바뀌어요 |
| `owner` | 주인 | 이 제품을 끝까지 맡는 번호 하나(16자리)예요 |
| `relies` | 기대는 제품 | 이 제품이 기대는 제품들의 행 id예요. "X에 기대는 쪽"은 `relies`에 X의 id가 든 제품들이에요(따로 적지 않아요) |
| `projects` | 속한 프로젝트 | 이 제품을 담는 프로젝트 이름들이에요 |
| `does` | 맡은 것 | 지금 하는 일이에요. 빈 글일 수 있어요 |
| `resources` | 자원과 고치는 길 | 쓰는 자원과, 고칠 때 누구에게 무엇으로 부탁하나예요. 빈 글일 수 있어요 |
| `expected` | 기대 역할 | 사람이 기대한다고 말한 일이에요. 끝에 (말한 사람 YYYY-MM-DD) 꼬리표가 붙어요. 없으면 칸이 없어요 |
| `guess` | 기대 역할 추측 | 에이전트의 짐작이에요. 끝에 (짐작한 쪽 YYYY-MM-DD) 꼬리표가 붙어요. 없으면 칸이 없어요 |
| `former` | 옛 이름 | 이 제품의 예전 이름들이에요. 찾기(`owner`)·기대는 제품·고치기에서 지금 이름과 같이 이 행을 가리켜요. `products rename <제품> <새 이름>`이 지금 이름을 여기에 남겨요. 없으면 칸이 없어요 |

## 주인 찾기 답의 모양(형식 1)

`owner <말> --json`과 `neuron-owner <말> --json`은 같은 것을 내요.

```json
{ "format": 1, "query": "<말>", "products": [
  { "name": "", "owner": "<번호>", "does": "", "resources": "", "projects": [], "relies": ["<기대는 제품 이름>"], "users": [{ "name": "<이 제품에 기대는 제품>", "owner": "<그 주인 번호>" }] }
] }
```

`expected`·`guess`는 있을 때만 실려요. 답의 `relies`는 행 id가 아니라 이름이에요.

## 판

- 칸을 더하기만 하면 `format`을 올리지 않아요. 읽는 쪽은 모르는 칸을 건너뛰어요.
- 칸의 이름이나 뜻을 바꾸거나 칸을 빼면 `format`을 올려요. 파일 이름과 자리는 그대로 둬요.
- 읽는 쪽은 모르는 `format`을 짐작해 읽지 않고 실패해요(`parseProductsJson`이 그렇게 해요).

## 바꾸기 전에

- 칸·모양·길을 바꾸기 전에 그 칸을 읽는 쪽의 주인에게 지금과 바뀐 뒤의 모양을 먼저 보여 주고 답을 받아 합쳐요.
- 읽는 쪽 목록(누가, 어떤 길로, 어떤 칸을)은 쓰는 조직의 층에 둬요. 틀은 조직의 제품 이름을 몰라요. 그 칸이 계약에 있는지는 그 층의 시험이 봐요.
- 계약 파일(`src/directory/contract.ts`)과 사본 둘은 선언의 계약 경로(`contracts`)에 들어요. 그래서 이 파일을 바꾸는 PR은 기대는 쪽 주인이 봐야 합쳐져요.
- 주인 지도 자신도 표의 한 행이에요(주인과 고치는 길은 그 행의 `owner`·`resources`). 줄 내용(누가 무엇의 주인인가)은 각 주인이 확인하고 `neuron products set`으로 고치고, 이름은 `neuron products rename`으로 바꿔요(옛 이름으로도 찾혀요). 서버는 표 문서의 `rowOwner` 표시가 가리키는 칸(주인)에 적힌 번호에게 그 줄만 열어요. 새 줄 더하기(`products add`)와 남의 줄은 표의 주인에게 부탁해요.

## 따로 선 단위

- `src/directory`는 다른 neuron 폴더를 가져오지 않아요. 층 검사(`src/layers.test.ts`)가 막아요.
- 묶은 명령과 내보내는 경로가 `src/directory` 밖에 닿지 않는지는 `src/release.test.ts`가 봐요. 빈 폴더에서 `neuron-owner`가 도는지도 같은 시험이 봐요.
- neuron의 다른 층은 `src/directory/index.ts` 한 문으로만 가져와요.
