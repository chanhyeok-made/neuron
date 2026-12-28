/**
 * 계약: 환경 변수 이름 옮기기 DNA_* → NEURON_*(순수, 한 곳). 제품 이름을 neuron으로 바꾸며(대화 a8fe8b361c0f232a2817) 바깥(자리·Actions)이 새 이름으로 줄 수 있게 한다.
 * 안쪽은 아직 옛 이름(DNA_*)으로 읽고 쓴다: 입구마다 이 함수를 한 번 불러 새 이름을 옛 이름으로 옮기고 새 이름은 지운다.
 * 지우는 까닭: neuron이 아래 프로세스에 옛 이름으로 덮어쓰거나 지운 값을, 남은 새 이름이 아래 입구에서 되살리지 않게(옮기기는 늘 한쪽으로만).
 * 둘 다 있으면 옛 이름이 이긴다: 안쪽(neuron 자신)이 아래 프로세스에 쓰는 이름이 옛 이름이라서.
 * 목록 밖의 NEURON_*(NEURON_KEY·NEURON_SERVICE_URL 같은 neuron 서비스 이름)는 건드리지 않는다. Actions 비밀(DNA_APP_*)·재기 싱크 이름(끼운 싱크가 env 칸으로 정한다)은 3단계에서 따로 옮긴다.
 * 조직 값(DNA_ORG·DNA_ORG_CHANGE)도 3단계에 neuron을 부르는 자리와 함께 옮긴다: 자리는 neuron을 부를 때마다 물려받은 DNA_ORG·DNA_ORG_CHANGE를 떼고 제 값을 넣는데,
 * 여기서 NEURON_ORG_CHANGE를 옮기면 뗀 허락이 되살아난다(대화 242a3af2708cf97e255a 차례 7)
 * 안쪽이 이미 새 이름으로 읽는 것(목록의 NEURON_*, 지금은 Notion 열쇠)은 거꾸로 옮긴다: 바깥이 아직 옛 이름으로 주면 새 이름으로. 같은 까닭으로 한쪽으로만 옮기고, 둘 다 있으면 안쪽 이름이 이긴다
 * 꾸러미 읽기 토큰만은 옮기지 않고 두 이름을 다 채운다(fillBothNames): 읽는 쪽이 neuron이 아니라 저장소마다 커밋된 .npmrc의 ${이름}이라, 한쪽을 지우면 아직 다른 이름을 적은 저장소가 401로 막힌다
 * @until 2027-03-31 3단계(바깥이 새 이름만 줌)에서 안쪽 이름을 NEURON_*로 바꾸고 이 옮기기를 걷는다
 * @intent principle:meta.versioned@2 principle:code.one-implementation@1
 */

/** 두 이름으로 받는 환경 변수의 안쪽 이름들(neuron이 읽는 이름). 다른 이름은 앞의 DNA_와 NEURON_을 맞바꾼 것(takeNewEnvNames 한 곳에서 바꾼다) */
export const RENAMED_ENV = [
  "DNA_AGENT_ID", "DNA_APP_TOKEN", "DNA_BOOT", "DNA_CLAUDE_BIN", "DNA_CODEX_BIN", "DNA_CODEX_SYSTEM_DIR", "DNA_CODEX_WORKSPACE",
  "DNA_FLOOR_BASE", "DNA_GEMINI_BIN", "DNA_GROK_BIN", "DNA_HARNESS", "DNA_HOME", "DNA_HOOK_BUDGET", "DNA_HOOK_DEADLINE", "DNA_HOOK_ENDS",
  "DNA_HOOK_FIRST", "DNA_KEY_IDS", "DNA_PACKAGE_DIR", "DNA_PI_BIN", "DNA_PROJECT",
  "DNA_REPO_SEEN", "DNA_SECRETS", "DNA_SELFTEST", "DNA_SESSION", "DNA_SESSION_CONFIG", "DNA_SESSION_DIR", "DNA_SETUP_KEY", "DNA_SQL_KEY",
  "DNA_START_LEDGER", "DNA_START_PROOF", "DNA_START_PROOF_OPEN", "DNA_TIMING", "DNA_TRACE", "DNA_VERSION",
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

/** 두 이름을 다 채우는 환경 변수의 짝(꾸러미 읽기 토큰): 새 이름, 옛 이름 */
export const BOTH_ENV: readonly (readonly [string, string])[] = [["NEURON_NPM_TOKEN", "DNA_NPM_TOKEN"]];

/** 입구에서 한 번(env를 바꾼다): 짝의 한쪽만 왔으면 다른 쪽도 같은 값으로 채운다. 둘 다 왔거나 둘 다 없으면 그대로. 빈 글은 안 온 것으로 본다(Actions는 없는 비밀을 빈 글로 준다). 만든 스크립트에도 옮겨 싣는다 */
export function fillBothNames(env: Record<string, string | undefined>, pairs: readonly (readonly [string, string])[]): void {
  for (const [a, b] of pairs) {
    if (!env[a] && env[b]) env[a] = env[b];
    if (!env[b] && env[a]) env[b] = env[a];
  }
}
