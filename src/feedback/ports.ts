/** 제보를 받는 함(모양만): 원천의 제보 데이터베이스에 행 하나를 더한다. 구현(adapters/)은 쓰는 쪽(서비스 서버, neuron 문)이 붙인다 */
import type { reportRow } from "../contracts/feedback";

export interface FeedbackInbox {
  add(inbox: string, row: ReturnType<typeof reportRow>): Promise<{ ok: true; id: string } | { ok: false; error: string }>;
  /** 행의 칸 값을 고친다(보낸 칸만): 상태를 고침·안 함으로 */
  setValues?(row: string, values: Record<string, string>): Promise<{ ok: true } | { ok: false; error: string }>;
  /** 행 본문 끝에 글을 덧붙인다(앞 글은 그대로): 처리한 까닭·고친 곳을 남긴다 */
  appendBody?(row: string, text: string): Promise<{ ok: true } | { ok: false; error: string }>;
}
