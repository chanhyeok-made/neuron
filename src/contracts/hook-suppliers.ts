/** 준비하는 쪽이 승인한 훅 공급자. 제품 정책·하네스 이름은 이 계약에 없다.
 * v1: 도구 앞/세션 시작. v2: 동기 도구 뒤 전달 추가(도달·실패 의미는 하네스 계약). 실행 파일과 모든 코드 의존 파일은 해시로 고정한다.
 * @intent principle:code.checked-at-boundary@1 principle:code.ports-adapters@1
 */
export type HookSupplierFile = { path: string; sha256: string };
type SupplierEvent = "before-tool" | "session-start" | "after-tool";
export type HookSupplier<Event extends SupplierEvent = SupplierEvent> = {
  id: string;
  executable: string;
  args: string[];
  files: HookSupplierFile[];
  hooks: { event: Event; tools?: string; sources?: string[]; timeoutSec: number }[];
};
export type HookSuppliers =
  | { version: 1; suppliers: HookSupplier<Exclude<SupplierEvent, "after-tool">>[] }
  | { version: 2; suppliers: HookSupplier[] };

/** 스크립트에 함께 싣는 독립된 경계 검사. 모르는 칸/판은 조용히 버리지 않는다. */
export function hookSuppliersProblem(value: unknown): string | null {
  const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const keys = (v: Record<string, unknown>, allowed: string[]) => Object.keys(v).every((k) => allowed.includes(k));
  const path = (v: unknown): v is string => typeof v === "string" && v.startsWith("/") && !/[\x00-\x1f]/.test(v) && !v.split("/").some((p) => p === "." || p === "..") && !v.includes("//") && !v.endsWith("/");
  if (!obj(value) || !keys(value, ["version", "suppliers"]) || (value.version !== 1 && value.version !== 2) || (!Array.isArray(value.suppliers) || !value.suppliers.length)) return "hookSuppliers는 {version:1|2,suppliers:[…]}예요";
  const ids = new Set<string>(), hashes = new Map<string, string>();
  for (const s of value.suppliers) {
    if (!obj(s) || !keys(s, ["id", "executable", "args", "files", "hooks"]) || typeof s.id !== "string" || !/^[a-z][a-z0-9-]{0,63}$/.test(s.id) || ids.has(s.id)) return "공급자 id는 중복 없는 소문자·숫자·- 이름이에요";
    ids.add(s.id);
    if (!path(s.executable) || !Array.isArray(s.args) || !s.args.every((a) => typeof a === "string" && !a.includes("\0"))) return s.id + ": executable 절대 경로와 args 글 목록이 필요해요";
    if (!Array.isArray(s.files) || !s.files.length) return s.id + ": 보호할 실행/의존 files가 필요해요";
    const paths = new Set<string>();
    for (const f of s.files) {
      if (!obj(f) || !keys(f, ["path", "sha256"]) || !path(f.path) || typeof f.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(f.sha256) || paths.has(f.path)) return s.id + ": files에는 중복 없는 절대 경로와 SHA256이 필요해요";
      if (hashes.has(f.path) && hashes.get(f.path) !== f.sha256) return "같은 보호 파일의 해시가 달라요: " + f.path;
      paths.add(f.path); hashes.set(f.path, f.sha256);
    }
    if (!paths.has(s.executable)) return s.id + ": executable도 files에 있어야 해요";
    if (!Array.isArray(s.hooks) || !s.hooks.length) return s.id + ": hooks가 비었어요";
    const events = new Set<string>();
    for (const h of s.hooks) {
      if (!obj(h) || !keys(h, ["event", "tools", "sources", "timeoutSec"]) || (h.event !== "before-tool" && h.event !== "session-start" && !(value.version === 2 && h.event === "after-tool")) || events.has(h.event)) return s.id + ": 중복 없는 before-tool·session-start, 판 2는 after-tool도 지원해요";
      events.add(h.event);
      if (!Number.isInteger(h.timeoutSec) || Number(h.timeoutSec) < 1 || Number(h.timeoutSec) > 60) return s.id + ": timeoutSec는 1~60초예요";
      if (h.event !== "session-start") {
        if (h.sources !== undefined || typeof h.tools !== "string" || !h.tools) return s.id + ": 도구 이벤트에는 tools 정규식이 필요해요";
        try { new RegExp("^(?:" + h.tools + ")$"); } catch { return s.id + ": tools 정규식이 틀려요"; }
      } else if (h.tools !== undefined || (h.sources !== undefined && (!Array.isArray(h.sources) || !h.sources.length || !h.sources.every((v) => typeof v === "string" && /^[a-z][a-z0-9-]*$/.test(v))))) return s.id + ": session-start sources는 까닭 이름 목록이에요";
    }
  }
  return null;
}
