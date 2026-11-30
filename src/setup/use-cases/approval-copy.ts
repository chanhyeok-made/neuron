/**
 * 허락 글 베끼기(쓰임새): 칸에 허락 자리(<대화>#<차례>)를 적는 길(받는 문서·작업 기록 빼기)이 쓰기 전에 그 글을 읽어 누가·언제·원문을 기록에 남긴다.
 * 전화망은 글을 30일만 쥐어서(2026-12-05부터, 전화망 주인 알림 대화 1c7af7a7a25bf74065ec) 주소만 남기면 근거가 사라진다. 읽지 못하면 쓰지 않고 분명히 실패한다.
 * 허락이 이 바꿈에 맞나는 판정하지 않는다(판정이 있는 곳은 의도 바꾸기의 approvalOf)
 * @intent principle:meta.worklog@3 principle:data.fail-loudly@1 principle:code.ports-adapters@1
 */
import { type Approved, approvalCopyOf, approvalRef } from "../../intent/changes";
import type { Approvals, NoPhone } from "../ports";

export async function copyApprovals(approvals: Approvals | NoPhone, refs: readonly string[]): Promise<{ ok: true; approved: Approved[] } | { ok: false; error: string }> {
  const want = [...new Set(refs.map((r) => r.trim()))];
  if (!want.length) return { ok: true, approved: [] };
  const parsed = want.map((r) => ({ r, ref: approvalRef(r) }));
  const bad = parsed.find((x) => !x.ref);
  if (bad) return { ok: false, error: `허락 "${bad.r}"는 <대화 id 20자리>#<차례> 모양이 아니에요` };
  if ("missing" in approvals) return { ok: false, error: `허락 글을 읽을 전화기가 없어요(${approvals.missing}): 전화망은 글을 30일만 쥐어 허락 원문을 기록에 베껴야 해서, 자리가 띄운 세션에서 돌려요` };
  const convs = new Map<string, Awaited<ReturnType<Approvals["read"]>>>();
  for (const c of new Set(parsed.map((x) => x.ref!.conv))) convs.set(c, await approvals.read(c));
  const approved: Approved[] = [];
  for (const { ref } of parsed) {
    const r = convs.get(ref!.conv)!;
    if (!r.ok) return { ok: false, error: `${r.error}: 허락 원문을 기록에 베끼려면 이 번호가 든 대화의 허락 글이어야 해요(허락은 이 번호가 ask_approval로 받아요)` };
    const c = approvalCopyOf(ref!, r.messages, r.labels, r.gone);
    if (!c.ok) return { ok: false, error: c.problem };
    approved.push(c.approved);
  }
  return { ok: true, approved };
}
