/** 돌연변이 보고서 파일(mutation-testing-report-schema, Stryker 등)을 읽는 어댑터. 모양 확인과 요약은 domain이 한다 */
import { readFileSync } from "node:fs";
import { mutationFactsOf, mutationSummaryOf } from "../domain/audit";
import type { MutationSource } from "../ports";

export function mutationReportAt(path: string): MutationSource {
  return {
    async read() {
      let json: unknown;
      try { json = JSON.parse(readFileSync(path, "utf8")); } catch (e) { throw new Error(`돌연변이 보고서를 읽지 못했어요(${path}): ${(e as Error).message}`); }
      const got = mutationFactsOf(json);
      if (got.kind === "bad") throw new Error(`돌연변이 보고서(${path}): ${got.reason}`);
      return mutationSummaryOf(got.facts);
    },
  };
}
