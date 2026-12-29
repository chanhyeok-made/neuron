/**
 * 할 일 줄 켜고 끄기(쓰임새): 프로젝트 DB(원천)의 작업 기록 행 하나에 적는다. 선언 있는 저장소도 선언 없는 자리도 같은 곳이 정본이다(project-pack이 worklog.tasks로 읽는다).
 * 원천이 무엇인지는 포트(SourceStore)만 안다
 * @intent rule:neuron.source-copy@1 principle:code.ports-adapters@1
 */
import type { SourceStore } from "../domain/source-schema";
import { approvalRef } from "../../intent/changes";
import type { Approvals, NoPhone } from "../ports";
import { copyApprovals } from "./approval-copy";

export async function setWorklogTasks(source: SourceStore, tasks: boolean): Promise<{ ok: true; say: string } | { ok: false; error: string }> {
  const p = await source.parts();
  if (!p.ok) return { ok: false, error: `프로젝트 DB를 읽지 못했어요: ${p.error}` };
  const work = p.parts.filter((x) => x.part === "worklog");
  if (work.length !== 1) return { ok: false, error: work.length ? `작업 기록 부분이 프로젝트 DB에 여럿이에요(${work.map((x) => x.ref).join(", ")}): 하나로 합쳐요` : "작업 기록 부분이 프로젝트 DB에 없어요: 선언이 작업 문서 묶음을 직접 거는 저장소(worklog.docs)면 선언에 worklog.tasks를 적고, 선언 없는 자리면 작업 기록 절이 실리지 않아 끌 것이 없어요" };
  const w = await source.setTasks(work[0]!.ref, tasks);
  if (!w.ok) return { ok: false, error: `작업 기록 행(${work[0]!.ref})에 적지 못했어요: ${w.error}` };
  return { ok: true, say: `${tasks ? "할 일 줄을 켰어요" : "할 일 줄을 껐어요"}(프로젝트 DB의 작업 기록 행 ${work[0]!.ref}). 다음 세우기(prepare·apply)부터 지시 글과 훅이 바뀌어요${tasks ? "" : ": 작업 문서만 쓰고 열린 일은 열린 일 도구가 맡아요"}` };
}

/**
 * 작업 기록 부분 빼기·되살리기(쓰임새): 필수 부분의 예외를 프로젝트 하나에만, 까닭과 허락 글을 함께 프로젝트 DB의 작업 기록 행에 적는다(행은 남긴다).
 * 뺀 프로젝트는 작업 기록 도구를 바라지 않고(requires --tools) 작업 문서 신호만 단다. 허락 없이는 빼지 않는다: 메타 원칙 meta.worklog의 예외라서다
 * (2026-11-17 조정 허락, 전화 대화 e3644830e1f9efd4d5f3 차례 21: 예외는 그 프로젝트 하나, 선언에 보이게, 시험이 끝나 열쇠를 걷을 때 함께 볼 것)
 * @intent rule:neuron.worklog-bundle@2 principle:meta.worklog@3
 */
export async function setWorklogWaived(source: SourceStore, waive: { why: string; approval: string } | null, approvals: Approvals | NoPhone): Promise<{ ok: true; say: string } | { ok: false; error: string }> {
  if (waive && !waive.why.trim()) return { ok: false, error: "뺀 까닭(--why)이 비었어요: 작업 기록은 필수 부분이라 까닭 없이는 빼지 않아요" };
  if (waive && !approvalRef(waive.approval)) return { ok: false, error: `허락 글(--approval)은 <대화 id 20자리>#<차례>예요(받은 것 ${waive.approval})` };
  // 허락 원문을 뺀 까닭 칸에 베낀다: 전화망이 글을 30일만 쥐어 주소만 남기면 근거가 사라진다(읽지 못하면 빼지 않는다)
  const copied = waive ? await copyApprovals(approvals, [waive.approval]) : { ok: true as const, approved: [] };
  if (!copied.ok) return { ok: false, error: `${copied.error}(아무것도 바꾸지 않았어요)` };
  const p = await source.parts();
  if (!p.ok) return { ok: false, error: `프로젝트 DB를 읽지 못했어요: ${p.error}` };
  const work = p.parts.filter((x) => x.part === "worklog");
  if (work.length !== 1) return { ok: false, error: work.length ? `작업 기록 부분이 프로젝트 DB에 여럿이에요(${work.map((x) => x.ref).join(", ")}): 하나로 합쳐요` : "작업 기록 부분이 프로젝트 DB에 없어요: 뺄 행이 없어요(빼기는 행을 남기고 까닭을 적는 것이에요)" };
  const a = copied.approved[0];
  const why = waive ? `${waive.why.trim()} (허락: ${waive.approval.trim()}${a ? `, 부탁 "${a.ask.replace(/\s+/g, " ").slice(0, 600)}", ${a.by} ${a.at}` : ""})` : null;
  const w = await source.setWaived(work[0]!.ref, why);
  if (!w.ok) return { ok: false, error: `작업 기록 행(${work[0]!.ref})에 적지 못했어요: ${w.error}` };
  return { ok: true, say: why ? `작업 기록 부분을 이 프로젝트에서 뺐어요(프로젝트 DB의 작업 기록 행 ${work[0]!.ref}, 뺀 까닭: ${why}). 다음 세우기(prepare·apply)부터 작업 기록 도구를 바라지 않고 작업 문서 신호만 달아요` : `작업 기록 부분을 되살렸어요(프로젝트 DB의 작업 기록 행 ${work[0]!.ref}). 다음 세우기부터 작업 기록 도구를 다시 바라요` };
}
