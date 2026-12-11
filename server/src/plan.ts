/**
 * 플랜·한도(걸음 5d, 순수): 플랜은 데이터(plans.json)이고, 조직이 쓴 양(사실에서 센 수)을 플랜의 한도와 견줘 칸마다 닿았나를 낸다.
 * 한도는 세고 알리기만 한다: 닿아도 쓰기를 막지 않는다(받은 사실을 상한으로 버리지 않는다). 화면은 이 판정을 그리기만 한다.
 * 조직의 플랜 id가 plans.json에 없으면 짐작해 다른 플랜으로 세지 않고 모르는 플랜이라고 분명히 낸다.
 * @intent principle:data.no-loss@1 principle:code.server-judges@1 principle:code.pure-largest@1 principle:data.fail-loudly@1
 */
import PLANS from "./plans.json";

/** 세는 칸: 사람 자리(사람 구성원), 에이전트 열쇠(끊지 않은 것), 항목 수, 주입 요청 수(최근 RENDER_DAYS일) */
export const PLAN_LINES = ["people", "agentKeys", "items", "renders"] as const;
export type PlanLine = (typeof PLAN_LINES)[number];
/** 주입 요청을 세는 날 수 */
export const RENDER_DAYS = 30;
/** 플랜 하나: 이름과 칸마다 한도(null이면 한도 없음) */
export type Plan = { name: string; limits: Record<PlanLine, number | null> };
export type Plans = Record<string, Plan>;
export const plans: Plans = PLANS;
export type Used = Record<PlanLine, number>;
export type PlanUse = {
  id: string;
  /** 모르는 플랜이면 null(칸마다 한도도 null이고 known false) */
  name: string | null;
  known: boolean;
  lines: { id: PlanLine; used: number; limit: number | null; reached: boolean }[];
  /** 한도에 닿은 칸(쓴 양이 한도와 같거나 넘음) */
  reached: PlanLine[];
};

export function planUse(id: string, used: Used, from: Plans = plans): PlanUse {
  const p = Object.hasOwn(from, id) ? from[id] : undefined;
  const lines = PLAN_LINES.map((l) => {
    const limit = p ? p.limits[l] : null;
    return { id: l, used: used[l], limit, reached: limit !== null && used[l] >= limit };
  });
  return { id, name: p?.name ?? null, known: !!p, lines, reached: lines.filter((l) => l.reached).map((l) => l.id) };
}
