import { PRODUCT } from "./neuron-package";
/**
 * 사람 말 판정의 계약(순수): 사람이 대화에서 원칙·역할·규칙으로 읽히는 말을 하면, 그 글(`<대화>#<차례>`)마다 어디로 갔는지 판정을 하나 남긴다.
 * 판정의 정본은 그 사람 글이 있는 대화 안의 글 하나다(refs에 `said:<대화>#<차례>`): 원천을 바꾼 판정(의도·제안·넘김)만 거기 쓰고, "규칙 아님"은 사람에게 알림이 가지 않게
 * 대화에 쓰지 않고 이 기기의 판정 파일과 재기 이벤트(said.settled)에만 남긴다(조정 2026-11-14, 전화 대화 e5f21f218b536416a43c 차례 11).
 * 원 대화 밖으로 받은 서버 인용은 --said-via로 전달 글을 고른다. 원문 refs를 유지하고 판정 글은 전달 대화에 남긴다.
 * 장부 DB를 두지 않은 까닭: 이식한 저장소 키는 neuron 몫으로 제보함 넣기·목록 읽기만 가져(setup/domain/key-shape.ts) 새 DB를 쓰지도 읽지도 못한다(같은 대화 차례 9).
 * "이 말이 원칙인가"는 딱 갈리지 않아 막는 검사로 두지 않는다. 낱말 거르기(SAID_CUES)는 알릴 후보를 좁히기만 하고, 딱 갈리는 것은 "후보에 판정이 있나" 하나다.
 * 함수는 스스로 완결되어 있다(인자·내장과 같은 파일의 이름만 부른다): 에이전트 입구(.dna/agent.mjs)의 끝 훅에 글로 옮겨 싣는다
 * @intent principle:meta.check-over-memory@2 principle:meta.one-source@3 principle:meta.measure@3 principle:code.decisive-checks@1
 */

/** 판정 글의 refs 머리말: `said:<대화>#<차례>`. 전화망은 뜻을 모르고 그대로 넘긴다(neuron이 정한 약속, 전화망 주인에게 알림) */
export const SAID_PREFIX = "said:";
/** 사람 글 하나를 가리키는 모양(전화 대화 id 20자리와 차례). 재기 이벤트의 칸 모양과 같다 */
export const SAID_REF = "^[A-Za-z0-9]{20}#[1-9][0-9]{0,6}$";
/** 판정: 의도로 넣음 · 제안함 · 남의 층이라 주인에게 넘김 · 규칙 아님 */
export const SAID_SETTLES = ["intent", "proposal", "handed", "not-rule"] as const;
export type SaidSettle = (typeof SAID_SETTLES)[number];
/** 찾은 길: 말한 그때 스스로(self) · 끝 훅이 알린 뒤(hook). 알린 적이 있는 글을 정하면 hook이다 */
export const SAID_FOUND = ["self", "hook"] as const;
export type SaidFound = (typeof SAID_FOUND)[number];
/**
 * 알릴 후보를 고르는 말(정규식 글): 원칙·규칙·역할을 가리키는 낱말과, 늘 그렇게 하라는 바람·지시의 말끝.
 * 넓게 잡는다: 놓친 후보는 장치가 못 찾고, 넓어서 는 후보는 "규칙 아님" 판정(알림 없음)으로 닫힌다. 거르기가 놓친 수는 said.settled의 cue(false)로 잰다
 */
export const SAID_CUES = "원칙|규칙|역할|정책|항상|언제나|매번|늘\\s|앞으로|무조건|반드시|절대|꼭\\s|하지\\s?마|하지\\s?말|말고|지\\s?않[게도]|해야|하도록|되도록|챙기|챙겨|지켜|지키|고려|기억해|명심|트레이드오프";
/**
 * 판정 파일(이 기기의 neuron 자리 ~/.neuron 또는 NEURON_HOME 아래, 임시 폴더가 아니다: 재부팅으로 지워지지 않게): 대화마다 정한 차례와 알린 차례(<대화>.json),
 * 그리고 이 기기가 끝 훅으로 사람 말을 보기 시작한 때(SAID_SINCE_FILE). 끝 훅이 같은 글을 두 번 알리지 않고, "규칙 아님"도 다시 묻지 않게
 */
export const SAID_DIR = "said";
/**
 * 시작한 때 파일: 끝 훅은 이 때 뒤에 쓴 사람 글만 알린다. 없으면 끝 훅이 지금으로 두고 그 끝에는 알리지 않는다:
 * 켜는 날의 옛 글과, 판정 폴더가 지워진 뒤의 옛 글이 한꺼번에 올라오지 않게(조정 2026-11-14, 전화 대화 e5f21f218b536416a43c 차례 18). 그 전의 글은 `said --all`로 일부러 본다
 */
// hookExecution 판2는 기기가 아닌 시도별 상태다. since를 읽거나 초기화하지 않고 현재 대화 전체의 미처리 후보를 첫 Stop부터 검사한다.
// 준비 이전 글도 포함한다. 원천 refs는 시도 간 유지되며 로컬 not-rule/nudged는 새 시도에서 다시 판단할 수 있다.
export const SAID_SINCE_FILE = "since";

/** 대화의 글 가운데 판정이 쓰는 칸(전화망 read) */
export type SaidMessage = { seq: number; from: string; body: string; at: string; refs?: readonly string[] };
/** 이 기기의 판정 파일 하나(대화 하나) */
export type SaidLocal = { settled: number[]; nudged: number[] };

/** `<대화>#<차례>`를 읽는다(모양이 아니면 null) */
export function saidRefOf(s: unknown): { conv: string; seq: number } | null {
  if (typeof s !== "string") return null;
  const m = /^([A-Za-z0-9]{20})#([1-9][0-9]{0,6})$/.exec(s.trim());
  return m ? { conv: m[1]!, seq: Number(m[2]) } : null;
}

/** 후보 말인가(알릴 후보를 좁히기만 한다: 막는 데 쓰지 않는다) */
export function saidCue(body: string): boolean {
  return new RegExp(SAID_CUES).test(body);
}

/** 판정 파일의 글을 읽는다(없거나 틀리면 빈 것: 판정 파일은 알림을 줄이는 곳이고 정본이 아니다) */
export function saidLocalOf(text: string | null | undefined): SaidLocal {
  try {
    const j = JSON.parse(text ?? "null") as Partial<SaidLocal> | null;
    const nums = (v: unknown) => (Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n) && n > 0) : []);
    return { settled: nums(j?.settled), nudged: nums(j?.nudged) };
  } catch {
    return { settled: [], nudged: [] };
  }
}

/**
 * 판정이 없는 사람 글(순수): 주인(사람) 번호가 쓴 글 가운데, 대화 안의 판정 글(refs `said:<대화>#<차례>`)도 이 기기의 판정도 없는 것.
 * cue가 true면 거르기에 걸린 것만(끝 훅이 알릴 후보), false면 사람 글 모두(사람이 손으로 볼 때). since(ISO 시각)가 있으면 그 뒤에 쓴 글만
 */
export function saidOpen(x: { conv: string; owner: string; messages: readonly SaidMessage[]; local: SaidLocal; cue: boolean; since?: string | null }): SaidMessage[] {
  const marked = new Set<number>();
  for (const m of x.messages) for (const r of m.refs ?? []) {
    if (!r.startsWith(SAID_PREFIX)) continue;
    const ref = saidRefOf(r.slice(SAID_PREFIX.length));
    if (ref && ref.conv === x.conv) marked.add(ref.seq);
  }
  const settled = new Set(x.local.settled);
  const since = x.since ? Date.parse(x.since) : NaN;
  const after = (m: SaidMessage) => Number.isNaN(since) || Date.parse(m.at) >= since;
  return x.messages.filter((m) => m.from === x.owner && !marked.has(m.seq) && !settled.has(m.seq) && after(m) && (!x.cue || saidCue(m.body)));
}

/** 끝 훅이 알릴 차례(순수): 판정이 없는 후보 가운데 아직 알리지 않은 것. 한 글은 한 번만 알린다 */
export function saidToNudge(open: readonly SaidMessage[], local: SaidLocal): number[] {
  const nudged = new Set(local.nudged);
  return open.map((m) => m.seq).filter((s) => !nudged.has(s));
}

/** 끝 훅의 한 줄(순수): 어느 차례를 어떻게 정하나. cli는 이 자리의 neuron 명령(`npx dna`, `node .dna/dna.mjs`) */
export function saidNudgeText(conv: string, seqs: readonly number[], cli: string): string {
  const one = `${conv}#${seqs[0]}`;
  return `이 대화의 사람 글 차례 ${seqs.join("·")}이 원칙·역할·규칙으로 읽힐 수 있어요. 차례마다 하나로 정해요: 넣으면 \`${cli} intent add|edit … --said ${one}\`, 제안은 \`${cli} propose … --said ${one}\`, 남의 층이면 주인에게 넘기고 \`${cli} said ${one} --handed <넘긴 대화>\`, 아니면 \`${cli} said ${one} --not-rule --why "<까닭>"\`(사람에게 알림이 가지 않아요).`;
}

/** 대화에 남기는 판정 글(순수): 원천을 바꾼 판정만 쓴다(규칙 아님은 쓰지 않는다) */
export function saidMarkBody(seq: number, settle: Exclude<SaidSettle, "not-rule">, to: string, origin?: string): string {
  const where = settle === "intent" ? `원천 의도 ${to}에 넣었어요` : settle === "proposal" ? `${PRODUCT} 제안함에 제안했어요(${to})` : `주인에게 넘겼어요(대화 ${to})`;
  return `${origin ? `대화 ${origin}` : "이 대화"} 차례 ${seq}의 말을 ${where}.`;
}

/**
 * 사람 말 파일(세션 설정 said, 판 SAID_FILE_VERSIONS)의 글을 읽는다(순수): 세션을 띄운 자리가 이 세션이 든 대화의 글을 줄마다 JSON 하나로 덧붙인다(JSONL, 덧붙이기만).
 * 줄 모양은 `{ conv, seq, from, at, kind, body, refs? }`이고, 사람 글만이 아니라 대화의 글 모두를 싣는다: 다른 시도가 남긴 판정 글(refs `said:<대화>#<차례>`)도 보아야 같은 글을 다시 알리지 않는다.
 * 끝 훅이 전화망을 직접 읽지 않게 하려고 둔 길이다(전화망 사실은 그 주인인 자리가 준다, 2026-12-23 자리 주인과 정함).
 * 모양이 틀린 줄은 짐작해 건너뛰지 않고 분명히 실패한다(그 줄이 판정 글이면 같은 글을 잘못 다시 알린다). 빈 줄은 건너뛴다.
 * 줄은 줄바꿈으로 끝나야 다 쓴 줄이다: 끝에 줄바꿈 없이 남은 조각은 자리가 덧붙이는 중인 줄이라 이번엔 읽지 않는다(틀린 줄로 던지지 않고, 다음 끝에 다 쓴 줄로 읽는다)
 * @intent principle:data.fail-loudly@1 principle:code.checked-at-boundary@1
 */
export function saidLinesOf(text: string): { kind: "ok"; messages: (SaidMessage & { conv: string })[] } | { kind: "bad"; reason: string } {
  const messages: (SaidMessage & { conv: string })[] = [];
  const lines = text.split("\n");
  lines.pop(); // 마지막 줄바꿈 뒤: 다 쓴 파일이면 빈 글, 덧붙이는 중이면 아직 다 쓰지 않은 줄
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (!line) continue;
    let o: Record<string, unknown> | null = null;
    try { o = JSON.parse(line); } catch { return { kind: "bad", reason: `${i + 1}째 줄이 JSON이 아니에요` }; }
    if (!o || typeof o !== "object" || Array.isArray(o)) return { kind: "bad", reason: `${i + 1}째 줄이 객체가 아니에요` };
    if (typeof o.conv !== "string" || !/^[A-Za-z0-9]{20}$/.test(o.conv)) return { kind: "bad", reason: `${i + 1}째 줄의 conv는 대화 id(20자리)예요` };
    if (!Number.isInteger(o.seq) || (o.seq as number) < 1) return { kind: "bad", reason: `${i + 1}째 줄의 seq는 1 이상의 정수예요` };
    if (typeof o.from !== "string" || !o.from || typeof o.at !== "string" || typeof o.kind !== "string" || typeof o.body !== "string") return { kind: "bad", reason: `${i + 1}째 줄의 from·at·kind·body는 글이에요` };
    if (o.refs !== undefined && (!Array.isArray(o.refs) || !o.refs.every((r) => typeof r === "string"))) return { kind: "bad", reason: `${i + 1}째 줄의 refs는 글 목록이에요` };
    messages.push({ conv: o.conv, seq: o.seq as number, from: o.from, at: o.at, body: o.body, ...(o.refs ? { refs: o.refs as string[] } : {}) });
  }
  return { kind: "ok", messages };
}
/** 이 판이 받는 사람 말 파일의 판. 세션을 띄우는 쪽은 `requires --json`의 said로 읽고, 여기 든 판일 때만 세션 설정에 said를 준다 */
export const SAID_FILE_VERSIONS = [1] as const;

/** 끝 훅(.dna/agent.mjs)에 글로 옮겨 싣는 함수와 그 함수가 부르는 이름(값) */
export const SAID_FUNCTIONS = [saidRefOf, saidCue, saidLocalOf, saidOpen, saidToNudge, saidNudgeText, saidLinesOf] as const;
export const SAID_VALUES = { SAID_PREFIX, SAID_CUES, SAID_DIR, SAID_SINCE_FILE } as const;
