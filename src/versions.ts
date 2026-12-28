/**
 * 판 겹침 판정(순수, 한 곳): PR이 내려는 판은 main의 판보다 커야 하고 그 태그가 아직 없어야 한다.
 * 두 PR이 같은 판(예: 0.360.0 → 0.361.0)으로 올리면 git은 같은 줄 바꿈이라 충돌 없이 합치고, 태그만 보는 PR 검사는 둘 다 초록이었다.
 * 뒤에 합친 쪽은 main의 태그 단계에서야 빨강이 되고 그 내용은 한 판 늦게 나갔다(2026-11-04 #89, 2026-11-18 #526·#528).
 * 그래서 같은 판정을 두 자리에서 부른다(src/version-gate.ts): PR 검사(합치는 커밋의 판 대 지금 main의 판)와
 * main에 새 판이 들어온 때 열린 PR마다(머리의 판 대 새 main의 판) 판 겹침 상태를 다는 일. 뒤의 것이 이미 초록이던 PR을 합치기 전에 빨강으로 바꾼다.
 * @intent principle:meta.check-over-memory@2 principle:code.same-check@1 principle:data.fail-loudly@1 principle:meta.trigger-over-timer@1
 */

/** 판 x.y.z(앞뒤 붙임 없음). 다른 모양은 판정하지 않고 null */
export type Version = readonly [number, number, number];

export function parseVersion(s: string): Version | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(s.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** a가 b보다 크면 양수, 같으면 0, 작으면 음수 */
export function compareVersions(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** 판 올림 PR의 가지: release 일이 겹친 판을 다음 빈 판으로 올린 커밋을 여기 밀어 PR을 연다 */
export const BUMP_BRANCH = "neuron/version-bump";

/** 판 겹침 상태의 이름(main이 열린 PR 머리에 다는 커밋 상태) */
export const CLASH_CONTEXT = "판 겹침";

/**
 * 이 판으로 합쳐도 되나: 안 되면 까닭(한 줄), 되면 null.
 * `taken`은 그 판의 태그가 이미 있나(모르면 undefined: main 판보다 큰지만 본다)
 */
export function versionClash(version: string, mainVersion: string, taken?: boolean): string | null {
  const v = parseVersion(version);
  const m = parseVersion(mainVersion);
  if (!v) return `판 "${version}"을 읽지 못했어요(x.y.z 모양이어야 해요)`;
  if (!m) return `main의 판 "${mainVersion}"을 읽지 못했어요(x.y.z 모양이어야 해요)`;
  const c = compareVersions(v, m);
  if (c === 0) return `판 ${version}이 main의 판과 같아요: 다른 PR이 먼저 이 판으로 합쳤거나 판을 올리지 않았어요. main을 받고 package.json 판을 ${bumped(m)} 이상으로 올려요`;
  if (c < 0) return `판 ${version}이 main의 판 ${mainVersion}보다 낮아요: main을 받고 package.json 판을 ${bumped(m)} 이상으로 올려요`;
  if (taken) return `v${version} 태그가 이미 있어요: package.json 판을 올려요. 그대로 합치면 main의 태그 단계가 빨강이 돼요`;
  return null;
}

/** main 판 다음의 작은 판(알림 글에 쓰는 예) */
function bumped(m: Version): string {
  return `${m[0]}.${m[1] + 1}.0`;
}

/**
 * 열린 PR 머리에 다는 판 겹침 상태(GitHub 커밋 상태의 state·description, 설명은 140자까지).
 * `forkVersion`은 PR이 갈라진 커밋의 판: PR마다 판을 올리니 이것이 main의 판과 다르면 양쪽이 같은 판 줄을 바꿔, 머리의 판이 더 커도 git이 합치지 못한다.
 * 모르면 null이고 그때는 머리와 main만 견준다
 */
export function clashStatus(headVersion: string | null, mainVersion: string, forkVersion: string | null = null): { state: "success" | "failure"; description: string } {
  const problem = headVersion === null ? "PR 머리의 package.json에서 판을 읽지 못했어요" : versionClash(headVersion, mainVersion);
  if (problem) return { state: "failure", description: clip(problem) };
  if (forkVersion !== null && forkVersion !== mainVersion) return { state: "failure", description: clip(`main의 판이 ${forkVersion}에서 ${mainVersion}으로 바뀌어 판 줄이 충돌해요: main을 받고 다시 밀어요`) };
  return { state: "success", description: clip(`판 ${headVersion}이 main의 판 ${mainVersion}보다 커요`) };
}

const clip = (s: string) => (s.length <= 140 ? s : `${s.slice(0, 139)}…`);

/**
 * main에 들어온 커밋을 어떤 판으로 내나(release 일, 순수). 판 겹침 검사는 합치기 전에 보지만, 몇 초 사이로 같은 판의 두 PR이 합쳐지면
 * (2026-11-18 #533·#534가 7초 사이로 둘 다 0.367.0) 뒤의 것은 태그가 이미 다른 커밋에 있어 새 판으로 나가지 못했다.
 * 관리자 설정(합치기 전 main과 맞춤) 없이 그 틈을 닫으려고, 겹친 커밋이 main 머리이면 다음 빈 판으로 스스로 올린다(사람이 판만 올리는 PR을 다시 낼 일이 없다).
 * 올린 커밋은 main에 바로 밀지 않고 판 올림 PR(BUMP_BRANCH)로 연다: main에 드는 길은 PR 하나라서 필수 검사가 걸려도 막히지 않는다.
 * 그 PR은 손 PR 합치기(.github/workflows/hands-merge.yml)가 검사가 모두 초록일 때 합치고, 합친 커밋은 빈 판이라 보통 태그(tag)로 나간다(2026-11-21 대화 a9c6305751aff843a49e).
 * - tagAt: 이 판의 태그가 가리키는 커밋(없으면 null)
 * - sha: 이 일이 도는 커밋, head: 지금 main 머리
 * - taken: 그 판의 태그가 이미 있나
 * 머리가 아니면(뒤에 다른 커밋이 합쳐졌으면) 이 커밋의 내용은 그 뒤 커밋의 판에 실려 나가니 따로 내지 않는다(carried)
 */
export type ReleaseStep =
  | { kind: "tag"; version: string }
  | { kind: "already"; version: string }
  | { kind: "bump"; from: string; version: string }
  | { kind: "carried"; version: string; head: string }
  | { kind: "bad"; problem: string };

export function releaseStep(o: { version: string; tagAt: string | null; sha: string; head: string; taken: (version: string) => boolean }): ReleaseStep {
  const v = parseVersion(o.version);
  if (!v) return { kind: "bad", problem: `판 "${o.version}"을 읽지 못했어요(x.y.z 모양이어야 해요)` };
  if (o.tagAt === null) return { kind: "tag", version: o.version };
  if (o.tagAt === o.sha) return { kind: "already", version: o.version };
  if (o.head !== o.sha) return { kind: "carried", version: o.version, head: o.head };
  return { kind: "bump", from: o.version, version: nextFree(v, o.taken) };
}

/**
 * main에 들어온 커밋이 합친 PR에서 이미 시험한 것인가(순수): 트리가 PR 머리와 같고, 그 머리에서 names의 검사마다 하나 이상 있고 모두 초록일 때만 참이다.
 * 같은 이름의 검사가 여러 워크플로에 있으면 모두 본다. 모르는 것(PR 없음·검사 없음·도는 중)은 거짓이라 main에서 다시 돌린다
 * @intent principle:data.fail-loudly@1
 */
export function provenByPull(o: { tree: string; headTree: string | null; names: readonly string[]; checks: readonly { name: string; conclusion: string | null }[] }): boolean {
  if (!o.tree || o.tree !== o.headTree || !o.names.length) return false;
  return o.names.every((n) => { const of = o.checks.filter((c) => c.name === n); return of.length > 0 && of.every((c) => c.conclusion === "success"); });
}

/** 작은 판(가운데 자리)을 하나씩 올려 태그가 아직 없는 첫 판(PR이 판을 올리는 꼴과 같다) */
function nextFree(v: Version, taken: (version: string) => boolean): string {
  for (let minor = v[1] + 1; ; minor++) {
    const s = `${v[0]}.${minor}.0`;
    if (!taken(s)) return s;
  }
}
