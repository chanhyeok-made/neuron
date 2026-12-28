/**
 * 훅 항목 승인 기록의 계약(순수, 모양과 쓴 이 판정만): 자리(그리기·render approve)와 neuron 서버(쓰기 문)가 같이 쓴다.
 * 승인 하나 = 이 항목을 이 pin으로 켰다, 누가(번호·사람인가 도구 주인 에이전트인가). 언제는 neuron 바뀐 기록이 가진다.
 * 정책(대화 4eac891327358c8dbf65 차례 69): 처음 켜기는 사람, 이미 켠 항목의 판 올림(pin 바뀜)은 도구 주인 에이전트도 된다
 * @intent principle:code.checked-at-boundary@1 principle:code.same-check@1 principle:meta.one-source@3
 */
/** 실행 파일과 의존 파일의 sha256(묶음 안 상대 경로 → 16진 64자) */
export type HookPin = Readonly<Record<string, string>>;
export type HookApproval = { item: string; pin: HookPin; by: { number: string; as: "person" | "owner" } };
/** neuron에서 승인 기록의 종류 */
export const HOOK_APPROVAL_KIND = "hook-approval";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const NUMBER = /^[0-9a-f]{16}$/;
const SHA = /^[0-9a-f]{64}$/;
/** 묶음 안 상대 경로: 절대 경로·위로 가기·설치 뿌리 이름을 담지 않는다(neuron이 없는 저장소에도 같은 묶음이 깔린다) */
export const REL = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._/-]+$/;
/** 사람 승인의 근거: 전화 허락 글 `<대화 id 20자리>#<차례>` */
const APPROVAL_REF = /^[0-9a-z]{20}#[1-9][0-9]*$/;

export function checkPin(v: unknown): v is HookPin {
  return isObj(v) && Object.keys(v).length > 0 && Object.entries(v).every(([p, h]) => REL.test(p) && typeof h === "string" && SHA.test(h));
}

/** 바깥(neuron 항목 몸)에서 온 승인 기록을 경계에서 한 번 확인한다 */
export function checkHookApproval(body: unknown): { ok: true; approval: HookApproval } | { ok: false; errors: string[] } {
  if (!isObj(body)) return { ok: false, errors: ["몸이 객체가 아니에요"] };
  const e: string[] = [];
  if (typeof body.item !== "string" || !body.item) e.push("item: 항목 id");
  if (!checkPin(body.pin)) e.push("pin: 상대 경로 → 16진 64자(비지 않음)");
  const by = body.by;
  if (!isObj(by) || typeof by.number !== "string" || !NUMBER.test(by.number) || (by.as !== "person" && by.as !== "owner")) e.push("by: { number: 16자리 번호, as: person 또는 owner }");
  return e.length ? { ok: false, errors: e } : { ok: true, approval: { item: body.item as string, pin: body.pin as HookPin, by: { number: (by as Record<string, string>).number!, as: (by as Record<string, "person" | "owner">).as! } } };
}

/**
 * 쓴 이 판정(서버가 쓰기 문에서 부른다): 승인 기록을 받을 수 있나, 못 받으면 까닭. 딱 갈리는 것만 본다:
 * - by.number가 이 조직 구성원의 번호여야 하고, 그 구성원의 종류가 as와 맞아야 한다(person은 사람, owner는 에이전트).
 * - 주인 에이전트 승인(owner)은 그 에이전트가 스스로 쓴다(쓴 계정 = 번호의 구성원): 남이 주인 이름으로 판 올림을 켜지 못한다.
 * - 사람 승인(person)은 사람이 누른 전화 허락을 에이전트가 옮겨 쓴다(render approve): 쓴 이는 계정이 있어야 하고, 허락 글(approval.ref)을 몸에 단다.
 *   허락 글이 정말 그 사람의 것인지는 서버가 전화망을 몰라 보지 못한다: 옮겨 쓰는 쪽(render approve의 approvalOf)이 보고, 근거는 바뀐 기록에 남는다
 * @intent principle:code.server-judges@3 principle:code.decisive-checks@1
 */
export function approvalWriterProblem(body: unknown, writer: { who?: string }, approver: { who: string; kind: string } | null): string | null {
  const r = checkHookApproval(body);
  if (!r.ok) return `승인 기록 모양이 아니에요: ${r.errors.join(", ")}`;
  if (!writer.who) return "승인 기록은 계정이 있는 열쇠로 써요(서비스 열쇠는 계정이 없어요)";
  const { number, as } = r.approval.by;
  if (!approver) return `승인한 번호 ${number}는 이 조직 구성원의 번호가 아니에요`;
  if (as === "person" && approver.kind !== "person") return `사람 승인인데 번호 ${number}의 구성원 ${approver.who}는 ${approver.kind}예요`;
  if (as === "owner" && approver.kind !== "agent") return `주인 에이전트 승인인데 번호 ${number}의 구성원 ${approver.who}는 ${approver.kind}예요`;
  if (as === "owner" && approver.who !== writer.who) return `주인 에이전트 승인은 그 에이전트(${approver.who})가 스스로 써요(쓴 이 ${writer.who})`;
  const ref = isObj(body) && isObj(body.approval) ? body.approval.ref : undefined;
  if (as === "person" && (typeof ref !== "string" || !APPROVAL_REF.test(ref))) return "사람 승인에는 받은 허락 글(approval.ref: <대화 id>#<차례>)을 달아요";
  return null;
}
