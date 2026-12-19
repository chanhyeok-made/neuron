/**
 * 층이 한 일 → 재기 초안(순수). 층의 코드는 재기를 모르고 제 결과만 돌려준다: 조립 지점이 그 결과를 이 함수로 옮겨 추적에 적는다(떼어도 층 코드는 그대로).
 * 받는 모양은 구조로만 적는다(층의 타입을 가져오지 않는다). 싣는 것은 열거·수뿐이다(경로·글은 싣지 않는다)
 * @intent rule:dna.measure-events@1 principle:code.ports-adapters@1
 */
import { CI_JOBS, COMMANDS, type DRAW_FALLBACKS, type DRAW_VIAS, type EventDraft, OUTCOMES, READ_CAUSES } from "./event";

/** dna 명령 하나(뿌리 span): 명령 이름(모르면 other) · 끝난 코드 */
export function commandOf(name: string | undefined, exit: number, sub?: string): EventDraft {
  // 아래 명령까지 재는 것(선반 배움의 엶·남김·놓침: shelf-show·learn-find…)은 그 이름으로, 나머지는 명령 이름으로
  const named = (COMMANDS as readonly string[]).includes(`${name}-${sub}`) ? `${name}-${sub}` : (name ?? "");
  const command = (COMMANDS as readonly string[]).includes(named) ? (named as (typeof COMMANDS)[number]) : "other";
  return { kind: "command.ran", source: "cli", command, exit: Number.isInteger(exit) && exit >= 0 ? exit : 1 };
}

/**
 * 세우기(prepare) 결과 → setup.prepared: 건너뜀(세션 프로젝트가 아님) · 실패 · 옛 글로 열림(네트워크) · 세움 · 같아서 둠.
 * 까닭은 원천을 못 읽은 까닭(있을 때만). changed는 세우거나 걷은 파일 수.
 * served: 원천에 묻지 않고 기기의 사본으로 답한 문서들(문서마다 그 사본을 읽은 때) → 수와 가장 오래된 나이(초). now는 그 나이를 잰 때.
 * 띄우는 쪽이 앞 준비를 건너뛰었는지 몰라도 시작 훅의 이 칸으로 사본이 얼마나 낡았나를 가른다(전화 대화 56be89deb4e207daa3f5 차례 17).
 * checked: served 가운데 원천의 표로 확인하고 쓴 수(사본 층이 그 때를 확인한 때로 준다, 2026-11-26 바뀌었나 묻기). hook: 하네스 훅으로 불렸으면(prepare --hook) 그 때
 */
export function preparedOf(r: { problems: readonly string[]; changes: readonly unknown[]; skipped?: string; partial?: readonly string[] }, cause?: string, served: { reads: readonly number[]; checked?: number; now: number; hook?: boolean } = { reads: [], now: 0 }, draw?: { via: (typeof DRAW_VIAS)[number]; fallback?: (typeof DRAW_FALLBACKS)[number]; status?: number; fellBack: number }): EventDraft {
  const outcome = r.skipped ? "skipped" : r.problems.length ? "failed" : r.partial?.length ? "stale" : r.changes.length ? "made" : "same";
  const reason = (READ_CAUSES as readonly string[]).includes(cause ?? "") ? (cause as (typeof READ_CAUSES)[number]) : undefined;
  const age = served.reads.length ? Math.max(0, Math.round((served.now - Math.min(...served.reads)) / 1000)) : undefined;
  return { kind: "setup.prepared", source: "cli", outcome, changed: r.changes.length, ...(reason ? { reason } : {}), served: served.reads.length, checked: served.checked ?? 0, ...(age !== undefined ? { age } : {}), ...(served.hook ? { hook: "session-start" as const } : {}), ...(draw ? { via: draw.via, ...(draw.fallback ? { fallback: draw.fallback } : {}), ...(draw.status !== undefined ? { httpStatus: draw.status } : {}), fellBack: draw.fellBack } : {}) };
}

/** 맥락 조립(3층) → context.composed: 늘 싣는 의도 수(색인 제외) · 색인으로만 실린 의도 수 · 경로 규칙 수 · 지시 글 글자 수 */
export function composedOf(b: { always: readonly { how: string }[]; onCall: readonly unknown[]; byPath: readonly unknown[] }, chars: number): EventDraft {
  return { kind: "context.composed", source: "cli", always: b.always.filter((x) => x.how !== "index" && x.how !== "skipped").length, indexed: b.always.filter((x) => x.how === "index").length + b.onCall.length, pathRules: b.byPath.length, chars };
}

/** 원천 읽기 집계(한 실행 안): 조립 지점이 원천 어댑터의 읽기마다 더한다 */
export type SourceReads = { docs: number; rows: number; bytes: number; unread: Partial<Record<(typeof READ_CAUSES)[number], number>>; adapter: string };
export const sourceReads = (adapter: string): SourceReads => ({ docs: 0, rows: 0, bytes: 0, unread: {}, adapter });
/** 읽기 하나를 더한다: 읽었으면 문서·행·글 크기(본문과 행 본문의 글자 수), 못 읽었으면 까닭마다(모르면 auth: 키 실패로 본다) */
export function tallyRead(t: SourceReads, r: { ok: true; body: string; rows?: readonly { body: string }[] } | { ok: false; cause?: string }): void {
  if (!r.ok) {
    const c = (READ_CAUSES as readonly string[]).includes(r.cause ?? "") ? (r.cause as (typeof READ_CAUSES)[number]) : "auth";
    t.unread[c] = (t.unread[c] ?? 0) + 1;
    return;
  }
  t.docs += 1;
  t.rows += r.rows?.length ?? 0;
  t.bytes += r.body.length + (r.rows ?? []).reduce((n, x) => n + x.body.length, 0);
}
/** 집계 → source.read(읽은 것이 없으면 없다) */
export const sourceReadOf = (t: SourceReads): EventDraft[] =>
  t.docs || Object.keys(t.unread).length ? [{ kind: "source.read", source: "cli", docs: t.docs, rows: t.rows, bytes: t.bytes, ...(Object.keys(t.unread).length ? { unread: { ...t.unread } } : {}), adapter: t.adapter }] : [];

/** 한 건에 싣는 어긋난 줄의 상한(넘는 줄은 수에만 남는다) */
export const MIRROR_OFFS_MAX = 20;
/** 나란히 쓰기 집계(한 실행 안) → source.mirrored(쓴 것이 없으면 없다). 다르거나 그림자에 못 쓴 것이 하나라도 있으면 failure. 어긋난 줄(marks)은 offs로 싣는다 */
export const sourceMirroredOf = (t: { same: number; differ: number; missed: number; marks?: readonly string[] }): EventDraft[] =>
  t.same + t.differ + t.missed ? [{ kind: "source.mirrored", source: "cli", outcome: t.differ + t.missed ? "failure" : "success", same: t.same, differ: t.differ, missed: t.missed, ...(t.marks?.length ? { offs: t.marks.slice(0, MIRROR_OFFS_MAX) } : {}) }] : [];

/**
 * CI 일 하나의 끝(ci.ran): 일 이름 · GitHub의 job.status(success·failure·cancelled) · 깨운 저장소 수 · 합쳤나. 모르는 일·끝이면 까닭(짐작하지 않는다)
 */
export function ciRanOf(job: string | undefined, status: string | undefined, more: { woke?: number; merged?: boolean } = {}): EventDraft | string {
  if (!(CI_JOBS as readonly string[]).includes(job ?? "")) return `일 이름은 ${CI_JOBS.join("·")} 가운데 하나예요: ${job ?? "없음"}`;
  if (!(OUTCOMES as readonly string[]).includes(status ?? "")) return `--outcome은 ${OUTCOMES.join("·")} 가운데 하나예요(GitHub의 job.status): ${status ?? "없음"}`;
  return { kind: "ci.ran", source: "ci", job: job as (typeof CI_JOBS)[number], outcome: status as (typeof OUTCOMES)[number], ...(more.woke !== undefined ? { woke: more.woke } : {}), ...(more.merged ? { merged: true } : {}) };
}

/**
 * 사람 말 판정 하나(said.settled): `대화#차례`·판정·찾은 길·거르기에 걸렸나·걸린 시간만 싣는다(사람 글 본문은 싣지 않는다, contracts/said).
 * 모양은 checkEvent가 마지막으로 가린다
 */
export function saidSettledOf(s: { said: string; settle: string; found: string; cue: boolean; ms?: number }): EventDraft {
  return { kind: "said.settled", source: "cli", said: s.said, settle: s.settle as EventDraft["settle"], found: s.found as EventDraft["found"], cue: s.cue, ...(s.ms !== undefined ? { ms: s.ms } : {}) };
}

/**
 * 새 그리기 나란히(걸음 2) → render.compared: 자리 원천을 neuron에 들이고(sync) 두 길로 그려 견준(diff) 수. 글·경로는 싣지 않고 수만.
 * success 다름 0 · failure 다름이 있음 · skipped 못 읽은 문서가 있어 견주지 않음(missed에 그 수, 빈 견줌을 같음으로 세지 않는다). hook: 시작 훅이 뒤에서 띄웠으면 그 때
 * @intent principle:code.side-by-side@1 principle:meta.measure@3
 */
export function renderComparedOf(
  sync: { ok: true } | { ok: false; unread: readonly unknown[] },
  diff: { ok: true; files: number; same: number; differ: readonly unknown[]; onlyNow: readonly unknown[]; onlyNeuron: readonly unknown[]; judges: number; judgeDiffer: readonly unknown[]; hookItems?: { onlyModules: readonly unknown[]; onlyItems: readonly unknown[] } } | { ok: false; unreadNow: readonly unknown[]; unreadNeuron: readonly unknown[] } | null,
  hook = false,
): EventDraft {
  const at = hook ? { hook: "session-start" as const } : {};
  if (!sync.ok) return { kind: "render.compared", source: "cli", outcome: "skipped", missed: sync.unread.length, ...at };
  if (!diff) return { kind: "render.compared", source: "cli", outcome: "skipped", missed: 0, ...at };
  if (!diff.ok) return { kind: "render.compared", source: "cli", outcome: "skipped", missed: diff.unreadNow.length + diff.unreadNeuron.length, ...at };
  // 훅 항목 표와 모듈 표의 다름(걸음 6a)도 견줌 실패로 센다: 사건 칸은 늘리지 않는다
  const off = diff.differ.length + diff.onlyNow.length + diff.onlyNeuron.length + diff.judgeDiffer.length + (diff.hookItems ? diff.hookItems.onlyModules.length + diff.hookItems.onlyItems.length : 0);
  return { kind: "render.compared", source: "cli", outcome: off ? "failure" : "success", files: diff.files, same: diff.same, differ: diff.differ.length, onlyNow: diff.onlyNow.length, onlyNeuron: diff.onlyNeuron.length, judged: diff.judges, judgeDiffer: diff.judgeDiffer.length, ...at };
}
