/**
 * 4층 훅 판정(순수): 이 프로젝트에서 켜져 있어야 할 판정 목록(요구)과, 모듈이 낸 하네스 중립 훅(만들기)을, 하네스가 그 훅을 달 수 있나(보기)와 대조한다.
 * 판정은 "쌓이는 흐름"이다(구성도 문서 14df4ee6 8·9절): 부분이나 기능이 있으면 켜지고, 판정마다 꼭 붙어야 할 때가 있다.
 * 훅이 어느 판정의 것인지는 훅의 judge 칸이 말한다(모듈이 단다). 하네스 이름은 모르고, 하네스가 줄 수 있는 사실(provides)만 받는다
 * @intent principle:code.declared-implemented@1 rule:neuron.checks-guard@1 principle:code.ports-adapters@1
 */
import type { Moment, Need } from "../../contracts/harness";
import type { Finding, Layer } from "../../contracts/layer";
import type { NeuronConfig } from "./config";
import type { Hook } from "./setup";

/** 판정 하나: 무엇을 지키나, 언제 켜지나(선언·만든 설정에서), 꼭 붙어야 할 때 */
type JudgeDef = { say: string; on(c: NeuronConfig, made: JudgeMade): boolean; moments: readonly Moment[] };
/**
 * 판정이 켜지는지 보는 데 쓰는 만든 설정(경로 규칙이 있나 등). workTool: 원천에 작업 문서를 쓰는 도구가 붙나(원천 종류가 정한다, 작업 기록 모듈이 안다).
 * 없으면 작업 기록·작업 문서 신호 판정은 켜지지 않는다: 지킬 도구가 없다(파일 원천)
 */
export type JudgeMade = {
  pathRules: number;
  workTool: boolean;
  /** 조직 값에 전화망(org.phone)이 있나: 없으면 전화 대화를 읽는 판정(said)은 켜지지 않는다. 지킬 대화가 없다(조정 대화 6480ba3499862d705631 차례 17의 59) */
  phone: boolean;
};

/**
 * 판정 목록(한 곳). 모듈이 낸 훅은 이 id 가운데 하나를 judge로 단다. 세우기(실행기 준비) 훅처럼 판정이 아닌 훅은 judge가 없다
 */
/** 하네스 입구(agent 모듈)가 켜져 있나: 남의 자리·경로 규칙 판정은 그 입구의 훅이다. 턴 끝 시험 판정(turn-end)은 걷었다: 고칠 때 닿는 시험을 알리기만 하고 막음은 검사 바닥과 CI가 한다(domain/guard) */
const entry = (c: NeuronConfig) => !!c.intent;

export const JUDGES = {
  // 끝낼 때는 이 세션이 묶지 않고 더한 사실을 한 번 접게 한다(색인이 물금을 넘었을 때만, 전화 대화 d3cd1214e36d9cdc961c)
  memory: { say: "메모리 싣기(세션을 열 때)와 더한 사실 접기(끝낼 때)", on: (c) => !!c.session?.memory, moments: ["session-start", "stop"] },
  inbox: { say: "받은 작업 요청 싣기", on: (c) => !!c.feedback?.inbox, moments: ["session-start"] },
  // 작업 기록 훅 묶음의 판정: 할 일 줄을 쓰면 할 일 시작·결과 링크·끝내기와 작업 문서, 쓰지 않으면(worklog.tasks false) 작업 문서 규칙만(작업 기록 구현이 신호로 가른다)
  worklog: { say: "작업 기록(할 일·작업 문서)", on: (c, m) => !!c.worklog && m.workTool, moments: ["session-start", "stop"] },
  // 작업 문서 신호(남이 늘린 작업 문서를 도구 뒤·끝낼 때 알린다): 작업 기록 부분이 없어도 원천을 쓰는 프로젝트면 켜진다(worklog.ts signalsOnly)
  "doc-signals": { say: "작업 문서 신호(남이 늘린 작업 문서 알리기)", on: (c, m) => m.workTool && (!!c.worklog || !!c.intent?.home), moments: ["after-tool", "stop"] },
  "one-project": { say: "남의 자리 막기(rule:neuron.session-project)", on: entry, moments: ["before-edit", "stop"] },
  "path-rules": { say: "경로 규칙 싣기와 안 읽고 고친 것 막기", on: (c, m) => entry(c) && m.pathRules > 0, moments: ["after-edit", "stop"] },
  // 사람 말 판정(contracts/said): 끝낼 때 이 대화의 판정 없는 사람 글 후보를 한 번 알린다. 전화로 띄운 세션(전화기의 환경 변수가 있는 세션)이 아니면 할 말이 없고, 전화망이 없는 조직엔 켜지 않는다
  said: { say: "사람 말 판정 없는 후보 알리기", on: (c, m) => entry(c) && m.phone, moments: ["stop"] },
  // 남길 배움 묻기(선반 배움, 설계 694c2a01 5절): 이 세션이 이 자리에 커밋했으면 끝낼 때 한 번 "다른 에이전트도 다시 겪을 배움"을 묻는다. 배움이 있었나는 딱 갈리지 않아 막는 검사는 두지 않고 한 번만 묻는다(principle:code.decisive-checks).
  // 배움은 조직 원천(neuron)의 선반에 쓰고 그 길은 전화망 확인표로 가니, 전화망이 없는 조직엔 켜지 않는다
  learn: { say: "남길 배움 묻기(커밋한 세션을 끝낼 때 한 번)와 재기 보고 묻기(재기를 돌린 세션)", on: (c, m) => entry(c) && m.phone, moments: ["stop"] },
} as const satisfies Record<string, JudgeDef>;
export type JudgeId = keyof typeof JUDGES;

/** 요구 하나: 켜져 있어야 할 판정과 꼭 붙어야 할 때 */
export type JudgeNeed = { judge: JudgeId; moments: readonly Moment[] };
/** 보기: 훅을 받는 하네스마다 줄 수 있는 사실 */
export type JudgeSeen = readonly { harness: string; provides: readonly Need[] }[];

/** 요구(순수): 선언과 만든 설정으로 켜진 판정 */
export function judgeNeeds(x: { config: NeuronConfig; made: JudgeMade }): JudgeNeed[] {
  return (Object.entries(JUDGES) as [JudgeId, JudgeDef][]).filter(([, d]) => d.on(x.config, x.made)).map(([judge, d]) => ({ judge, moments: d.moments }));
}

/**
 * 대조(순수): 켜져야 할 판정의 때마다 그 판정의 훅이 있나(없으면 모듈이 빠뜨린 것, 오류), 훅을 받는 하네스마다 그 훅이 바라는 사실을 줄 수 있나
 * (못 주면 그 하네스에서는 판정이 돌지 않는다, 경고). 그때 훅 하나라도 달리면 된다: 사실을 덜 바라는 훅이 같은 판정을 맡을 수 있다
 */
export function compareJudges(need: readonly JudgeNeed[], hooks: readonly Hook[], seen: JudgeSeen): Finding[] {
  const out: Finding[] = [];
  for (const n of need) {
    for (const m of n.moments) {
      const mine = hooks.filter((h) => h.judge === n.judge && h.event === m);
      if (!mine.length) { out.push({ layer: "hooks", level: "error", say: `판정 "${JUDGES[n.judge].say}"이 ${m} 때 훅이 없어요: 그 판정을 맡은 모듈이 훅을 내야 해요`, rule: "principle:code.declared-implemented", key: `hooks:missing:${n.judge}:${m}` }); continue; }
      for (const s of seen) {
        if (mine.some((h) => (h.needs ?? []).every((x) => s.provides.includes(x)))) continue;
        const want = [...new Set(mine.flatMap((h) => h.needs ?? []).filter((x) => !s.provides.includes(x)))];
        out.push({ layer: "hooks", level: "warn", say: `${s.harness}는 판정 "${JUDGES[n.judge].say}"의 ${m} 훅이 바라는 사실(${want.join("·")})을 주지 못해 그 하네스에서는 돌지 않아요`, rule: "principle:code.ports-adapters", key: `hooks:cannot:${s.harness}:${n.judge}:${m}` });
      }
    }
  }
  return out;
}

/** 4층(훅 판정): 요구는 켠 판정, 만들기는 모듈이 낸 훅(그대로), 보기는 하네스가 줄 수 있는 사실 */
export const HOOKS_LAYER: Layer<{ config: NeuronConfig; made: JudgeMade; hooks: readonly Hook[] }, JudgeNeed[], readonly Hook[], JudgeSeen> = {
  id: "hooks",
  requires: judgeNeeds,
  build: (x) => x.hooks,
  compare: compareJudges,
};
