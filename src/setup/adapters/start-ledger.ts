/**
 * 시작 글의 낭비 기록 어댑터(contracts/start-waste): 세션 시작 훅으로 돌 때(자리 입구가 기록 파일 자리를 줬을 때) 받은 원천 문서 id를 한 줄씩 덧붙인다.
 * 자리 입구가 메모리 문서를 몇 번 받았나를 센다(prepare가 시작마다 메모리를 한 번 더 받던 일, 2026-11-15). 못 써도 읽기는 그대로다
 * @intent principle:meta.measure@3
 */
import { appendFileSync } from "node:fs";
import type { DocSource } from "../ports";

export function ledgeredDocs(d: DocSource | null, ledger: string | undefined): DocSource | null {
  if (!d || !ledger) return d;
  return { ...d, read: async (id, opts) => { const r = await d.read(id, opts); if (r.ok) { try { appendFileSync(ledger, JSON.stringify({ doc: id }) + "\n"); } catch {} } return r; } };
}
