/**
 * 검사 바닥: 선언의 floor 칸(floor/contract.ts)을 보고, 에이전트에게 검사 한 문을 알린다. 돌리는 틀은 src/floor, 무엇을 검사로 삼나는 저장소의 선언.
 * 늘 실리는 글엔 문 한 줄만(meta.lean-context): 검사가 막을 때 그 자리에서 까닭·근거·대신 쓸 것을 보여 주니 지시 글에 검사 목록을 싣지 않는다
 * @intent principle:meta.check-over-memory@2 principle:meta.lean-context@2
 */
import { floorProblems } from "../../floor/contract";
import { DNA_CLI } from "../../contracts/cli";
import type { DnaModule } from "../domain/module";
import type { DnaConfig } from "../domain/config";

export const FLOOR_COMMAND = `${DNA_CLI} floor`;
/** 선언에 검사 바닥이 있나(한 곳): 모듈을 켜는 것과 check가 없다고 알리는 것이 같은 판정을 쓴다 */
export const floorDeclared = (c: DnaConfig): boolean => c.floor !== undefined;

export const floorModule: DnaModule = {
  id: "floor",
  enabled: floorDeclared,
  problems: (c) => floorProblems(c.floor),
  contribute(c) {
    const n = Object.keys(c.floor!.checks).length;
    const body = `검사는 \`${FLOOR_COMMAND}\` 한 문으로 돌려요(검사 ${n}개: 바뀐 경로에 닿는 것만 돌고, 같은 입력으로 통과한 것은 다시 돌지 않아요. 세는 검사는 기준 판보다 늘 때만 막아요). 올리기 전에 돌리고, 막히면 그 글의 "대신"대로 고쳐요. CI는 \`${FLOOR_COMMAND} --ci\`예요.`;
    return { setup: { sections: [{ id: "floor", title: "검사 바닥", body }], allow: [FLOOR_COMMAND] } };
  },
};
