/**
 * 선언 글의 칸 읽기(순수): 선언 파일(<제품>.config.ts)을 돌리지 않고 글만 읽어, 선언 객체의 한 자리(예: floor.checks)에 적힌 칸 이름을 낸다.
 * 다른 저장소의 선언을 바깥에서 볼 때(dna repos) 쓴다: 남의 코드를 돌리지 않고, 저장소마다 파일을 손으로 긁지도 않는다.
 * 이 자리의 선언은 돌려서 읽은 값(DnaConfig)이 정본이다: 같은 판정이 둘이 되지 않게, 글로 읽은 값이 돌려 읽은 값과 같은지 시험이 이 저장소의 선언으로 대 본다.
 * 글로 가를 수 없으면(펼침 `...`, 칸 값이 이름이나 부름, 선언 객체를 못 찾음) 짐작하지 않고 모른다고 돌려준다(principle:data.fail-loudly)
 * @intent principle:data.fail-loudly@1 principle:code.decisive-checks@1
 */

/** 칸 읽기의 답: 그 자리의 칸 이름들 | 그 자리가 없다(위 객체는 다 읽었고 그 칸이 없다) | 모른다(까닭) */
export type DeclaredKeys = { kind: "keys"; keys: string[] } | { kind: "absent" } | { kind: "unknown"; why: string };

type Tok = { t: "punct" | "name" | "str" | "other"; v: string };

/** 글을 낱말로(주석·글자·정규식·틀 글자의 안은 건너뛴다). 틀 글자의 ${…} 안은 읽지 않는다: 선언 객체의 칸이 거기 오지 않는다 */
function tokens(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const n = src.length;
  // 정규식 글자가 올 수 있는 자리: 앞 낱말이 없거나 값이 끝나지 않은 문장 부호
  const regexOk = () => { const p = out.at(-1); return !p || (p.t === "punct" && !")]}".includes(p.v)) || (p.t === "name" && ["return", "typeof", "case", "in", "of", "new", "delete", "void", "throw"].includes(p.v)); };
  while (i < n) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1, v = "";
      while (j < n && src[j] !== c) { if (src[j] === "\\") { v += src[j + 1] ?? ""; j += 2; } else v += src[j++]; }
      out.push({ t: "str", v }); i = j + 1; continue;
    }
    if (c === "`") {
      // 틀 글자: ${ … } 안의 괄호를 세며 건너뛴다(그 안의 글자·틀 글자도)
      let j = i + 1;
      while (j < n && src[j] !== "`") {
        if (src[j] === "\\") { j += 2; continue; }
        if (src[j] === "$" && src[j + 1] === "{") { j = skipBraces(src, j + 1); continue; }
        j++;
      }
      out.push({ t: "str", v: "" }); i = j + 1; continue;
    }
    if (c === "/" && regexOk()) {
      let j = i + 1, cls = false;
      while (j < n && src[j] !== "\n" && (cls || src[j] !== "/")) { if (src[j] === "\\") j++; else if (src[j] === "[") cls = true; else if (src[j] === "]") cls = false; j++; }
      j++;
      while (j < n && /[a-z]/i.test(src[j]!)) j++;
      out.push({ t: "other", v: "regex" }); i = j; continue;
    }
    if (/[A-Za-z_$]/.test(c)) { let j = i; while (j < n && /[\w$]/.test(src[j]!)) j++; out.push({ t: "name", v: src.slice(i, j) }); i = j; continue; }
    if (/[0-9]/.test(c)) { let j = i; while (j < n && /[\w.]/.test(src[j]!)) j++; out.push({ t: "other", v: src.slice(i, j) }); i = j; continue; }
    if (c === "." && src.startsWith("...", i)) { out.push({ t: "punct", v: "..." }); i += 3; continue; }
    out.push({ t: "punct", v: c }); i++;
  }
  return out;
}

/** `{`(src[at])에서 짝 `}` 다음 자리. 안의 글자·틀 글자는 건너뛴다(괄호를 세지 않는다) */
function skipBraces(src: string, at: number): number {
  let depth = 0, j = at;
  while (j < src.length) {
    const c = src[j]!;
    if (c === "'" || c === '"' || c === "`") { const q = c; j++; while (j < src.length && src[j] !== q) { if (src[j] === "\\") j++; else if (q === "`" && src[j] === "$" && src[j + 1] === "{") { j = skipBraces(src, j + 1); continue; } j++; } j++; continue; }
    if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return j + 1; }
    j++;
  }
  return j;
}

/** 객체 하나({ 다음 자리에서)의 칸: 이름 → 값의 첫 낱말 자리(값이 객체면 그 { 자리). 펼침이 있으면 spread */
function entries(ts: readonly Tok[], open: number): { keys: Map<string, number | null>; spread: boolean; end: number } | null {
  const keys = new Map<string, number | null>();
  let spread = false, i = open + 1;
  while (i < ts.length) {
    const k = ts[i]!;
    if (k.t === "punct" && k.v === "}") return { keys, spread, end: i };
    if (k.t === "punct" && k.v === ",") { i++; continue; }
    if (k.t === "punct" && k.v === "...") { spread = true; i = skipValue(ts, i + 1); continue; }
    if ((k.t === "name" || k.t === "str" || k.t === "other") && ts[i + 1]?.v === ":") { keys.set(k.v, i + 2); i = skipValue(ts, i + 2); continue; }
    // 줄인 칸(`floor,`)이나 꾸민 칸(메서드 등): 칸은 있되 값을 글로 따라가지 못한다
    if (k.t === "name") { keys.set(k.v, null); i = skipValue(ts, i + 1); continue; }
    return null;
  }
  return null;
}

/** 값 하나를 건너뛴다: 이 깊이의 , 나 } 앞까지(괄호 짝을 센다) */
function skipValue(ts: readonly Tok[], at: number): number {
  let depth = 0, i = at;
  for (; i < ts.length; i++) {
    const v = ts[i]!.t === "punct" ? ts[i]!.v : "";
    if ("([{".includes(v) && v) depth++;
    else if (")]}".includes(v) && v) { if (depth === 0) return i; depth--; }
    else if (v === "," && depth === 0) return i;
  }
  return i;
}

/** 선언의 문 이름: 지금 이름과 옛 이름(옮기기 전 선언) */
// @until 2026-12-31 옛 이름 defineDna를 걷는다(src/index.ts defineDna와 함께)
const DOORS = new Set(["defineConfig", "defineDna"]);

/** 선언 객체의 여는 { 자리: defineConfig({ … }) 또는 export default { … }. 못 찾으면 까닭 */
function rootOpen(ts: readonly Tok[]): number | string {
  for (let i = 0; i < ts.length; i++) {
    if (DOORS.has(ts[i]!.v) && ts[i]!.t === "name" && ts[i + 1]?.v === "(") return ts[i + 2]?.v === "{" ? i + 2 : `${ts[i]!.v}(…)에 객체가 바로 오지 않아요(이름이나 부름이라 글로 따라가지 못해요)`;
  }
  for (let i = 0; i < ts.length; i++) {
    if (ts[i]!.v === "export" && ts[i + 1]?.v === "default") return ts[i + 2]?.v === "{" ? i + 2 : "export default 뒤에 객체가 바로 오지 않아요(이름이나 부름이라 글로 따라가지 못해요)";
  }
  return "선언 객체(defineConfig({ … }) 또는 export default { … })를 찾지 못했어요";
}

/**
 * 선언 글에서 path 자리 객체의 칸 이름(순수). path가 비면 선언 객체의 맨 위 칸.
 * 그 칸이 없다고 말할 수 있는 것은 위 객체를 다 읽었고 펼침이 없을 때뿐이다(펼침이 있으면 모른다)
 */
export function declaredKeys(text: string, path: readonly string[]): DeclaredKeys {
  const ts = tokens(text);
  const root = rootOpen(ts);
  if (typeof root === "string") return { kind: "unknown", why: root };
  let open = root;
  for (let d = 0; ; d++) {
    const e = entries(ts, open);
    const at = ["선언", ...path.slice(0, d)].join(".");
    if (!e) return { kind: "unknown", why: `${at} 객체를 끝까지 읽지 못했어요` };
    if (d === path.length) return e.spread ? { kind: "unknown", why: `${at}에 펼침(...)이 있어 칸을 다 셀 수 없어요` } : { kind: "keys", keys: [...e.keys.keys()] };
    const key = path[d]!;
    if (!e.keys.has(key)) return e.spread ? { kind: "unknown", why: `${at}에 펼침(...)이 있어 ${key} 칸이 없다고 말할 수 없어요` } : { kind: "absent" };
    const v = e.keys.get(key);
    if (v === null || v === undefined || ts[v]?.v !== "{") return { kind: "unknown", why: `${[at, key].join(".")} 값이 객체 글이 아니라(이름·부름) 글로 따라가지 못해요` };
    open = v;
  }
}
