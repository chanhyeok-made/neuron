/**
 * 작업 단위 돌아보기(순수): 한 일 동안 어느 규칙 글이 실렸고 어느 규칙이 샜나를 모아, 샌 까닭마다 고칠 곳을 낸다.
 * 시간(2주)이 아니라 일 하나가 단위다: 일을 끝낼 때 `npx neuron review`로 돌아보고, 고칠 것을 원천에 올리고, 다음 일에서 다시 본다(2026-11-03).
 * 기록은 기기 안의 세션 기록(훅·`neuron leak`이 한 줄씩 더한다)이고 코드·대화 내용은 담지 않는다: 규칙 파일 경로·규칙 id·까닭·시각만
 * @intent rule:neuron.measure-events@1 rule:neuron.checks-guard@1 rule:neuron.fix-generator@1
 */
import { type EventDraft, type LeakCause, type Shape, UNKNOWN_RULE } from "./event";
import { NEURON_CLI } from "../../contracts/cli";
import { PRODUCT } from "../../contracts/neuron-package";

/** 스크립트에 옮겨 실을 때 함께 싣는 이름(이 파일 이름으로 둔다) */
const UNKNOWN = UNKNOWN_RULE;
// 입구 스크립트에 함수째 실리므로 가져온 이름 대신 값으로 싣는 이름(WORK_NAMES)
const CLI = NEURON_CLI;

/** 세션 기록 한 줄: 규칙 글이 실림(Claude InstructionsLoaded) · 색인에서 본문을 연 때(재기 훅) · 교정 묻기 훅이 물은 때(예전 판) · 샌 것(`neuron leak`, of는 샌 때: 지킴 장치가 막은 순간이나 --at) · 돌아본 때(그 앞은 지난 일) · 지시 글 재기를 돌린 때(`neuron eval`: 끝 훅 learn이 보고했나 묻는다) */
export type WorkLine =
  | { t: "loaded"; at: string; file: string; reason: string; trigger?: string }
  | { t: "asked"; at: string }
  | { t: "opened"; at: string; rule: string }
  | { t: "leaked"; at: string; rule: string; cause: LeakCause; of?: string }
  | { t: "reviewed"; at: string }
  | { t: "reminded"; at: string }
  | { t: "eval"; at: string; about: string; model: string };

/** 세션 기록을 두는 곳(기기의 임시 폴더 아래)과 파일 이름: 세션 id에서 글자만 남긴다 */
export const WORK_DIR = "dna-work";
export function workFileOf(session: string): string { return `${session.replace(/[^\w-]/g, "_")}.jsonl`; }
/** 이 세션의 기록 파일: 세션 id(훅 입력·하네스가 알려 준 것)가 있으면 그것, 없으면 가장 최근에 쓴 기록(listed: 이름·고친 때) */
export function workFileFor(session: string | undefined, listed: readonly { name: string; at: number }[]): string {
  if (session) return workFileOf(session);
  const newest = listed.filter((x) => x.name.endsWith(".jsonl")).sort((a, b) => b.at - a.at)[0];
  return newest?.name ?? workFileOf("none");
}

/** 기록 글 → 줄(못 읽는 줄은 건너뛴다: 훅이 반쯤 쓴 줄이 돌아보기를 막지 않게) */
export function workLinesOf(text: string): WorkLine[] {
  return text.split("\n").flatMap((l) => {
    if (!l.trim()) return [];
    try {
      const x = JSON.parse(l) as WorkLine;
      return x && (x.t === "loaded" || x.t === "asked" || x.t === "opened" || x.t === "leaked" || x.t === "reviewed" || x.t === "reminded" || x.t === "eval") ? [x] : [];
    } catch { return []; }
  });
}

/** 지난 돌아보기 뒤의 줄(작업 단위 하나) */
export function sinceLastReview(lines: readonly WorkLine[]): WorkLine[] {
  const i = lines.map((l) => l.t).lastIndexOf("reviewed");
  return lines.slice(i + 1);
}

/** 규칙 글에서 의도 id(`종류:이름`)를 읽는다(.claude/rules/dna/*.md의 색인 줄) */
export function ruleIdsIn(text: string): string[] { return [...new Set([...text.matchAll(/`((?:rule|principle|context|concept|command):[a-z0-9][a-z0-9.-]*)`/g)].map((m) => m[1]!))]; }

/** 샌 까닭마다 고칠 곳(meta.measure: missing 원천에 더하기 · unfound 자리 고치기 · misread 문장 고치고 판 올리기 · ignored 검사로 옮기기) */
export const FIX_OF: Record<LeakCause, string> = {
  missing: "원천에 행을 더해요(저장소 규칙은 그 저장소 원천, 전역 규칙은 `" + CLI + " propose`)",
  unfound: "자리를 고쳐요(실리는 때·경로를 바꾸거나 한 줄을 앞으로)",
  misread: "문장을 고치고 판을 올려요",
  ignored: `검사로 옮겨요(훅·${PRODUCT} 검사·시험)`,
};

/**
 * 샌 일과 견준 차례: before(샌 때 앞에 있었음) · after(샌 때나 샌 기록 뒤에만) · unknown(있었지만 샌 일보다 앞인지 모름) · no(없었음).
 * 샌 때(of)는 지킴 장치가 막은 그 순간이나 적는 이가 준 시각이다. 없으면 샌 기록 시각은 샌 일보다 늦다는 것만 안다(사람이 고쳐 준 뒤에 적는다)
 */
export type LeakOrder = "before" | "after" | "unknown" | "no";
export const LEAK_ORDERS = { before: "샌 때 앞", after: "샌 뒤에만", unknown: "차례 모름" } as const;

/** 샌 때 읽기(순수): UTC ISO 시각(끝이 Z, 기록의 at과 같은 꼴로 맞춰 글자로 견준다)만, 지금보다 늦으면 안 된다. 비면 null(샌 때 모름), 틀리면 왜 틀렸는지 */
export function leakMomentOf(raw: string | undefined, now: string): { of: string | null } | { error: string } {
  if (raw === undefined || raw === "") return { of: null };
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?Z$/.exec(raw);
  if (!m) return { error: `샌 때는 UTC ISO 시각으로 줘요(예: 2026-11-10T01:23:00Z): ${raw}` };
  const of = `${m[1]}:${m[2] ?? "00"}.${(m[3] ?? "").padEnd(3, "0")}Z`;
  return of > now ? { error: `샌 때가 지금보다 늦어요: ${of}` } : { of };
}

/** 샌 규칙 하나를 적어 달라는 것(명령·MCP·제보 닫기가 같은 모양으로 준다) */
export type LeakAsk = { rule: string; cause: string | undefined; at?: string; ref?: string; fixed?: string; fixedAt?: string };

/**
 * 샌 규칙 하나(`neuron leak`과 입구 스크립트의 leak이 같이 쓰는 구현): 기기 기록 줄과 재기 초안(출처는 부른 쪽이 붙인다).
 * at은 샌(고장이 난) 때, ref는 어느 고장·실수에서 샜나(같은 규칙·같은 ref는 고장 하나로 센다: 재발 수), fixed는 반영한 곳(고침 PR·바뀐 기록·검사)이다.
 * 반영한 때는 fixedAt(`--fixed-at`, 고친 PR이 합쳐진 때 같은 사실)이고, 없으면 적은 때다: 늦게 몰아 적은 반영이 걸린 때를 부풀리지 않게(2026-11-27, 전화 대화 ee2eebb41080282e7d9e 차례 5).
 * 반영을 나중에 했으면 같은 ref로 `--fixed`를 붙여 다시 적는다: 같은 고장이라 한 번으로 센다(질문 roots)
 * @intent principle:meta.measure@3 principle:data.facts-only@3 principle:data.fail-loudly@1
 */
export function leakOf(x: LeakAsk & { rev?: number }, now: string, S: Shape): { error: string } | { line: WorkLine; draft: Record<string, unknown> } {
  if (!(x.rule === S.unknownRule || new RegExp(S.ruleId).test(x.rule))) return { error: `규칙 id 모양이 아니에요: ${x.rule || "(없음)"}(규칙이 없었으면 ${S.unknownRule} --cause missing)` };
  if (!(S.causes as readonly string[]).includes(x.cause ?? "")) return { error: `샌 까닭(--cause)은 ${S.causes.join("|")} 가운데 하나예요: ${x.cause ?? "(없음)"}` };
  const moment = leakMomentOf(x.at, now);
  if ("error" in moment) return moment;
  const REF = new RegExp(S.types.ref.re);
  for (const [flag, v] of [["ref", x.ref], ["fixed", x.fixed]] as const) {
    if (v !== undefined && !REF.test(v)) return { error: `--${flag}은 id·주소 모양(대화 id, 대화#차례, 점검 id, PR 주소)이어야 해요: ${v.slice(0, 60)}` };
  }
  if (x.fixedAt !== undefined && x.fixed === undefined) return { error: "반영한 때(--fixed-at)는 반영한 곳(--fixed)과 함께 줘요" };
  const done = leakMomentOf(x.fixedAt, now);
  if ("error" in done) return { error: done.error.replace("샌 때", "반영한 때") };
  if (done.of && moment.of && done.of < moment.of) return { error: `반영한 때(${done.of})가 샌 때(${moment.of})보다 일러요` };
  const cause = x.cause as LeakCause;
  return {
    line: { t: "leaked", at: now, rule: x.rule, cause, ...(moment.of ? { of: moment.of } : {}) },
    draft: { kind: "rule.leaked", rule: x.rule, cause, ...(x.rev ? { rev: x.rev } : {}), ...(moment.of ? { happened: moment.of } : {}), ...(x.ref ? { ref: x.ref } : {}), ...(x.fixed ? { fixed: x.fixed } : {}), ...(done.of ? { fixed_at: done.of } : {}) },
  };
}

export type Review = {
  loaded: { file: string; reason: string; rules: string[] }[];
  /** 색인에서 본문을 연 의도(처음 연 차례, 한 번씩) */
  opened: string[];
  /** 교정 묻기 훅이 "샌 것이면 적어요"를 넣은 횟수(예전 판의 기록): 물었는데 적은 게 없으면 놓친 교정인지 다시 본다 */
  asked: number;
  leaks: { rule: string; cause: LeakCause; loaded: LeakOrder; opened: LeakOrder; fix: string }[];
};

/**
 * 돌아보기(순수, 기록의 시각으로 견준다): 실린 규칙 글(파일마다 한 번)과 샌 규칙.
 * 샌 줄마다 그 규칙 글이 실린 때·본문을 연 때를 샌 때와 견준 차례(LeakOrder)로 가르고, 못 찾은(unfound) 규칙은 그 차례로 고칠 곳을 고른다.
 * 샌 뒤에 실린 것을 "실렸는데 못 찾음"으로, 차례를 모르는 것을 단정해 진단하지 않는다(기록 줄 차례가 아니라 시각: 샌 기록은 나중에 적기도 한다)
 */
export function reviewOf(lines: readonly WorkLine[], idsOf: (file: string) => readonly string[]): Review {
  const seen = new Map<string, { file: string; reason: string; rules: string[] }>();
  for (const l of lines) if (l.t === "loaded" && !seen.has(l.file)) seen.set(l.file, { file: l.file, reason: l.reason, rules: [...idsOf(l.file)] });
  const loaded = [...seen.values()];
  const rulesOf = new Map(loaded.map((x) => [x.file, x.rules]));
  const opened = [...new Set(lines.flatMap((l) => (l.t === "opened" ? [l.rule] : [])))];
  const times = (hit: (l: WorkLine) => boolean) => lines.flatMap((l) => (hit(l) ? [l.at] : []));
  // of가 있으면 그 앞인지 뒤인지 안다. 없으면 샌 기록(recorded) 뒤에만 있었을 때만 뒤라고 안다
  const order = (marks: readonly string[], of: string | undefined, recorded: string): LeakOrder => {
    if (!marks.length) return "no";
    if (of && marks.some((t) => t < of)) return "before";
    if (marks.every((t) => t > (of ?? recorded))) return "after";
    return "unknown";
  };
  const leaks = lines.flatMap((l) => (l.t === "leaked" ? [l] : [])).map(({ rule, cause, at, of }) => {
    const wasLoaded = order(times((l) => l.t === "loaded" && (rulesOf.get(l.file) ?? []).includes(rule)), of, at);
    const wasOpened = order(times((l) => l.t === "opened" && l.rule === rule), of, at);
    const fix = cause !== "unfound" ? FIX_OF[cause]
      : wasOpened === "before" ? "샌 때 앞에 본문을 열었는데 샜어요: 못 찾은 게 아니라 잘못 읽은 것에 가까워요. 문장을 고치고 판을 올려요"
      : wasLoaded === "before" ? "샌 때 앞에 실렸는데 못 찾았어요: 문장을 짧게 하거나 한 줄을 앞으로 옮겨요(판 올리기)"
      : wasLoaded === "unknown" || wasOpened === "unknown" ? "실렸지만 샌 일보다 앞인지 몰라요(샌 때가 적히지 않았어요): 단정하지 말고 작업 흔적에서 차례를 보고, 알면 --at으로 샌 때를 적어 다시 돌아봐요"
      : rule === UNKNOWN ? FIX_OF[cause]
      : wasLoaded === "after" ? "샌 뒤에야 실렸어요: 실리는 때·경로를 앞당겨요"
      : "실리지 않았어요: 실리는 때·경로를 고쳐요";
    return { rule, cause, loaded: wasLoaded, opened: wasOpened, fix };
  });
  return { loaded, opened, asked: lines.filter((l) => l.t === "asked").length, leaks };
}

/** 돌아보기 글(일을 끝낼 때 보고 작업 문서의 "돌아보기"에 옮긴다) */
export function renderReview(r: Review, leak: string): string {
  const out: string[] = ["## 돌아보기"];
  out.push(r.loaded.length ? `실린 규칙 글 ${r.loaded.length}개:` : "이 일에서 따로 실린 규칙 글은 없어요(늘 싣는 글만 읽었어요).");
  for (const x of r.loaded) out.push(`- ${x.file} (${x.reason})${x.rules.length ? `: ${x.rules.join(", ")}` : ""}`);
  if (r.opened.length) out.push(`색인에서 본문을 연 의도 ${r.opened.length}개: ${r.opened.join(", ")}`);
  if (r.asked) out.push(`사람 말이 고쳐 주는 말투라 ${r.asked}번 물었어요.`);
  if (!r.leaks.length && r.asked) out.push("", `물었는데 적은 샌 규칙이 없어요. 그 말들이 규칙과 상관없었는지 다시 보고, 샌 것이면 지금 \`${leak}\`으로 적고 다시 돌아봐요.`);
  else if (!r.leaks.length) out.push("", `샌 규칙은 없어요. 사람이 고쳐 준 것이 있었는데 적지 않았으면 지금 \`${leak}\`으로 적고 다시 돌아봐요.`);
  else {
    out.push("", `샌 규칙 ${r.leaks.length}개, 고칠 곳:`);
    const mark = (o: LeakOrder, what: string) => (o === "no" ? "" : `, ${what}(${LEAK_ORDERS[o]})`);
    for (const l of r.leaks) out.push(`- ${l.rule} (${l.cause}${mark(l.loaded, "실림")}${mark(l.opened, "열었음")}): ${l.fix}`);
    out.push("", "고칠 것은 이 일 안에서 원천을 고치거나, 다음 일로 남기면 제보(`" + CLI + " feedback`)·제안(`" + CLI + " propose`)으로 올려요. 다음 일의 돌아보기에서 같은 규칙이 다시 새는지 봐요.");
  }
  return out.join("\n");
}

/** 돌아보기에서 보낼 물음 이벤트: 교정 묻기 훅이 물은 만큼 correction.asked(샌 것과 견줄 분모, 훅은 보내지 않고 기록만 한다) */
export function askedDrafts(r: Review): EventDraft[] {
  return Array.from({ length: r.asked }, () => ({ kind: "correction.asked" as const, source: "hook" as const }));
}

/** 돌아보기를 스크립트에 옮겨 실을 때: 함수들과 함께 싣는 이름 */
export const WORK_FUNCTIONS = [workFileOf, workFileFor, workLinesOf, sinceLastReview, ruleIdsIn, leakMomentOf, leakOf, reviewOf, renderReview, askedDrafts] as const;
export const WORK_NAMES = { UNKNOWN, CLI, FIX_OF, LEAK_ORDERS } as const;
