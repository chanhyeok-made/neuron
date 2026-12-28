/**
 * 데이터로 받은 선언(--declared <파일>): 선언 파일(<제품>.config.ts)은 코드라, 가두기 밖에서 열쇠와 함께 도는 명령이 그것을 실행하면
 * 세션이 고친 코드가 밖에서 돈다. 그래서 선언을 가둔 채 한 번 풀어(neuron declared --json) JSON으로 받고, 밖의 명령은 그 JSON만 읽는다
 * (조정, 전화 대화 6b030d757eaf28ccc22b 차례 12·14, 2026-11-13). 순수 층
 * @intent principle:data.fail-loudly@1
 */
import type { SourceKinds } from "./source-config";

/** 선언 값이 JSON으로 그대로 옮겨지나: 옮기면 사라지거나 바뀌는 값(함수·정규식·undefined·bigint·Date·Map 등)이 있는 자리마다 한 줄 */
export function declaredJsonProblems(value: unknown, at = "선언"): string[] {
  if (value === null || typeof value === "string" || typeof value === "boolean") return [];
  if (typeof value === "number") return Number.isFinite(value) ? [] : [`${at}: 유한한 수가 아니에요(${String(value)})`];
  if (Array.isArray(value)) return value.flatMap((v, i) => declaredJsonProblems(v, `${at}[${i}]`));
  if (typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return [`${at}: 그냥 객체가 아니에요(${(value as object).constructor?.name ?? "?"})`];
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => (v === undefined ? [] : declaredJsonProblems(v, `${at}.${k}`)));
  }
  return [`${at}: JSON으로 옮길 수 없는 값이에요(${typeof value})`];
}

/** 선언 → JSON 글(neuron declared --json): 옮길 수 없는 값이 있으면 짐작해 버리지 않고 까닭을 돌려준다 */
export function declaredJsonOf(config: unknown): { ok: true; text: string } | { ok: false; problems: string[] } {
  const problems = declaredJsonProblems(config);
  return problems.length ? { ok: false, problems } : { ok: true, text: JSON.stringify(config) };
}

/**
 * --declared를 받는 명령: 가두기 밖에서 도는 세우기 걸음만. 선언 값을 명령으로 돌리는 걸음(apply의 derive·update·secrets 등)은 받지 않는다:
 * 가둔 채 뽑은 JSON은 세션이 정할 수 있는 값이라, 밖의 걸음이 그 값을 돌릴 명령으로 쓰면 같은 구멍이다(차례 16).
 * 이 걸음들은 선언 값을 실행하지 않는다: 훅 명령은 세션 안에서만 돌고, 쓰는 곳은 자리 안으로 묶인다(adapters/node-files)
 */
export const DECLARED_COMMANDS: readonly string[] = ["prepare", "requires", "rules", "project-key", "install-hooks"];

/** 선언 없는 자리(projectId로 세운 자리)의 declared --json 답: null. 받는 쪽은 --declared에 그대로 주면 선언 없는 자리로 돈다 */
export const NO_DECLARATION = "null";

/** JSON 글 → 선언(--declared): null이면 선언 없는 자리, 아니면 객체이고 project.name이 있어야 한다. 나머지 모양은 선언 검사(problemsOf)가 본다 */
export function parseDeclared(text: string): { ok: true; config: unknown | null } | { ok: false; error: string } {
  let v: unknown;
  try { v = JSON.parse(text); } catch (e) { return { ok: false, error: `JSON이 아니에요(${(e as Error).message})` }; }
  if (v === null) return { ok: true, config: null };
  if (typeof v !== "object" || Array.isArray(v)) return { ok: false, error: "선언은 객체(또는 선언 없는 자리의 null)여야 해요" };
  const name = (v as { project?: { name?: unknown } }).project?.name;
  if (typeof name !== "string" || !name) return { ok: false, error: "project.name이 없어요" };
  return { ok: true, config: v };
}

/**
 * 데이터로 받은 선언에서 밖의 걸음이 비밀을 들고 갈 곳(차례 16): 세션이 정할 수 있는 값이라, 주소·키 env 이름은 neuron이 아는 것만 받는다.
 * 원천은 그 종류가 아는 값만(종류 표의 trustProblems, 모르는 종류는 받지 않는다), 재기는 선언으로 바꿀 칸이 없고(보낼 곳은 코드의 재기 싱크 하나, 0.301.0),
 * 작업 기록 묶음은 조립 지점이 준 주소(worklogOrigins)만, 세션 시작 글의 길은 원천 위 길만.
 * 어긋난 칸마다 한 줄(없으면 빈 목록). 가둔 세션이 고친 값이 밖에서 진짜 키를 다른 곳으로 보내지 않게 한다
 */
export function declaredTrustProblems(c: unknown, kinds: SourceKinds, worklogOrigins: readonly string[]): string[] {
  if (!c || typeof c !== "object") return [];
  const d = c as { intent?: { source?: Record<string, unknown> }; worklog?: { origin?: unknown }; session?: { memory?: Record<string, unknown>; brief?: Record<string, unknown> } };
  const out: string[] = [];
  const bare = (v: unknown) => (typeof v === "string" ? v.replace(/\/+$/, "") : v);
  const only = (at: string, v: unknown, ok: readonly unknown[]) => { if (v !== undefined && !ok.includes(bare(v))) out.push(`${at}(${String(v)})는 데이터로 받은 선언에서 바꿀 수 없어요(받는 값: ${ok.filter((x) => x !== undefined).join("·")})`); };
  const path = (at: string, v: unknown) => { if (v !== undefined && (typeof v !== "string" || !v.startsWith("/") || v.startsWith("//"))) out.push(`${at}(${String(v)})는 "/"로 시작하는 원천 위 길이어야 해요("//"는 안 돼요)`); };
  const s = d.intent?.source;
  if (s) {
    const kind = s.kind ?? kinds.default;
    const k = typeof kind === "string" ? kinds.kinds[kind] : undefined;
    if (!k) out.push(`intent.source.kind(${String(kind)})는 이 판이 아는 원천 종류가 아니에요(받는 값: ${Object.keys(kinds.kinds).join("·")})`);
    else out.push(...k.trustProblems(s, "intent.source"));
  }
  only("worklog.origin", d.worklog?.origin, worklogOrigins);
  path("session.brief.path", d.session?.brief?.path);
  return out;
}
