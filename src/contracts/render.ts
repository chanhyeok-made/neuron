/**
 * 서버 그리기의 계약(순수, 모양만, 걸음 2 ②): 자리가 선언과 자리 사실을 `POST /v1/renders`로 보내면, 서버가 문서를 자기 항목에서 채워 같은 그리기 함수로 그린 것을 돌려준다.
 * 자리 사실은 자리에서 모은 사실에서 문서(서버가 자기 항목에서 채운다)와 꾸러미 파일(서버가 자기 꾸러미에서 읽는다)을 뺀 것이다.
 * 꾸러미 판이나 조직 값 지문이 서버와 다르면 그리지 않고 skipped로 분명히 돌려준다: 다름이 코드 탓인지 입력 탓인지 가르지 못한다(principle:data.fail-loudly).
 * 그린 것은 저장하지 않는다(입력에서 나오는 상태, principle:data.facts-only): 판 id는 내용 해시라 같은 입력이면 같은 id다
 * @intent principle:data.fail-loudly@1 principle:data.facts-only@3 principle:code.checked-at-boundary@1 principle:code.one-implementation@1
 */

/** 자리가 보내는 것: 꾸러미 판, 조직 값 지문(sha256), 선언, 자리 사실(문서·꾸러미 파일 뺀 것) */
export type RenderRequest = { version: string; org: string; config: Readonly<Record<string, unknown>>; facts: Readonly<Record<string, unknown>> };

/** 서버가 그린 것: 판 id(그린 파일·판정 훅과 꾸러미 판의 sha256), 꾸러미 판, 파일(경로 → 글), 판정마다 훅 */
export type RenderDrawn = { ok: true; id: string; version: string; files: Readonly<Record<string, string>>; judges: Readonly<Record<string, readonly string[]>> };
/** 그리지 않은 것: 판이나 조직 값이 다름(skipped), 또는 서버가 못 읽은 문서가 있음(unread, 빈 그림을 같음으로 세지 않는다) */
export type RenderSkipped = { ok: false; skipped: "version" | "org"; mine: string; yours: string } | { ok: false; unread: readonly string[] };
export type RenderResponse = RenderDrawn | RenderSkipped;

/** 자리 사실에서 빼는 칸(서버가 채운다): 문서는 자기 항목에서, 꾸러미 파일과 도구(함수가 있어 JSON으로 못 보낸다)는 자기 꾸러미에서 */
export const SERVER_FILLED = ["docs", "docErrors", "docCauses", "bundled", "bundledListed", "tools"] as const;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** 들어오는 경계에서 한 번 모양을 본다: 맞으면 요청, 아니면 까닭 글. 서버가 채우는 칸을 자리가 보내면 막는다(두 곳에서 오면 어느 것이 정본인지 모른다) */
export function renderRequestIn(v: unknown): RenderRequest | string {
  if (!isObj(v)) return "본문이 JSON 객체가 아니에요";
  if (typeof v.version !== "string" || !v.version) return "version은 꾸러미 판 글이에요";
  if (typeof v.org !== "string" || !/^[0-9a-f]{64}$/.test(v.org)) return "org는 조직 값 지문(sha256 16진수 64자)이에요";
  if (!isObj(v.config)) return "config는 선언 객체예요";
  if (!isObj(v.facts)) return "facts는 자리 사실 객체예요";
  const extra = SERVER_FILLED.filter((k) => k in (v.facts as Record<string, unknown>));
  if (extra.length) return `facts에 서버가 채우는 칸이 있어요: ${extra.join(", ")}`;
  return { version: v.version, org: v.org, config: v.config, facts: v.facts };
}

/** 돌아온 응답의 모양(자리 쪽 경계) */
export function renderResponseIn(v: unknown): RenderResponse | string {
  if (!isObj(v)) return "응답이 JSON 객체가 아니에요";
  if (v.ok === true) {
    if (typeof v.id !== "string" || typeof v.version !== "string" || !isObj(v.files) || !isObj(v.judges)) return "그린 응답에 id·version·files·judges가 없어요";
    if (!Object.values(v.files).every((t) => typeof t === "string")) return "files의 글이 글이 아니에요";
    if (!Object.values(v.judges).every((h) => Array.isArray(h) && h.every((x) => typeof x === "string"))) return "judges의 훅이 글 목록이 아니에요";
    return v as RenderDrawn;
  }
  if (v.ok === false && (v.skipped === "version" || v.skipped === "org") && typeof v.mine === "string" && typeof v.yours === "string") return v as RenderSkipped;
  if (v.ok === false && Array.isArray(v.unread) && v.unread.every((x) => typeof x === "string")) return v as RenderSkipped;
  return "응답 모양이 아니에요";
}
