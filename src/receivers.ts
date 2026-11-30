/**
 * 주인 지도를 전화망에 올리는 어댑터(파일 읽기·fetch만). 판정은 contracts/receivers.ts가 한다.
 * 조직 값과 제품 표는 틀의 문을 연 뒤에 문(orgNow·productsNow)으로 읽는다. 문을 여는 것은 부르는 입구(우리 층 src/our/receivers.ts)다.
 * 쓰는 법: `MB_URL=<전화망 주소> MB_RECEIVERS_KEY=… npx tsx src/our/receivers.ts` (저장소 루트에서). .github/workflows/receivers.yml이 main에서 부른다.
 * 실패(열쇠 없음·표 못 읽음·전화망 거절·못 받은 번호)는 끝 코드 1로 빨강이 된다(principle:data.fail-loudly)
 * @intent concept:product@2 principle:data.fail-loudly@1
 */
import { readFileSync } from "node:fs";
import { orgNow, productsNow } from "./frame";
import { NO_PHONE, phoneUrlOf, type Receivers, receiversConfigOf, receiversKeyProblem, receiversOf, receiversVerdict } from "./contracts/receivers";

const readOrNull = (path: string): string | null => {
  try {
    return readFileSync(path, "utf8");
  } catch (e) {
    if ((e as { code?: string })?.code === "ENOENT") return null;
    throw e;
  }
};

async function push(RECEIVERS: Receivers, env: NodeJS.ProcessEnv): Promise<{ ok: boolean; message: string }> {
  const url = phoneUrlOf(env);
  if (!url.ok) return { ok: false, message: url.error };
  const key = env[RECEIVERS.keySecret];
  const keyProblem = receiversKeyProblem(key, RECEIVERS);
  if (keyProblem) return { ok: false, message: keyProblem };
  const table = await productsNow(readOrNull);
  if (!table.ok) return { ok: false, message: table.error };
  const list = receiversOf(table.json, RECEIVERS.owner, RECEIVERS.services);
  if (!list.ok) return { ok: false, message: list.error };
  const r = await fetch(`${url.url}/n/${RECEIVERS.owner}/receivers`, {
    method: "PUT",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ agents: list.agents }),
    signal: AbortSignal.timeout(15_000),
  }).catch((e: Error) => e);
  if (r instanceof Error) return { ok: false, message: `전화망에 닿지 못했어요: ${r.message}` };
  const text = await r.text();
  let body: unknown = text;
  try { body = JSON.parse(text); } catch { /* 글 그대로 판정에 넘긴다 */ }
  return receiversVerdict(r.status, body);
}

/** 문을 연 뒤에 부른다: 이 실행의 조직 값으로 올리는 길을 짓고 올린다 */
export async function pushReceivers(env: NodeJS.ProcessEnv): Promise<{ ok: boolean; message: string }> {
  const receivers = receiversConfigOf(await orgNow());
  return receivers ? push(receivers, env) : { ok: false, message: NO_PHONE };
}
