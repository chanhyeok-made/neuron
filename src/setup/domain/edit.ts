/** 파일 고치기 한 건과 계획: 지금 글 → 바랄 글(순수). 계획은 견주기만 하고 쓰기는 쓰임새가 포트로 한다 */
import { DNA_STAMP, sameUnstamped, stampText } from "./stamp";
import { declarationIn } from "../../contracts/declaration";
import { PLACE_DIR, readPlaced } from "../../contracts/place";

/**
 * 세션 파일이 하는 일: context는 하네스가 모델에 싣는 글(지시 글·경로 규칙·의도 사본), guard는 지킴 장치(입구·훅 설정·디스패처).
 * 세션 프로젝트가 아닌 자리는 맥락만 걷고 지킴 장치는 둔다: 그 자리 입구가 남의 세션의 고치기를 막는다(rule:dna.session-project)
 */
export type SessionRole = "context" | "guard";

type EditBase = {
  path: string;
  /** 누가 세우나(모듈·어댑터 이름): 계획에 함께 보인다 */
  by: string;
  /** 사람이 읽는 한 줄 */
  what: string;
  /** check에서 어긋남을 무엇으로 보나: error(선언과 다르다), warn(바깥에서 받는 것의 새 판이 나왔다) */
  drift?: "error" | "warn";
  executable?: boolean;
  /** 꾸러미에 실어 내보내는 원천 사본(전역 문서·제품 표): copies가 이것만 쓴다 */
  packaged?: true;
  /** 이 파일이 없어야 한다(dna가 만든 파일 중 원천에서 사라진 것을 지운다). next는 부르지 않는다 */
  remove?: boolean;
  /** 있는 파일만 고친다: 지금 글이 없으면 이 고치기는 건너뛴다(없는 글을 ""로 보고 새 파일을 만들지 않게. 선언 옮기기) */
  onlyIfExists?: true;
  /** 이 고치기가 .gitignore에 더하는 세션 자리: 예전에 커밋했던 것은 apply가 git에서 뺀다(파일은 그대로) */
  ignores?: readonly string[];
  next(current: string | null): string;
};

/**
 * 만드는 때(at). 없으면 저장소에 커밋하는 파일(apply가 쓰고 check가 어긋남을 본다).
 * "session"은 세션 자리를 세울 때 원천에서 만드는 파일(커밋하지 않는다): 세우기(prepare)와 apply가 쓰고, check는 어긋남으로 보지 않는다.
 * 세션 파일은 하는 일(serves)을 꼭 밝힌다(빠뜨리면 타입이 막는다)
 */
export type FileEdit = EditBase & ({ at?: undefined; serves?: undefined } | { at: "session"; serves: SessionRole });

export type Change = { path: string; by: string[]; what: string[]; kind: "create" | "update" | "delete"; drift: "error" | "warn"; executable: boolean; text: string; /** 지금 글(없으면 null). 다른 줄을 보이려고(changedLines) */ before?: string | null };

/** 같은 파일을 여러 고치기가 차례로 고친다(선언 순서). 바뀌는 파일마다 한 건 */
/** version: 돌고 있는 dna 판(만든 판 표시를 채운다, stamp.ts). 모르면 null */
export function planEdits(edits: readonly FileEdit[], current: (path: string) => string | null, version: string | null = null): Change[] {
  const order: string[] = [];
  const state = new Map<string, { before: string | null; text: string | null; by: string[]; what: string[]; drift: "error" | "warn"; executable: boolean }>();
  for (const e of edits) {
    let s = state.get(e.path);
    // 새 자리 폴더로 옮기는 파일은 옛 폴더 쌍둥이의 글에서 시작한다(지금 글을 이어 고치는 고치기가 옮길 때 글을 잃지 않게). 지금 글(before)은 그대로라 새 길은 만들기로 보인다
    if (!s) { const before = current(e.path); s = { before, text: before ?? (e.path.startsWith(`${PLACE_DIR}/`) ? readPlaced(e.path, current) : null), by: [], what: [], drift: "warn", executable: false }; state.set(e.path, s); order.push(e.path); }
    if (e.onlyIfExists && s.text === null) continue;
    const next = e.remove ? null : e.next(s.text);
    if (next !== s.text) { if (!s.by.includes(e.by)) s.by.push(e.by); if (!s.what.includes(e.what)) s.what.push(e.what); if ((e.drift ?? "error") === "error") s.drift = "error"; }
    s.text = next;
    s.executable ||= !!e.executable;
  }
  return order.flatMap((path) => {
    const s = state.get(path)!;
    if (s.text !== null && s.text.includes(DNA_STAMP)) { const t = stampText(s.text, version); s.text = s.before !== null && sameUnstamped(s.before, t) ? s.before : t; }
    if (s.text === s.before) return [];
    const kind = s.text === null ? "delete" : s.before === null ? "create" : "update";
    return [{ path, by: [...new Set(s.by)], what: s.what, kind, drift: s.drift, executable: s.executable, text: s.text ?? "", before: s.before }];
  });
}

/**
 * 고치기의 다른 줄(순수): 지금 글에만 있는 줄(-)과 새 글에만 있는 줄(+), 줄 차례는 보지 않는다. max줄까지, 넘으면 남은 수를 한 줄로.
 * check가 막을 때 무엇이 다른지 보인다: CI에서만 다른 파일(.dna/made.json)이 \`~ 경로\` 한 줄로만 나와, 다른 곳을 가릴 길이 없었다(2026-11-22 한 소비 저장소, 전화 대화 62248189c9ccb64abb9a 차례 3)
 * @intent principle:data.fail-loudly@1 principle:meta.fact-checked@2
 */
export function changedLines(c: Pick<Change, "text" | "before" | "kind">, max = 12): string[] {
  if (c.kind !== "update" || c.before == null) return [];
  const was = c.before.split("\n"), now = c.text.split("\n");
  const a = new Set(was), b = new Set(now);
  const lines = [...was.filter((l) => !b.has(l)).map((l) => `- ${l.trim()}`), ...now.filter((l) => !a.has(l)).map((l) => `+ ${l.trim()}`)];
  if (!lines.length) return ["(줄 차례만 달라요)"];
  return lines.length > max ? [...lines.slice(0, max), `…그 밖 ${lines.length - max}줄`] : lines;
}

export const renderChanges = (cs: readonly Change[]) => (cs.length ? cs.map((c) => `${({ create: "+", update: "~", delete: "-" })[c.kind]} ${c.path}  (${c.by.join(", ")}) ${c.what.join("; ")}`).join("\n") : "바꿀 것이 없어요");

/**
 * 선언 파일의 옛 꼴을 옮겨 고치기(모듈이 판을 받는 것만으로 선언이 따라오게): 이 자리에 있는 선언 파일(<제품>.config.ts·.mts)만 고치고,
 * 없으면 고치지 않는다. 이름을 <제품>.config.ts로 정해 두고 없는 글을 ""로 보면 .mts 저장소에 빈 .ts가 생겨 다음 실행이 그것을 읽고 죽는다(한 소비 저장소 PR #60, 2026-11-16).
 * files: 모듈이 wants.files로 DECLARATION_FILES를 받은 저장소 파일 사실
 * @intent principle:meta.fix-at-source@5 principle:data.fail-loudly@1
 */
export function declarationEdit(files: Readonly<Record<string, string | null | undefined>>, by: string, what: string, rewrite: (text: string) => string): FileEdit[] {
  const path = declarationIn(files);
  if (!path) return [];
  return [{ path, by, what, onlyIfExists: true, next: (cur) => rewrite(cur ?? "") }];
}
