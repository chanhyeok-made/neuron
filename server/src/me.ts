/**
 * 나와 내 조직(걸음 5f, 순수): 화면 머리(조직 이름·나·내 역할)와 빈 조직의 첫 길(할 일 셋과 한 것)을 사실에서 계산한다.
 * 한 것은 저장하지 않고 지금 있는 것(항목·에이전트·사람 수)에서 낸다. 화면은 그리기만 한다.
 * @intent principle:code.server-judges@1 principle:data.facts-only@1 principle:code.pure-largest@1
 */
import type { PlanUse } from "./plan";
import { ORG_SCOPE, type Role, ROLES } from "./policy";

/** 첫 길의 할 일: 항목(원칙·규칙) 받기, 에이전트 잇기, 사람 초대. 화면은 id마다 이름과 하는 법을 그린다 */
export const FIRST_STEPS = ["items", "agent", "people"] as const;
export type FirstStep = { id: (typeof FIRST_STEPS)[number]; done: boolean };
/** 첫 길을 낼 사실: 조직의 항목 수, 에이전트 구성원 수, 사람 구성원 수 */
export type OrgFacts = { items: number; agents: number; people: number };

/** 할 일마다 한 것: 항목이 하나라도 있으면 받음, 에이전트 구성원이 있으면 이음, 사람이 둘 이상이면 초대함(만든 사람 하나는 나) */
export function firstPath(f: OrgFacts): FirstStep[] {
  const done: Record<FirstStep["id"], boolean> = { items: f.items > 0, agent: f.agents > 0, people: f.people > 1 };
  return FIRST_STEPS.map((id) => ({ id, done: done[id] }));
}

/** 조직 범위에서 가장 높은 역할(범위에만 역할이 있으면 null): 머리에 그리는 내 역할 */
export function orgRole(roles: readonly { scope: string; role: Role }[]): Role | null {
  const mine = new Set(roles.filter((r) => r.scope === ORG_SCOPE).map((r) => r.role));
  return ROLES.find((r) => mine.has(r)) ?? null;
}

export type Me = {
  /** emer: 이은 Emer 조직 id(잇지 않았으면 null). 이은 조직의 번호 구성원은 Emer 조직이 정본이라 화면은 번호 잇기 칸 대신 그 말을 그린다 */
  org: { id: string; name: string | null; emer: string | null };
  /** 부르는 계정(서비스 열쇠면 null)과 그 종류 */
  who: string | null;
  kind: "person" | "agent" | null;
  role: Role | null;
  roles: { scope: string; role: Role }[];
  first: FirstStep[];
  /** 줄 수 있는 역할(사람 초대·에이전트 잇기, 빈 목록이면 못 한다): 화면은 이것이 있을 때만 초대·잇기 칸을 그린다 */
  give: Role[];
  /** 바꿈을 제안할 수 있나(계정이 있고 읽기만 허락한 확인표가 아님): 화면은 이것이 있을 때만 고치기·더하기·정책 고치기를 그린다. 받을지는 정책이 정한다 */
  propose: boolean;
  /** 플랜과 칸마다 쓴 양·한도·닿았나(plan.ts가 판정): 화면은 reached가 있으면 알림 줄을 그린다. 닿아도 막지 않는다 */
  plan: PlanUse;
  /** 조직을 내보내고 지울 수 있나(orgActs가 판정): 화면은 이것이 있을 때만 내보내기·지우기 단추를 그린다 */
  acts: OrgActs;
};

/** 조직을 다루는 일(걸음 9): 내보내기·지우기를 할 수 있나 */
export type OrgActs = { export: boolean; erase: boolean };
/** 부르는 쪽의 사실: 범위 열쇠인가, 계정(서비스 열쇠면 없음), 그 종류, 조직 역할 */
export type ActsFacts = { scoped: boolean; who: string | null; kind: "person" | "agent" | null; role: Role | null };
/**
 * 내보내기는 조직 주인이나 서비스 열쇠(계정 없음)가, 지우기는 주인인 사람만 한다. 범위 열쇠는 둘 다 못 한다.
 * 문(exportOrg·eraseOrg)과 화면(me.acts)이 이 판정 하나를 같이 쓴다
 * @intent principle:code.same-check@1 principle:code.server-judges@1
 */
export function orgActs(f: ActsFacts): OrgActs {
  if (f.scoped) return { export: false, erase: false };
  return { export: f.who === null || f.role === "owner", erase: f.who !== null && f.kind === "person" && f.role === "owner" };
}

/**
 * 조직을 Emer 조직에 이을 수 있나: 서비스 열쇠(계정 없음)나 조직 주인·admin 구성원. 범위 열쇠와 읽기만 받은 확인표는 못 한다.
 * 웹에서 만든 조직은 서비스 열쇠 없이 시작하므로, 주인이 admin으로 들인 에이전트가 자기 확인표(그 Emer 조직 구성원임을 보인다)로 잇는다(2026-12-22 회사 조직, 대화 16cac9ff149e48c89325).
 * 구성원을 다루는 일이라 초대(invitable)와 같은 높이(owner·admin)에 둔다
 * @intent principle:code.server-judges@1 principle:code.same-check@1
 */
export function mayLinkEmer(f: ActsFacts & { readOnly: boolean }): boolean {
  if (f.scoped || f.readOnly) return false;
  return f.who === null || f.role === "owner" || f.role === "admin";
}
