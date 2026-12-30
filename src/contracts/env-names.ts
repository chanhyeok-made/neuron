/**
 * 계약: 환경 변수 이름 옮기기 DNA_* → NEURON_*(순수, 한 곳). 제품 이름을 neuron으로 바꾸며(대화 a8fe8b361c0f232a2817) 바깥(자리·Actions)이 새 이름으로 줄 수 있게 한다.
 * 안쪽이 읽는 이름은 아래 목록에 적힌 것 하나다(차례로 새 이름으로 바꾸는 중): 입구마다 이 함수를 한 번 불러 다른 이름으로 온 값을 안쪽 이름으로 옮기고 다른 이름은 지운다.
 * 지우는 까닭: neuron이 아래 프로세스에 안쪽 이름으로 덮어쓰거나 지운 값을, 남은 다른 이름이 아래 입구에서 되살리지 않게(옮기기는 늘 한쪽으로만).
 * 둘 다 있으면 안쪽 이름이 이긴다: neuron 자신이 아래 프로세스에 쓰는 이름이라서.
 * 목록 밖의 NEURON_*(NEURON_KEY·NEURON_SERVICE_URL 같은 neuron 서비스 이름)는 건드리지 않는다. 재기 싱크 이름은 끼운 싱크가 env 칸으로 정해 이 목록에 적지 않고, 읽는 입구가 renamedAmong으로 골라 같이 옮긴다.
 * 조직 값과 바꾸기 허락(NEURON_ORG·NEURON_ORG_CHANGE)도 안쪽이 새 이름이다: 실행기가 고정한 옛 판은 옛 이름만 읽어, 새 이름만 넘기면 준 조직 값이 소리 없이 버려지므로 두 이름을 다 넘긴다(SEAT_ENV).
 * 자리는 neuron을 부를 때마다 물려받은 두 이름을 떼고 제 값을 넣는다(자리 kit 2.5513.0부터, 대화 ab72b47b02b7a5d3c610 차례 9)
 * 자리와의 계약(시작 증거·세션 설정·하네스·키 id)은 안쪽도 새 이름이다. 판이 다른 자리 입구·꾸러미를 부르는 실행기와 기기 디스패처는 두 이름을 다 넘긴다(SEAT_ENV): 0.649.0 앞 판은 옛 이름만 읽는다
 * 기기 자리(NEURON_HOME)와 디스패처·훅 명령·저장소의 훅이 서로 읽는 이름(NEURON_HOOK_*·NEURON_SESSION_DIR·NEURON_START_LEDGER)도 안쪽이 새 이름이고, 판이 다를 수 있는 쪽에는 같은 까닭으로 두 이름을 다 넘긴다.
 * 자리는 물려받은 두 이름을 다 떼거나 제 값으로 덮는다(대화 ab72b47b02b7a5d3c610 차례 44): 안쪽 이름이 이기므로, 한쪽만 떼면 남의 값이 들어온다
 * 꾸러미 읽기 토큰만은 옮기지 않고 두 이름을 다 채운다(fillBothNames): 읽는 쪽이 neuron이 아니라 저장소마다 커밋된 .npmrc의 ${이름}이라, 한쪽을 지우면 아직 다른 이름을 적은 저장소가 401로 막힌다
 * @until 2027-03-31 3단계(바깥이 새 이름만 줌)에서 남은 안쪽 이름을 NEURON_*로 바꾸고 이 옮기기를 걷는다
 * @intent principle:meta.versioned@2 principle:code.one-implementation@1
 */

/** 두 이름으로 받는 환경 변수의 안쪽 이름들(neuron이 읽는 이름). 다른 이름은 앞의 DNA_와 NEURON_을 맞바꾼 것(takeNewEnvNames 한 곳에서 바꾼다) */
export const RENAMED_ENV = [
  "NEURON_AGENT_ID", "NEURON_APP_TOKEN", "NEURON_BOOT", "NEURON_CLAUDE_BIN", "NEURON_CODEX_BIN", "NEURON_CODEX_SYSTEM_DIR", "NEURON_CODEX_WORKSPACE",
  "NEURON_FLOOR_BASE", "NEURON_GEMINI_BIN", "NEURON_GROK_BIN", "NEURON_HARNESS", "NEURON_HOME", "NEURON_HOOK_BUDGET", "NEURON_HOOK_DEADLINE", "NEURON_HOOK_ENDS",
  "NEURON_HOOK_FIRST", "NEURON_KEY_IDS", "NEURON_ORG", "NEURON_ORG_CHANGE", "NEURON_PACKAGE_DIR", "NEURON_PI_BIN", "NEURON_PROJECT",
  "NEURON_REPO_SEEN", "NEURON_SECRETS", "NEURON_SELFTEST", "NEURON_SESSION", "NEURON_SESSION_CONFIG", "NEURON_SESSION_DIR", "NEURON_SETUP_KEY", "NEURON_SQL_KEY",
  "NEURON_START_LEDGER", "NEURON_START_PROOF", "NEURON_START_PROOF_OPEN", "NEURON_TIMING", "NEURON_TRACE", "NEURON_VERSION",
  "NEURON_NOTION_KEY",
] as const;

/**
 * 입구에서 한 번(env를 바꾼다): 다른 이름으로 온 값을 목록의 안쪽 이름으로 옮기고 다른 이름은 지운다. 안쪽 이름이 이미 있으면 그대로 둔다.
 * 만든 스크립트에도 옮겨 싣는다(embedFunctions): 바깥 이름을 부르지 않고 names를 받는다
 */
export function takeNewEnvNames(env: Record<string, string | undefined>, names: readonly string[]): void {
  for (const inner of names) {
    const other = inner.startsWith("NEURON_") ? "DNA_" + inner.slice(7) : "NEURON_" + inner.slice(4);
    if (!(other in env)) continue;
    if (env[inner] === undefined) env[inner] = env[other];
    delete env[other];
  }
}

/** 구현이 정한 환경 변수 이름들 가운데 두 이름으로 받을 것(순수): 앞이 DNA_·NEURON_인 것만. 다른 앞머리는 우리가 옮기는 이름이 아니다 */
export const renamedAmong = (names: readonly string[]): string[] => names.filter((n) => /^(DNA|NEURON)_/.test(n));

/** 사람에게 보이는 이름(순수): 안쪽 이름이 아직 옛것이어도 글은 새 이름으로 안내한다(어느 이름으로 줘도 받는다, takeNewEnvNames) */
export const shownEnvName = (inner: string): string => inner.replace(/^DNA_/, "NEURON_");

/** 두 이름을 다 채우는 환경 변수의 짝(꾸러미 읽기 토큰): 새 이름, 옛 이름 */
export const BOTH_ENV: readonly (readonly [string, string])[] = [["NEURON_NPM_TOKEN", "DNA_NPM_TOKEN"]];

/**
 * 자리와의 계약 이름의 짝(새 이름, 옛 이름): 다른 판을 부르는 쪽(실행기·기기 디스패처)이 두 이름을 다 채워 넘긴다(fillBothNames). 받는 판은 제 안쪽 이름만 남긴다(takeNewEnvNames)
 * @until 2027-03-31 옛 이름만 읽는 판(0.649.0 앞)을 고정한 곳이 없으면 위 옮기기와 함께 걷는다
 */
export const SEAT_ENV: readonly (readonly [string, string])[] = [
  "HARNESS", "HOME", "HOOK_BUDGET", "HOOK_DEADLINE", "HOOK_ENDS", "HOOK_FIRST", "KEY_IDS", "ORG", "ORG_CHANGE", "PACKAGE_DIR", "PROJECT", "SESSION", "SESSION_CONFIG", "SESSION_DIR",
  "START_LEDGER", "START_PROOF", "START_PROOF_OPEN", "VERSION",
].map((n) => [`NEURON_${n}`, `DNA_${n}`] as const);

/** 입구에서 한 번(env를 바꾼다): 짝의 한쪽만 왔으면 다른 쪽도 같은 값으로 채운다. 둘 다 왔거나 둘 다 없으면 그대로. 빈 글은 안 온 것으로 본다(Actions는 없는 비밀을 빈 글로 준다). 만든 스크립트에도 옮겨 싣는다 */
export function fillBothNames(env: Record<string, string | undefined>, pairs: readonly (readonly [string, string])[]): void {
  for (const [a, b] of pairs) {
    if (!env[a] && env[b]) env[a] = env[b];
    if (!env[b] && env[a]) env[b] = env[a];
  }
}
