# 실제 프로젝트와 불변 훅 실행 묶음

`NEURON_SESSION_CONFIG.hookExecution` 판 1은 같은 worktree를 쓰는 시도들이 실행 코드를 공유하지 않게 한다. `place`는 실제 프로젝트다. 작업 파일 검사, Git, cwd, `CLAUDE_PROJECT_DIR`, 프로젝트 이름과 원천 키 범위는 계속 그 프로젝트를 가리킨다. 훅 실행 코드만 새 디렉터리에 준비한다. 이 칸이 없으면 기존 prepare/install 동작을 유지한다.

```json
{
  "projectId": "<프로젝트 id>",
  "place": "/work/project",
  "harness": "codex",
  "keys": {"source": "PROJECT_SOURCE_KEY"},
  "hookExecution": {"version": 1, "directory": "/runs/attempt-a/execution"}
}
```

부모 디렉터리는 신뢰된 준비자가 먼저 만든다. `directory`는 **아직 없어야 하며 worktree 밖**이어야 한다. 부모 별칭은 준비 때 실제 경로로 정규화한다. 기존 디렉터리, 실패해서 일부 파일만 남은 디렉터리, 다른 시도가 등록한 경로를 덮어쓰지 않는다. 다시 시도할 때도 새 이름을 준다. 현재 판 1·2를 지원한다고 선언한 하네스는 Codex다. 다른 어댑터는 지원 판을 선언하고 같은 계약을 구현해야 한다.

## 준비와 설치

1. 바깥 준비자가 기존처럼 선언을 데이터로 읽어 `--declared`로 주고, 새 `hookExecution`을 넣어 `prepare`한다.
2. neuron은 같은 준비 사실에서 guard 파일들을 직접 생성한다. 현재 worktree의 `.neuron/agent.mjs`나 훅 표를 복사하지 않는다. 맥락은 실제 프로젝트에 쓰고, 실행 파일·훅 표·중첩 실행 스크립트는 실행 묶음에 쓴다.
3. 묶음에는 준비한 선언(`declared.json`), 고정한 CLI 입구 경로, 실제 place, 세션 입력 지문, 모든 생성 파일의 SHA256과 실행 여부, 묶음 지문을 담은 `manifest.json`이 생긴다. manifest는 모든 파일을 쓴 다음 마지막에 쓴다.
4. 같은 세션 입력으로 `install-hooks --json`을 부른다. 이 경로는 현재 worktree 선언이나 원천을 다시 읽기 전에 묶음을 검증하고 A의 입구를 사용한다. **준비 뒤 B가 선언을 바꿨을 때의 정책은 캡처한 A 선언·결선을 유지하는 것**이다. 공급자나 세션 설정을 바꿨으면 새 디렉터리로 다시 준비한다.
5. 소비자는 종료 0, `ok:true`, 요청한 공급자 영수증(있다면), 요청한 `hookExecution.version`, 예상한 정규화 경로, 준비한 묶음의 `fingerprint`를 모두 확인한다. 칸 누락·모르는 판·다른 경로·다른 지문은 시작 실패다. 옛 neuron이 입력을 무시하거나 지원하지 않아도 영수증 없는 시작은 허용하지 않는다.
6. 실행 환경이 `sealed` 전체와 외부 의존성을 보호한 뒤 하네스를 시작한다.

설치 영수증의 추가 칸:

```json
{"hookExecution":{"version":1,"directory":"/runs/attempt-a/execution","fingerprint":"<sha256>"}}
```

`sealed`에는 manifest, 캡처한 선언, 훅 표, dispatcher, agent 입구, session/작업 기록/공급자 실행 스크립트 등 묶음 파일 전부와 묶음 디렉터리가 포함된다. 경로 누락·입력 변경·파일 변조·실행 비트 누락·심볼릭 링크 대체는 설치 전에 실패한다. 경로와 해시를 확인하는 것은 OS 봉인을 대신하지 않는다.

전: `사용자 훅 → 공유 NEURON_HOME dispatcher → 실제 place의 현재 agent/훅 표 → 현재 생성 스크립트`.

후: `사용자 훅 → A 묶음 dispatcher → A agent/훅 표 → A 생성 스크립트`, 모든 호출의 작업 경로는 `실제 place`.

추상은 실행 위치를 나타내는 `ExecutionBinding` 하나이며 기존 생성·판정 엔진을 그대로 쓴다. 파일 어댑터는 새 묶음 쓰기·검증을 맡고, 하네스 어댑터는 자기 훅 표에 실행 경로를 담는다. 공급자 이름이나 실행 환경의 저장소 정책은 계약에 넣지 않는다.

## 실행 중 맥락 갱신

묶음의 SessionStart 실행기는 준비에 사용한 CLI 입구 절대 경로와 캡처한 선언을 사용하여 `prepare --hook`을 부른다. 최신 npm 패키지나 worktree의 실행기로 돌아가지 않는다. 이 모드에서는 맥락 파일만 갱신한다. guard 파일, 활성 묶음, 훅 표, 설치 신뢰는 갱신하지 않는다. 원천의 새 글을 읽어도 A의 공급자 결선은 그대로다.

활성 묶음에 일반 `prepare`를 다시 할 수 없다(이미 있는 디렉터리라 실패). `install-hooks`는 봉인 전 바깥 준비 단계다. 실행 중 재설치·신뢰 변경·묶음 갱신은 허용하지 않는다. 변경하려면 새 시도의 디렉터리를 준비한다. 사람이 모델에 주는 맥락과 수동 CLI 명령의 격리는 이 훅 코드 경계와 별개다.

## 판 2: 고정 입력과 가변 상태 분리

판 1은 계속 지원한다. 판 2에서는 공유 `NEURON_HOME/places.json`을 준비 때부터 읽거나 등록하지 않는다. 준비 주인이 알려진 다른 자리 목록을 명시한다. `places` 생략은 오류이며 `[]`는 **다른 알려진 자리 없음**이다. 빈 목록은 기존 공유 목록과 같은 다른 자리 검사 범위를 보장하지 않는다.

```json
{
  "project": "demo",
  "place": "/work/project",
  "harness": "codex",
  "hookExecution": {
    "version": 2,
    "directory": "/runs/a/execution",
    "stateDirectory": "/runs/a/state",
    "places": [{"root": "/work/other", "project": "other", "id": "other-id", "space": "other-space"}]
  }
}
```

`places`는 조회·검사 자료이며 키 권한을 부여하지 않는다. 자기 자리는 준비한 선언에서 더한다. 입력의 자기 자리와 선언이 다르거나, 정규화 뒤 root가 중복되거나, 기존 id/이름/공간 판정에서 충돌하면 거절한다. 제공한 root는 준비 때 존재해야 한다. 준비 뒤에는 다른 자리의 존재 여부나 공유 목록 변경으로 캡처 목록을 다시 만들지 않는다.

`directory`와 `stateDirectory`는 새 디렉터리다. 부모는 먼저 있어야 하며 실경로로 정규화한다. 상태는 worktree 및 실행 묶음과 같거나 서로 포함할 수 없다. 상태를 독점한 뒤 준비가 실패했어도 재사용하지 않는다. 다음 시도는 두 경로 모두 새 이름을 쓴다. 부모 링크·경로를 실행 중 바꾸는 것은 실행 환경이 막는다.

전: `A 코드 → 공유 places / NEURON_HOME의 source·said / 환경 TMPDIR`.

후: `A 코드 → A places.json`, `A의 neuron 실행과 자식 → A state/source·said·tmp`.

- `places.json`, 완전히 풀어 캡처한 `declared.json`, 공통 `runtime.mjs`는 묶음 파일이다. manifest에 입력·파일 해시와 정규화한 상태 **경로**를 넣는다. 상태 내용은 해시하거나 봉인하지 않는다.
- 모든 묶음 입구는 같은 manifest 판정을 거친 뒤 A의 `NEURON_SESSION_CONFIG`와 `TMPDIR=stateDirectory/tmp`를 사용한다. 외부가 B 설정이나 TMPDIR을 주어도 A 결선은 바뀌지 않는다. 직접 CLI에 다른 세션 입력을 주면 묶음 입력 불일치로 실패한다.
- `requires`, 설치, `prepare --hook`은 캡처한 선언과 목록을 쓴다. SessionStart의 고정 CLI와 `memory-copy` 자식도 같은 상태를 쓴다. 원천 글의 내용은 갱신할 수 있지만 프로젝트 DB·선반에서 실행 선언을 다시 조립하지 않는다. `said` CLI도 캡처 선언과 전용 상태를 쓴다. 캡처 선언으로 받는 CLI 명령은 기존 `--declared` 경로(`prepare`, `requires`, `rules`, `project-key`, `install-hooks`)와 `said`다. 그 밖의 일반 CLI 명령은 이 판 2 경로에서 실패한다. 현재 선언으로 몰래 돌아가거나 선언 명령을 실행할 수 있는 `apply` 등을 새로 허용하지 않는다.
- `source/`: 기존 원천 사본의 목록·문서·메모리 사본·잠금·막힘 기록. 원천 주소·키별 나누는 법은 그대로다.
- `said/`: 시도별 대화 판정·알림 파일. 판2는 `since`를 생성하거나 읽지 않고 **현재 대화 전체의 미처리 규칙 후보를 첫 Stop부터 검사**한다. 준비 이전 글도 포함하며, 대화에 남은 원천 판정 refs와 이 시도의 로컬 판정은 제외한다. 새 시도는 다른 시도의 로컬 `not-rule`/알림을 복사하지 않아 같은 과거 후보를 다시 알릴 수 있다. 알림은 기존처럼 한 시도에서 한 글당 한 번이며, 반복 Stop을 무한 차단하는 강제 판정 정책은 아니다. `said` CLI의 기본 목록도 같은 범위다. 판1 및 묶음 없는 기존 기기의 `since` 도입 정책은 유지한다.
- `tmp/`: neuron이 기존 TMPDIR에 두던 세션 주입 상태, 키 공간 조회 사본, 메모리 주입 표시, 작업·전송 대기 임시 파일, 내부 시작 기록 등. 명시적으로 받은 외부 시작 기록 경로는 바꾸지 않는다. 하네스 전체나 사용자의 도구 명령의 TMPDIR 정책을 정하는 계약이 아니다.

키 파일은 기존 `NEURON_HOME/keys`와 명시한 키 환경 변수 경로를 유지한다. 키를 상태로 복사하거나 다른 프로젝트 키로 대체하지 않는다. 실제 작업 파일·Git·cwd·맥락 파일은 실제 place에 남는다. 키 입력 누락·프로젝트 불일치 판정도 유지한다.

설치 영수증은 아래 모양이며, 소비자는 두 정규화 경로와 요청한 판·지문을 모두 확인한다. `sealed`는 A의 묶음 목록을 포함하며 공유 places와 가변 상태를 포함하지 않는다. 모르는 판·필수 파일 누락·상태 경로 교체에는 판 1이나 공유 경로로 돌아가지 않는다.

```json
{"hookExecution":{"version":2,"directory":"/runs/a/execution","stateDirectory":"/runs/a/state","fingerprint":"<sha256>"}}
```

## 실행 환경이 소유하는 경계

- 판 1의 시도별 `NEURON_HOME`, 판 2의 고정 입력·전용 상태와 두 판의 하네스 홈·키 원천 범위를 제공하고 보호한다. `place`나 프로젝트 id를 스냅샷 경로로 바꾸지 않는다.
- 묶음의 추가·쓰기·교체·삭제와 부모 디렉터리 이동/교체까지 막는다. 신뢰되지 않은 프로세스가 준비 중 디렉터리를 바꿀 수 없게 한다.
- Node, 준비 CLI의 패키지 전체(로더·조직 조립·사본 포함), 외부 공급자 실행 파일과 의존 파일, Git·셸·helper 등의 실행 의존성을 별도로 고정·보호한다. manifest는 패키지 전체나 OS 의존성 폐쇄를 증명하지 않는다.
- 실행과 모든 자식이 끝날 때까지 A 묶음·가변 상태와 외부 의존성을 보존한다. neuron은 시도 종료나 정리 시점을 판단하지 않는다.
- 같은 worktree의 **작업 데이터·맥락 파일** 쓰기는 공유다. 이 계약은 훅 코드의 버전 경합을 없애며 일반 작업 파일의 동시 편집을 직렬화하지 않는다.

[공급자 입력·실패 의미·Codex 신뢰 경계](hook-suppliers.md)는 그대로 적용한다. 저장/복원 정책, 공급자 실패 뒤 실행 거절, OS 봉인 성공은 실행 환경의 별도 완료 조건이다.
