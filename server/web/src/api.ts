/**
 * 화면이 서버를 부르는 한 곳: GET /v1/*와 쓰기(POST·DELETE)만. 판단은 서버가 하고 화면은 받은 것을 그린다.
 * 열쇠는 이 탭의 sessionStorage에만 두고 주소에 싣지 않는다. 열쇠가 없으면 로그인 세션 쿠키(HttpOnly)로 부른다.
 * 여러 조직에 든 사람은 고른 조직 id를 이 브라우저(localStorage)에 두고 neuron-org 머리로 싣는다(비밀이 아니다).
 * @intent principle:code.one-api@1 principle:code.server-judges@1
 */
export const KEY = "neuron-key", ORG = "neuron-org", INVITE = "neuron-invite";
export const key = () => sessionStorage.getItem(KEY);
export const org = () => localStorage.getItem(ORG);
const heads = (): Record<string, string> => {
  const k = key(), o = org();
  return k ? { authorization: "Bearer " + k } : o ? { "neuron-org": o } : {};
};
export const enc = encodeURIComponent;

export type OrgChoice = { id: string; name?: string };
export class HttpError extends Error {
  status: number; login?: string; found?: string; orgs?: OrgChoice[];
  constructor(status: number, msg: string, body: Record<string, unknown> = {}) {
    super(msg); this.status = status;
    this.login = typeof body.login === "string" ? body.login : undefined;
    this.found = typeof body.found === "string" ? body.found : undefined;
    this.orgs = Array.isArray(body.orgs) ? (body.orgs as OrgChoice[]) : undefined;
  }
}

/** 부르기: 쓰기(GET 아닌 것)는 로그인 세션이 받도록 neuron-web 머리를 단다 */
export async function call<T = any>(method: string, path: string, data?: unknown): Promise<T> {
  const headers = { ...heads(), ...(method === "GET" ? {} : { "neuron-web": "1", "content-type": "application/json" }) };
  let r: Response;
  try { r = await fetch(path, { method, headers, ...(data === undefined ? {} : { body: JSON.stringify(data) }) }); }
  catch { throw new HttpError(0, "서버에 닿지 못했어요. 연결을 확인해 주세요."); }
  const body = (await r.json().catch(() => ({}))) as Record<string, any>;
  if (!r.ok) throw new HttpError(r.status, body.reason || body.error || "요청이 막혔어요", body);
  return body as T;
}
export const get = <T = any>(path: string) => call<T>("GET", path);

/** 나와 내 조직(GET /v1/me): 무엇을 그릴지(give·propose·plan·first)는 서버가 정한다 */
export type Me = {
  /** emer: 이은 Emer 조직 id(잇지 않았으면 null): 번호 구성원은 Emer 조직이 관리한다 */
  org: { id: string; name?: string; emer?: string | null };
  who?: string; kind?: "person" | "agent"; role?: string;
  give: string[]; propose: boolean;
  plan: { id: string; name?: string; known: boolean; reached: string[]; lines: { id: string; used: number; limit: number | null; reached: boolean }[] };
  first: { id: string; done: boolean }[];
  acts: { export: boolean; erase: boolean };
};
