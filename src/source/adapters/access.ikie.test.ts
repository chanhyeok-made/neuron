/**
 * 원천 키 포트(SourceAccess) 계약 시험(ikie 구현): 같은 시나리오(__fixtures__/access-contract)를 ikie HTTP 어댑터로 돌린다. 바라는 권한(keyWants)은 dna 부분 이름이고 원천 종류를 모른다.
 * 옛 길과 나란히(@until 2026-12-15 옛 판정 사본을 걷는다): 옛 ikie 권한 모양(KeyAccess)·옛 키 공간 풀이(keySpaceOfAnswer)·옛 견주기(keyShapeGaps)를 이 파일에 그대로 두고, 새 길과 같은 공간·같은 빠진 것·넘치는 것 수·같은 판정을 내는지 본다.
 * 다르게 낸 것은 둘이고 일부러다: 프로젝트 목록 문서를 넣기(append)만 하거나 권한 없음(none)으로 가진 키를 옛 판정은 목록이 있다고만 보고 읽기로 쳤지만, 새 판정은 읽기가 없어 빠졌다고 한다
 * @intent rule:dna.abstract-first@1 principle:code.ports-adapters@1 principle:code.side-by-side@1 principle:data.fail-loudly@1
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { KeyView, SourceAccess } from "../../contracts/source";
import { keySpaceFileName, keySpaceOfCache } from "../../contracts/session-config";
import { ikieKeyInfo } from "../../setup/adapters/ikie-http";
import { keyShapeGaps, keySpaceOf, keyWants, type KeyExpect } from "../../setup/domain/key-shape";
import { ikieKeyHomeOfAnswer, ikieKeyView } from "./ikie-key";
import { ikieAnswerOf } from "./ikie-wire";
import { accessContract, EXPECTS } from "./__fixtures__/access-contract";

const W = (p: Partial<Record<"items" | "docs" | "propose", string>> = {}) => ({ items: "write", docs: "write", propose: "none", ...p });

/** ikie agent/key의 access 모양으로 적은 키들(이름 → access) */
const ANSWERS: Record<string, Record<string, unknown>> = {
  맞는키: { picked: [{ id: "work", name: "일", ...W() }, { id: "dna-cal", name: "DNA", items: "none", docs: "none", propose: "write" }], spaces: [{ id: "sp", name: "제품", ...W() }], docs: [{ id: "inbox", title: "제보함", access: "append" }, { id: "projects", access: "read" }] },
  공간반쓰기: { picked: [{ id: "work", name: "일", ...W() }, { id: "dna-cal", name: "DNA", items: "none", docs: "none", propose: "write" }], spaces: [{ id: "sp", name: "제품", ...W({ items: "read" }) }], docs: [{ id: "inbox", access: "write" }, { id: "projects", access: "read" }] },
  모든캘린더: { all: W(), picked: [], spaces: [{ id: "sp", name: "제품", ...W() }, { id: "other", name: "남", ...W({ docs: "read" }) }], madeSpace: { id: "sp", name: "제품" }, docs: [] },
  남의키: { picked: [{ id: "x-cal", name: "남 캘린더", ...W() }], spaces: [{ id: "other", name: "남", ...W() }], docs: [] },
  빈키: { picked: [], spaces: [], docs: [] },
};

/** ikie 공개 API 흉내: GET /api/v1/agent/key만 */
function ikieAccess(access: Record<string, unknown>): SourceAccess {
  vi.stubGlobal("fetch", async (input: string | URL) => (new URL(String(input)).pathname === "/api/v1/agent/key" ? new Response(JSON.stringify({ name: "키", access }), { status: 200 }) : new Response("{}", { status: 404 })));
  return ikieKeyInfo("https://ikie.test", "k") as SourceAccess;
}
afterEach(() => vi.unstubAllGlobals());

describe("원천 키 포트 계약", () => {
  accessContract("ikie", (s) => ikieAccess(ANSWERS[s]!));
});

// ── 옛 길(6134af9의 사본, 걷기 전까지 나란히 본다) ─────────────────────────────
// @until 2026-12-15 옛 판정 사본(oldKeyAccessOf·oldKeySpaceOfAnswer·oldKeyShapeGaps)과 나란히 시험을 걷는다
type OldPerms = { items: string; docs: string; propose: string };
type OldAccess = { name?: string; all: OldPerms | null; calendars: (OldPerms & { id: string; name: string })[]; spaces: (OldPerms & { id: string; name: string })[]; docs: { id: string; title?: string; access: string }[]; made?: { id: string; name: string } | null };
function oldKeySpaceOfAccess(made: unknown, spaces: unknown): { id: string; name?: string } | undefined {
  const m = made as { id?: unknown; name?: unknown } | null | undefined;
  if (m && typeof m.id === "string" && m.id) return { id: m.id, ...(typeof m.name === "string" ? { name: m.name } : {}) };
  const list = Array.isArray(spaces) ? (spaces as { id?: unknown; name?: unknown; docs?: unknown }[]).filter((x) => x && typeof x.id === "string" && x.id && x.docs === "write") : [];
  const ids = [...new Set(list.map((x) => x.id as string))];
  if (ids.length !== 1) return undefined;
  const one = list.find((x) => x.id === ids[0])!;
  return { id: ids[0]!, ...(typeof one.name === "string" ? { name: one.name } : {}) };
}
function oldKeySpaceOfAnswer(status: number, text: string): { kind: "ok"; space: { id: string; name?: string } } | { kind: "bad"; reason: string } {
  if (status === 401 || status === 403) return { kind: "bad", reason: "원천이 키를 받지 않았어요(HTTP " + status + "): 키가 틀렸거나 끝났어요" };
  if (status < 200 || status >= 300) return { kind: "bad", reason: "원천 HTTP " + status };
  let a: { madeSpace?: unknown; spaces?: unknown } | undefined;
  try { a = (JSON.parse(text) as { access?: { madeSpace?: unknown; spaces?: unknown } }).access; } catch { return { kind: "bad", reason: "원천 답이 JSON이 아니에요" }; }
  const space = a ? oldKeySpaceOfAccess(a.madeSpace, a.spaces) : undefined;
  return space ? { kind: "ok", space } : { kind: "bad", reason: "이 키는 공간 하나를 가리키지 않아요(만든 공간이 없고 쓰는 공간이 하나가 아니에요): 프로젝트 몫 키를 줘요" };
}
function oldKeyAccessOf(name: string | undefined, a: unknown): OldAccess | undefined {
  if (!a || typeof a !== "object") return undefined;
  const o = a as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "none");
  const perms = (v: unknown): OldPerms => { const p = (v ?? {}) as Record<string, unknown>; return { items: str(p.items), docs: str(p.docs), propose: str(p.propose) }; };
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]).filter((x) => x && typeof x.id === "string" && x.id) : []);
  return {
    ...(name ? { name } : {}),
    all: o.all && typeof o.all === "object" ? perms(o.all) : null,
    calendars: list(o.picked).map((x) => ({ id: x.id as string, name: str(x.name), ...perms(x) })),
    spaces: list(o.spaces).map((x) => ({ id: x.id as string, name: str(x.name), ...perms(x) })),
    docs: list(o.docs).map((x) => ({ id: x.id as string, ...(typeof x.title === "string" ? { title: x.title } : {}), access: str(x.access) })),
    ...(o.madeSpace && typeof (o.madeSpace as Record<string, unknown>).id === "string" ? { made: { id: (o.madeSpace as Record<string, unknown>).id as string, name: str((o.madeSpace as Record<string, unknown>).name) } } : {}),
  };
}
function oldKeyShapeGaps(e: KeyExpect, k: OldAccess): { missing: string[]; extra: string[] } {
  const writes = (p: OldPerms) => p.items === "write" || p.docs === "write";
  const full = (p?: OldPerms) => !!p && p.items === "write" && p.docs === "write";
  const cal = (id: string) => k.calendars.find((c) => c.id === id);
  const own = k.spaces.find((s) => s.id === e.space);
  const missing: string[] = [];
  if (!full(own)) missing.push(`제품 공간(${own?.name ?? e.space}) 항목·문서 쓰기`);
  if (e.work && !full(cal(e.work)) && !full(k.all ?? undefined)) missing.push(`작업 캘린더(${cal(e.work)?.name ?? e.work}) 항목·문서 쓰기`);
  if (!e.owner) {
    const d = cal(e.dna.proposals);
    // 2026-11-22 일부러 다른 것: 제안함 캘린더는 넣기만 바란다(문서 읽기를 뺐다, 전화 대화 962b7670eada60672068 차례 12)
    if (d?.propose !== "write") missing.push("DNA 캘린더 제안 쓰기");
    if (!k.docs.some((x) => x.id === e.dna.inbox && x.access !== "read")) missing.push("dna 제보함 넣기");
    if (!k.docs.some((x) => x.id === e.dna.projects)) missing.push("프로젝트 목록 읽기");
  }
  const mine = new Set([e.work, ...(e.owner ? [e.dna.proposals] : [])].filter(Boolean));
  const extra = [
    ...(k.all && writes(k.all) ? ["모든 캘린더 쓰기"] : []),
    ...k.calendars.filter((c) => writes(c) && !mine.has(c.id)).map((c) => `캘린더 ${c.name} 쓰기`),
    ...k.spaces.filter((s) => writes(s) && s.id !== e.space).map((s) => `공간 ${s.name} 쓰기`),
  ];
  return { missing, extra };
}

describe("옛 길과 나란히(키 공간·키 모양)", () => {
  const answers = [...Object.values(ANSWERS), { spaces: [{ id: "a", docs: "write" }, { id: "b", docs: "write" }] }, { spaces: [{ id: "a", name: "A", docs: "read" }] }];
  it("키의 공간: 옛 풀이와 새 풀이가 같은 답을 낸다(상태·글 모두)", () => {
    const texts: [number, string][] = [...answers.map((a): [number, string] => [200, JSON.stringify({ access: a })]), [200, "깨짐"], [200, "{}"], [401, ""], [403, ""], [500, ""]];
    for (const [s, t] of texts) expect(ikieKeyHomeOfAnswer(ikieAnswerOf(s, t))).toEqual(oldKeySpaceOfAnswer(s, t));
    for (const a of answers) { const v = ikieKeyView("키", a); expect(v?.ok && keySpaceOf(v.key)).toEqual(oldKeySpaceOfAccess(a.madeSpace, a.spaces)?.id ?? (v?.ok ? undefined : false)); }
  });
  it("옛 판이 둔 키 공간 사본(기기 임시 폴더의 {id,name})을 새 판이 그대로 읽는다", () => {
    expect(keySpaceFileName("ab")).toMatch(/ab/);
    const old = oldKeySpaceOfAnswer(200, JSON.stringify({ access: ANSWERS.모든캘린더 }));
    expect(old.kind).toBe("ok");
    expect(keySpaceOfCache(JSON.stringify((old as { space: unknown }).space))).toEqual({ id: "sp", name: "제품" });
  });
  it("키 모양: 옛 견주기와 새 견주기가 빠진 것 수·넘치는 것 수·판정(막나)이 같다", () => {
    for (const [name, a] of Object.entries(ANSWERS)) for (const e of EXPECTS) {
      const old = oldKeyShapeGaps(e, oldKeyAccessOf("키", a)!);
      const v = ikieKeyView("키", a);
      if (!v?.ok) throw new Error(`${name} 풀이 실패`);
      const now = keyShapeGaps(keyWants(e), v.key as KeyView);
      expect([name, e.owner ?? false, now.missing.length, now.extra.length, !now.missing.length]).toEqual([name, e.owner ?? false, old.missing.length, old.extra.length, !old.missing.length]);
    }
  });
  it("일부러 다른 것: 목록을 넣기만 하거나 권한 없음으로 가진 키는 새 판정에서 목록 읽기가 빠진다", () => {
    for (const access of ["append", "none"]) {
      const a = { ...ANSWERS.맞는키!, docs: [{ id: "inbox", access: "append" }, { id: "projects", access }] };
      expect(oldKeyShapeGaps(EXPECTS[0]!, oldKeyAccessOf("키", a)!).missing).toEqual([]);
      const v = ikieKeyView("키", a);
      expect(v?.ok && keyShapeGaps(keyWants(EXPECTS[0]!), v.key).missing).toEqual(["프로젝트 목록(projects) 읽기"]);
    }
  });
});
