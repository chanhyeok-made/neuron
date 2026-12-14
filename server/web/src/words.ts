/**
 * 서버가 준 값(역할·상태·정책 줄)을 사람 말로 바꾸는 표. 그리기만 한다: 어느 줄이 맞고 누가 승인하는지는 서버가 정한다.
 * @intent principle:code.server-judges@1
 */
export const ROLE: Record<string, string> = { owner: "주인", admin: "관리", edit: "고치기", read: "읽기" };
export const roleName = (r?: string | null) => (r ? ROLE[r] || r : "역할 없음");
/** 플랜 칸 이름과 단위(쓴 양·한도·닿았나는 서버가 정한다, me.plan) */
export const LINE: Record<string, [string, string]> = { people: ["사람 자리", "명"], agentKeys: ["에이전트 열쇠", "개"], items: ["항목", "개"], renders: ["주입 요청(최근 30일)", "번"] };
export const lineName = (id: string) => (LINE[id] || [id])[0];
export const lineUnit = (id: string) => (LINE[id] || [id, ""])[1];

/** 첫 길: 할 일마다 이름과 하는 법(한 것은 서버가 정한다, me.first) */
export const FIRST: Record<string, { name: string; how: string; href?: string; go?: string }> = {
  items: { name: "기본 원칙 받기", how: "에이전트가 원칙·규칙·메모리를 올리면 여기 색인에 줄로 쌓이고 체크돼요." },
  agent: { name: "에이전트 잇기", how: "에이전트를 구성원으로 더하고 열쇠를 주면, 이 조직의 원칙을 읽고 바꿈을 제안해요.", href: "#/people", go: "에이전트 잇기" },
  people: { name: "사람 초대", how: "함께 볼 사람을 초대하면 제안을 같이 승인해요.", href: "#/people", go: "사람 초대하기" },
};

export const ACT: Record<string, string> = { add: "더하기", edit: "고치기", merge: "합치기", retire: "버리기", promote: "올리기", enable: "켜기", policy: "정책 고치기" };
export type Match = { actions?: string[]; kinds?: string[]; tags?: string[]; here?: boolean; byScopeOwner?: boolean };
export type Approvers = { who?: string[]; role?: string; scopeOwner?: boolean; any?: "person" | "agent" };
export type Step = { approvers: Approvers; need: number | "all"; deadline?: { seconds: number; then: string } };
export type PolicyLine = { id: string; match: Match; steps: Step[] };

export function matchText(m: Match): string {
  const parts: string[] = [];
  if (m.actions) parts.push(m.actions.map((a) => ACT[a] || a).join("·"));
  if (m.kinds) parts.push("종류 " + m.kinds.join("·"));
  if (m.tags) parts.push("태그 " + m.tags.join("·"));
  if (m.here) parts.push("이 범위 자신의 것만");
  if (m.byScopeOwner) parts.push("범위 주인이 낸 것");
  return parts.length ? parts.join(", ") : "그 밖의 모든 바꿈";
}
export const span = (s: number) => (s % 86400 === 0 ? s / 86400 + "일" : s % 3600 === 0 ? s / 3600 + "시간" : s % 60 === 0 ? s / 60 + "분" : s + "초");
export const THEN: Record<string, string> = { next: "다음 단계로", notify: "알리고 계속 기다려요", close: "닫혀요" };
export function whoText(a: Approvers): string {
  return a.who ? a.who.join("·") : a.role === "owner" ? "주인" : a.role === "admin" ? "관리·주인" : a.scopeOwner ? "범위 주인" : a.any === "person" ? "아무 사람" : a.any === "agent" ? "아무 에이전트" : JSON.stringify(a);
}
export function stepText(s: Pick<Step, "approvers" | "need" | "deadline">): string {
  const need = s.need === "all" ? "모두" : s.need + "명";
  return whoText(s.approvers) + " 중 " + need + " 승인" + (s.deadline ? " · " + span(s.deadline.seconds) + " 지나면 " + THEN[s.deadline.then] : "");
}

/** 제안·차례·표·사건: 이름과 색조(tone)만 */
/** mine: 나를 기다림(빨강은 이것 하나) */
export type Tone = "ok" | "warn" | "bad" | "mine" | undefined;
export const TURN: Record<string, [string, Tone]> = { waiting: ["기다림", "warn"], accepted: ["받음", "ok"], rejected: ["돌려보냄", "bad"], closed: ["닫힘", undefined], blocked: ["막힘", "bad"] };
export const DECIDE: Record<string, string> = { approve: "받음", reject: "돌려보냄" };
export const EVENT: Record<string, [string, Tone]> = { wanted: ["승인 바람", "warn"], overdue: ["기한 지남", "bad"], accepted: ["받음", "ok"], rejected: ["돌려보냄", "bad"], closed: ["닫힘", undefined], "no-policy": ["맞는 정책 없음", "bad"], solo: ["혼자 정함", "warn"] };
export const ORIGIN: Record<string, string> = { said: "사람이 한 말을 받아 적음", memory: "에이전트 메모리에서 옮김", feedback: "제보에서 옮김", hand: "웹에서 손으로 냄", import: "다른 조직에서 가져옴" };
/** 본문 칸 이름 가운데 흔한 것만 사람 말로(칸 이름 자체는 그대로 함께 보인다) */
export const FIELD: Record<string, string> = { at: "날짜", why: "까닭", default: "기본 단계", how: "하는 법", from: "어디서", by: "누가", state: "상태", tags: "태그" };
export const INVITE_STATE: Record<string, [string, Tone]> = { open: ["열림", "warn"], used: ["받음", "ok"], revoked: ["거둠", undefined], expired: ["끝남", "bad"] };
export const KEY_STATE: Record<string, [string, Tone]> = { live: ["씀", "ok"], cut: ["끊음", undefined] };
export const NOBODY = "승인할 수 있는 사람이 없어요";
export const SOLO = "다른 승인자가 없어 제안한 주인이 혼자 정해요";

export type Proposal = { id: string; action: string; kind?: string; scope?: string; by: string; createdAt: string; origin: { kind: string; ref?: string }; payload: any; line?: { id: string; steps: Step[] } };
export type Turn = { state: string; at?: string; reason?: string; stage: number; approvers: Approvers; need: number | "all"; have: string[]; waitingOn: string[]; solo?: boolean; due?: string; overdue?: boolean };
export const what = (p: Proposal) => (ACT[p.action] || p.action) + " · " + (p.payload.item ? p.payload.item.id : p.payload.id || (p.action === "policy" ? "정책(" + (p.scope || "조직") + ")" : p.kind));
/** 서버에 처음부터 있는 정책 줄의 이름(id는 그대로 두고 말만 붙인다). 조직이 지은 줄은 id 그대로 */
export const BUILTIN_LINE: Record<string, string> = { default: "기본 정책", "default-enable": "켜기 기본 정책", "default-policy": "정책 바꾸기 기본 정책" };
/** 이름 목록: 둘까지 보이고 나머지는 "외 N" */
export const names = (xs: string[], max = 2) => (xs.length > max ? xs.slice(0, max).join(", ") + " 외 " + (xs.length - max) : xs.join(", "));
export const waitingText = (t: Turn) => (t.state === "waiting"
  ? (t.waitingOn.length ? names(t.waitingOn) + (t.solo ? " (혼자 정함)" : "") : NOBODY) + (t.overdue ? " · 기한 지남" : "")
  : t.reason || (TURN[t.state] || [t.state])[0]);
