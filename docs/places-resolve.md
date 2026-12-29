# 원천 검증한 검사 자리 목록

`neuron places resolve --input /protected/inventory.json --declared /protected/declared.json --root /actual/worktree --json`

준비 주인이 보호한 실제 일터 등록을 현재 원천 프로젝트·공간과 대조한다. 성공한 `places`를 판2 `hookExecution.places`에 그대로 넣는다. 세션이 쓰는 기기 `places.json`을 신뢰 등록으로 승격하지 않는다.

전에는 세션 가변 목록이나 자기 자리만 있던 준비 입력에 의존했다. 이제 보호된 등록과 종전 후보를 원천 정체성에 대조하고, 전체 성공일 때만 고정 목록을 공급한다. 한 후보라도 해소되지 않으면 소비 목록이 없다.

## 입력 판1

```json
{
  "version": 1,
  "inventory": { "id": "host-registry", "revision": "r12", "capturedAt": "2026-11-28T10:00:00Z" },
  "own": { "root": "/work/alpha", "projectId": "project-alpha" },
  "registrations": [
    { "id": "registration-1", "root": "/work/alpha", "projectId": "project-alpha" },
    { "id": "registration-2", "root": "/work/beta", "projectId": "project-beta" }
  ],
  "previous": [{ "root": "/work/beta", "projectId": "project-beta", "project": "beta", "space": "space-beta" }],
  "resolutions": []
}
```

- `inventory`는 공급 주인의 불변 스냅샷 식별자·판·수집 시각이다. 빠진 필드와 알 수 없는 필드는 실패한다. `previous: []`도 명시해야 한다.
- `root`는 실제 검사할 작업 트리의 절대 경로다. `..`·불필요한 끝 `/` 같은 정규화 전 경로는 받지 않는다. 살아 있는 root는 디렉터리여야 하며 symlink를 푼다. 사라진 종전 후보는 존재하는 상위 경로까지 풀어 처분과 맞댄다. 끊어진 symlink·권한 실패는 삭제로 추론하지 않는다.
- `own`은 준비 주인이 검증한 root/projectId다. `--root` 및 자기 선언의 이름/id/space와 맞댄다. 선언이 없는 자리는 `--declared` 파일에 `null`을 준다. 선언에 생략한 id/space는 원천에서 확인하고, 명시한 값은 덮어쓰지 않는다.
- `registrations`의 id는 경로와 다른 생명주기 식별자다. id·정규 root 중복은 실패하고 한 프로젝트의 여러 root는 허용한다. 자기 행이 없어도 `own`으로 한 번만 포함한다.
- `previous`는 종전 범위의 비교 후보다. 선택 칸은 `projectId`, `project`, `space`다. 수집 실패를 빈 목록으로 바꾸면 안 된다.
- `resolutions`는 `{root, decision, evidence}`다. decision은 `registered`, `retired`, `outside-scope` 가운데 하나다. 정규 root마다 한 행이며 종전 후보가 있어야 한다. `registered`는 유일한 등록에 연결되어야 한다. 등록/자기 root를 동시에 제외할 수 없다.
- 원천과 종전 후보의 이름/id/space가 다르면 `drift`, 등록이 빠지면 `coverage-gap`이다. 준비 주인이 확인·보호한 해당 root의 처분으로만 해소한다. `evidence` 문자열은 허가증이 아니다. 소유자의 변경·제외 근거를 준비 주인이 먼저 검증해야 한다.

## 호출·조회 경계

실행 캡처 밖의 신뢰 준비에서 호출한다. `NEURON_SESSION_CONFIG.hookExecution`이 있으면 거절하며 실행 중 판2 CLI 허용 목록도 그대로다. 원천 키는 세션 설정의 `keys.source`가 명시했으면 그 값을, 아니면 선언 원천의 키를 쓴다. 키가 막히면 다른 권한으로 돌아가지 않는다.

가두기 밖에서는 `--declared`로 JSON 선언을 준다. 주소·키 설정은 기존 선언 신뢰 검사로 확인하며 선언 코드를 실행하지 않는다. `--declared`를 생략하면 일반 CLI처럼 선언 파일을 읽고 실행하므로 신뢰할 수 있는 선언에서만 사용한다. 기기 키/기기 목록·프로젝트 자동 이름 보정·원천 사본을 사용하지 않는다.

현재 원천 목록에서 projectId의 정본 이름/home을 얻고, 같은 권한으로 home을 읽어 공간 metadata를 확인한다. metadata가 공간 없음을 알려 준 경우와 공간을 알 수 없는 경우는 reason으로 구분하며 둘 다 이번 공간 기반 검사 경로에서는 실패한다. 원천이 없음/접근 거절을 감추면 `not-found-or-denied`로 보존한다. 키/권한을 확대하거나 프로젝트별 키를 모으지 않는다.

새 원천 연결로 앞뒤 두 번 읽어 목록 표와 선택한 프로젝트의 이름/home/space/표가 달라지면 `snapshot-changed`다. 원천이 표를 제공하지 않으면 확인한 정체성 값만 비교한다. `observed`는 관측 구간이며 여러 원천 읽기의 원자적 스냅샷이나 중간 변경의 완전한 탐지를 뜻하지 않는다.

## 결과

성공은 stdout JSON 한 줄과 exit 0이다. `version: 1`, `ok: true`, 입력의 `inventory`, `observed: {startedAt, finishedAt}`, `places`, `evidence`, `differences`를 낸다.

- `places`: `{root, id, project, space}[]`. 자기 행을 정확히 한 번 포함한다. 검증된 빈 ‘다른 자리’는 자기 한 행의 성공이다.
- `evidence`: `{projectId, home, sourceRef, stamp?}[]`. projectId마다 원천 home과 선택적 원천 표를 보존한다.
- `differences`: 사용한 입력 처분 `{root, decision, evidence}[]`를 정규 경로로 낸다.

실패는 exit 1과 `{version:1, ok:false, issues:[{code, root?, projectId?, reason}], differences:[{root, reason, evidence?}]}`다. `places`가 없으며 부분 성공을 떼어 소비할 수 없다. 오류 코드는 `invalid-input`, `root-binding-missing`, `source-unavailable`, `not-found-or-denied`, `space-unknown`, `drift`, `conflict`, `coverage-gap`, `snapshot-changed`다. 모양은 [계약](../src/contracts/places.ts)에 있다.

## 공급 주인의 생명주기 보장

이 명령은 컴퓨터의 모든 폴더를 발견하거나 OS 장벽을 만들지 않는다. 실제 등록의 완전성, 물리 root→projectId 확인, 종전 후보 수집·처분 근거는 공급 주인이 보장한다. 완전성을 확인하지 못하면 실행을 시작하면 안 된다.

등록 판 R 확인→resolve→설치→실제 SessionStart까지 등록 변경과 직렬화한다. 판을 두 번 읽는 것으로 이 장벽을 대신하지 않는다. 중간에 판/연결이 바뀌면 시작을 거절하고 새 판으로 재준비한다. 실제 SessionStart가 roots별 Git 기준을 잡은 뒤에도 같은 캡처를 유지한다.

등록 추가·삭제·projectId 변경·경로 재사용마다 inventory.revision을 바꾸며 경로 재사용은 새 등록 id를 쓴다. 활성 참조와 전체 자식 수명이 끝나기 전에는 참조 root 삭제·재사용·접근 범위 확대를 열지 않는다. 취소된 준비도 자식 정리 확인 뒤 참조를 해제한다. 기존 시도에 접근을 늘리지 않는 독립 격리 시도만 별도 새 캡처로 시작할 수 있다. 원천 정체성 변경은 다음 준비에서 확인하되 즉시 권한 철회를 유예하지 않는다.

neuron의 성공 결과만으로 이 환경 보장이나 소비 적용이 완료되었다고 볼 수 없다.
