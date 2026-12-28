import { type AdminView, bodyLine, type Can, jsonOf, type KeyBodies, type KeyGrants, type KeyWant, type SourceAdmin } from "../../frame";
/**
 * ikie 원천을 처음 세우는 어댑터(SourceAdmin·KeyBodies의 ikie 구현)와 그 아래 ikie 공개 API(접근 키 Bearer, IkieApi). 비밀은 조립 지점이 넘긴다.
 * ikie의 키 권한 모양(캘린더·공간·문서 권한, 설정 키 안에 드나: key-issue keyOverreach)은 이 파일만 안다: neuron은 부분 이름과 권한(KeyWant)으로만 말한다.
 * 2026-11-18 설계 9611e4f1 4차례: domain/key-shape의 ikie 권한 모양(KeyPerms·KeyShape·IssuerAccess·setupKeyGaps)과 ports의 IkieSetup을 여기로 옮겼다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-engine@1
 */

/** ikie 칸 하나(PUT /api/v1/docs/{id}/fields) */
export type IkieFieldInput = { name: string; type: "text" | "number" | "select" | "relation" | "url" | "date" | "created_time"; required?: boolean; unique?: boolean; noDecrease?: boolean; options?: { name: string }[]; target?: string | null };
/** ikie 캘린더·공간 하나의 권한 */
export type KeyPerms = { items: string; docs: string; propose: string };
/** ikie 새 키의 권한: 캘린더마다, 새 공간(만들기), 문서마다 */
export type KeyShape = { calendars: (KeyPerms & { id: string })[]; space: KeyPerms; docs: { id: string; access: "read" | "append" | "tail" | "write" }[] };
/** 설정 키 자신(GET agent/key)의 권한: 새 키가 이 안에 들어야 만들어지고, 쓸 때마다 다시 이 안에 들어야 산다 */
export type IssuerAccess = { all: KeyPerms | null; picked: readonly (KeyPerms & { id: string })[]; docs: readonly { id: string; access: string }[]; makeSpace: KeyPerms | null; makeKeys: boolean };
/** 설정 키가 만드는 프로젝트 키: 이름·공간 이름·날수와 ikie 키 권한 */
export type KeyMint = { name: string; spaceName: string; expiry: number } & KeyShape;

/**
 * ikie 공개 API(접근 키 하나로): 키가 쓸 수 있는 캘린더, 할 일·문서 만들기, 문서를 데이터베이스로 만들기. ikie 어댑터들(ikieAdmin·ikiePartWrites)이 쓴다.
 * 키로는 캘린더를 만들 수 없다: 캘린더는 키가 이미 쓰는 것에서 고른다. 설정 키면 프로젝트 몫의 새 키와 공간을 만든다(mintKey).
 * wide는 캘린더를 이름 대지 않는 쓰기 권한(모든 캘린더, 공간 모두)의 이름: 키로는 그 안의 캘린더를 읽을 수 없어 고르지 못한다.
 * space는 키의 제품 공간: made는 이 키가 이미 만든 공간, can은 아직 없을 때 만들 수 있나(키 하나에 공간 하나)
 */
export interface IkieApi {
  calendars(): Promise<{ ok: true; calendars: { id: string; name: string; items: string; docs: string }[]; wide?: string[]; space?: { can: boolean; made: { id: string; name: string } | null; writable?: { id: string; name: string }[] }; proposeTo?: string[];
    /** 키 자신의 권한(설정 키로 새 키를 만들 때 그 안에 드나 본다) */ issuer?: IssuerAccess;
    /** 키 자신이 끝나는 때(ms). 없으면 끝나지 않는다: 이 키가 만드는 키는 이보다 오래 살 수 없다 */ expiresAt?: number } | { ok: false; error: string }>;
  /** 설정 키로 프로젝트 키를 만들고(POST /api/v1/agent-keys/new) 그 키로 새 공간을 만든다. 만든 키는 쓸 때마다 설정 키 안에 들어야 산다 */
  mintKey?(m: KeyMint): Promise<{ ok: true; secret: string; space: { id: string; name: string } } | { ok: false; error: string }>;
  createSpace(name: string): Promise<{ ok: true; id: string } | { ok: false; error: string }>;
  createDoc(d: { title: string; body: string; itemId?: string; parentId?: string; spaceId?: string; /** parentId가 데이터베이스면 새 행의 칸 값 */ values?: Readonly<Record<string, unknown>> }): Promise<{ ok: true; id: string } | { ok: false; error: string }>;
  saveFields(docId: string, fields: readonly IkieFieldInput[]): Promise<{ ok: true } | { ok: false; error: string }>;
  /** 선택 칸에 빠진 선택지만 더한다(있는 선택지와 그 값은 그대로). 원천은 선택지를 id로 맞춰서 있는 것은 id로 함께 보낸다 */
  addOptions(docId: string, field: string, names: readonly string[]): Promise<{ ok: true } | { ok: false; error: string }>;
  /** 행의 칸 값을 쓴다(보낸 칸만, 칸은 이름, 선택은 선택지 이름) */
  setValues(docId: string, values: Readonly<Record<string, unknown>>): Promise<{ ok: true } | { ok: false; error: string }>;
}

/** 새 키가 받을 것(ikie 말): 이름·만료와 권한. 프로젝트 키(init)와 설정 키(setup-key)·선 프로젝트 키(project-key)가 같이 쓴다 */
export type NewKey = { name: string; expiry: number | "never"; all?: KeyPerms | null; picked: IssuerAccess["picked"]; spaces?: IssuerAccess["picked"]; docs: IssuerAccess["docs"]; makeSpace: KeyPerms | null; makeKeys?: boolean;
  /** 같은 주인의 다른 키가 만든 공간 전부의 문서 읽기(ikie가 요청마다 셈한다, 공간별로 빼는 칸은 없다) */ readMade?: boolean };

/**
 * ikie가 새 키로 받는 몸(순수, 한 곳): POST /api/v1/agent-keys/new 몸이고, 키 요청(POST /api/v1/key-requests, KeyRequestBody)은 여기에 받는 쪽 publicKey만 더한다.
 * 붙지 않은 문서·태그는 주지 않는다. 모든 캘린더·고른 공간·키 만들기·만든 공간 읽기는 줄 때만 싣는다
 */
export function newKeyBody(k: NewKey): Record<string, unknown> {
  return { name: k.name, expiry: k.expiry, ...(k.all ? { all: k.all } : {}), picked: k.picked, ...(k.spaces?.length ? { spaces: k.spaces } : {}), account: { docs: "none", tags: "none" }, docs: k.docs, makeSpace: k.makeSpace, ...(k.makeKeys ? { makeKeys: true } : {}), ...(k.readMade ? { readMade: true } : {}) };
}

/**
 * neuron 권한 → ikie 캘린더·공간 권한: 쓰기는 항목·문서 쓰기, 읽기는 항목·문서 읽기, 넣기는 제안 쓰기.
 * 일부(part)면 그 몫만: items는 항목 쓰기·문서 읽기, docs는 문서만(쓰기면 문서 쓰기, 읽기면 문서 읽기, 항목 없음)
 */
const permsOf = (can: readonly Can[], part?: KeyWant["part"]): KeyPerms => {
  const w = can.includes("write"), r = w || can.includes("read");
  const items = part === "docs" ? "none" : part === "items" ? (w ? "write" : r ? "read" : "none") : w ? "write" : r ? "read" : "none";
  const docs = part === "items" ? (r ? "read" : "none") : w ? "write" : r ? "read" : "none";
  return { items, docs, propose: can.includes("add") ? "write" : "none" };
};
/**
 * neuron 권한 → ikie 문서 하나의 동작: 쓰기·(읽기와 넣기)는 쓰기, 넣기만은 새 행 넣기(append, 읽기를 품지 않는다), 덧붙이기만은 끝에 덧붙이기(tail, ikie #1804), 읽기는 읽기.
 * 아무것도 없으면 싣지 않는다. 덧붙이기에 다른 것이 같이 오면 ikie에 맞는 동작이 하나로 없어 쓰기로 넓히지 않고 실패한다
 */
const docAccessOf = (can: readonly Can[]): KeyShape["docs"][number]["access"] | null | Error =>
  can.includes("tail") ? (can.length === 1 ? "tail" : new Error(`덧붙이기(tail)와 ${can.filter((c) => c !== "tail").join("·")}를 함께 주는 ikie 문서 동작은 없어요`))
  : can.includes("write") || (can.includes("add") && can.includes("read")) ? "write" : can.includes("add") ? "append" : can.includes("read") ? "read" : null;
const docsOf = (wants: readonly KeyWant[]): { ok: true; docs: KeyShape["docs"] } | { ok: false; error: string } => {
  const docs: KeyShape["docs"] = [];
  for (const w of wants.filter((x) => x.doc)) {
    const access = docAccessOf(w.can);
    if (access instanceof Error) return { ok: false, error: `${w.name}(${w.ref}): ${access.message}` };
    if (access) docs.push({ id: w.ref, access });
  }
  return { ok: true, docs };
};

/** 새 키 권한(neuron 말) → ikie 키 권한(순수): 자리 권한은 캘린더, 문서 하나는 문서, 새 집은 새 공간(공간 만들기) */
export function ikieKeyShapeOf(g: KeyGrants): KeyShape {
  return {
    calendars: g.wants.filter((w) => !w.doc && !w.space && !w.scope).map((w) => ({ id: w.ref, ...permsOf(w.can, w.part) })),
    space: permsOf(g.home),
    docs: g.wants.filter((w) => w.doc).flatMap((w) => { const access = docAccessOf(w.can); return access && !(access instanceof Error) ? [{ id: w.ref, access }] : []; }),
  };
}

const RANK: Record<string, number> = { none: 0, read: 1, write: 2 };
const levelIn = (a: string, b: string) => (RANK[a] ?? 0) <= (RANK[b] ?? 0);
const proposes = (p: KeyPerms) => p.propose === "write" || p.items === "write";
const permsIn = (a: KeyPerms, b: KeyPerms) => levelIn(a.items, b.items) && levelIn(a.docs, b.docs) && (a.propose === "none" || proposes(b));
const NONE: KeyPerms = { items: "none", docs: "none", propose: "none" };
const say = (p: KeyPerms) => [p.items === "write" ? "항목 쓰기" : p.items === "read" ? "항목 읽기" : "", p.docs === "write" ? "문서 쓰기" : p.docs === "read" ? "문서 읽기" : "", p.propose === "write" ? "제안 쓰기" : ""].filter(Boolean).join("·");

/**
 * 새 키(child)가 설정 키(issuer) 밖으로 넘는 곳(순수): ikie가 만들 때와 쓸 때마다 보는 판단(ikie 서버의 key-issue keyOverreach)을 neuron이 만드는 키 모양에 맞춰 같은 차례로 본다.
 * 고른 캘린더는 설정 키가 그 캘린더에 준 것, 없으면 모든 캘린더 권한과 견준다. 새 공간은 설정 키가 모르는 공간이라 모든 캘린더 권한과 견준다
 * (2026-11-10 infra는 모든 캘린더 쓰기가 없는 설정 키로 만들어 새 공간에서 곧 멈췄다, 401: 새 공간은 키를 만든 뒤에 생겨 ikie가 만들 때 볼 수 없다).
 * 고른 문서는 여기서 보지 않는다: ikie는 설정 키가 그 문서에 닿나(keyReachesDoc: 문서·위 문서에 준 동작, 붙은 캘린더의 권한(모든 캘린더 포함), 공간·계정 권한)를
 * 문서 사실(붙은 캘린더·집 공간·위 문서)로 보고, 그 사실은 neuron이 모른다. 같은 문서 줄하고만 견주던 neuron 판정이 ikie보다 좁아, 모든 캘린더 문서 쓰기로 이미 읽히는
 * 전역 문서 셋을 빠졌다고 막았다(2026-11-22 새 번호 front, 전화 대화 180f5540a00b7da8cbe4·ikie 답 41d28184b607441e5d04 차례 2). 문서가 닿지 않으면 ikie가 키를 만들기 전에 403 key_scope로 거절한다(mintKey가 알린다)
 * @intent principle:code.one-implementation@1 principle:meta.one-source@3
 */
export function ikieMintGaps(issuer: IssuerAccess, child: KeyShape): string[] {
  const at = (id: string) => issuer.picked.find((c) => c.id === id) ?? issuer.all ?? NONE;
  return [
    ...(issuer.makeKeys ? [] : ["키 만들기"]),
    ...(issuer.makeSpace && permsIn(child.space, issuer.makeSpace) ? [] : [`공간 만들기(${say(child.space)})`]),
    ...(permsIn(child.space, issuer.all ?? NONE) ? [] : [`모든 캘린더 ${say(child.space)}(새 공간이 이 권한으로 덮여야 만든 키가 살아요)`]),
    ...child.calendars.filter((c) => !permsIn(c, at(c.id))).map((c) => `캘린더 ${c.id} ${say(c)}`),
  ];
}

/** 사람이 ikie 키 권한을 켜는 자리 */
export const IKIE_KEY_FIX = "ikie 설정 › 연결한 도구 › 접근 키";
/** 사람이 ikie 화면에서 할 일(AdminView.guide) */
export const IKIE_ADMIN_GUIDE = { renew: "키 자세히에서 만료를 늘려 다시 만들고(Regenerate)", newKey: `ikie 앱(${IKIE_KEY_FIX})에서 이 저장소 몫의 키를 만들고(작업 캘린더 항목·문서 쓰기, "공간 만들기" 켬)` } as const;
const fullWrite = (p: { items: string; docs: string }) => p.items === "write" && p.docs === "write";

/**
 * ikie를 세우는 어댑터(SourceAdmin): 키가 서 있는 모습(GET agent/key), 집은 ikie 공간, 맨 위 문서는 공간 맨 위 문서, 새 키는 설정 키로(키와 공간을 함께)
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1
 */
export function ikieAdmin(api: IkieApi): SourceAdmin {
  const mint = api.mintKey?.bind(api);
  return {
    async standing() {
      const c = await api.calendars();
      if (!c.ok) return c;
      const issuer = c.issuer;
      const view: AdminView = {
        // 작업 기록의 할 일 줄은 항목·문서를 모두 쓰는 캘린더에만 둔다
        work: c.calendars.filter(fullWrite).map(({ id, name }) => ({ id, name })),
        wide: c.wide ?? [],
        home: { made: c.space?.made ?? null, can: !!c.space?.can, ...(c.space?.writable ? { writable: c.space.writable } : {}) },
        adds: c.proposeTo ?? [],
        ...(c.expiresAt !== undefined ? { expiresAt: c.expiresAt } : {}),
        ...(issuer && mint ? { mint: { gaps: (g: KeyGrants) => ikieMintGaps(issuer, ikieKeyShapeOf(g)), fix: IKIE_KEY_FIX } } : {}),
        guide: IKIE_ADMIN_GUIDE,
      };
      return { ok: true, view };
    },
    makeHome: (name) => api.createSpace(name),
    addTop: (home, title, body) => api.createDoc({ title, body, spaceId: home }),
    ...(mint
      ? {
          async mintKey(o) {
            const r = await mint({ name: o.name, spaceName: o.homeName, expiry: o.days, ...ikieKeyShapeOf(o) });
            return r.ok ? { ok: true, secret: r.secret, home: r.space } : r;
          },
        }
      : {}),
  };
}

/** 같은 자리의 권한은 뒤의 것(also)이 앞의 것을 갈음한다(차례는 앞의 것대로, 새 자리는 끝에) */
const overlay = (a: readonly KeyWant[], b: readonly KeyWant[]): KeyWant[] => [...a.map((w) => b.find((x) => x.ref === w.ref && !!x.doc === !!w.doc) ?? w), ...b.filter((x) => !a.some((w) => w.ref === x.ref && !!x.doc === !!w.doc))];

/**
 * ikie 키 요청 몸(순수): 설정 키와 선 프로젝트 키.
 * 설정 키는 새 키(child)를 품는다(ikieMintGaps가 빈 목록): 모든 캘린더에 새 공간과 같은 권한(새 공간은 설정 키가 모르는 공간이라 모든 캘린더와 견준다),
 * 공간 만들기·키 만들기, 그리고 항목·문서를 모두 쓰는 자리(작업 캘린더)는 따로 골라 둔다(init이 그 하나를 새 키의 작업 캘린더로 고른다). 만료는 없다.
 * 선 프로젝트 키는 공간 만들기 대신 선 공간 하나에 쓰고, 목록 칸 "받는 문서"(남의 문서와 선언한 자리 권한)를 더한다(겹치면 실패).
 * 선언한 키 몫은 ikie 칸으로: 새 공간 만들기(scope new)는 makeSpace(동작이 상한), 만든 공간(scope made)은 readMade. 선언이 없으면 공간 만들기는 없고 readMade는 싣지 않는다
 */
export const IKIE_KEY_BODIES: KeyBodies = {
  setup({ name, child, also }) {
    const s = ikieKeyShapeOf({ home: child.home, wants: overlay(child.wants, also) });
    return newKeyBody({ name, expiry: "never", all: s.space, picked: s.calendars.filter(fullWrite), docs: s.docs, makeSpace: s.space, makeKeys: true });
  },
  standing({ name, days, home, homeCan, wants }) {
    const s = ikieKeyShapeOf({ home: homeCan, wants });
    const docs = docsOf(wants);
    // 공간 자리(선언한 권한의 공간 줄)는 고른 공간(spaces)으로, 선 공간 뒤에
    const spaces = [{ id: home, ...s.space }, ...wants.filter((w) => w.space && !w.doc).map((w) => ({ id: w.ref, ...permsOf(w.can, w.part) }))];
    const make = wants.find((w) => w.scope === "new");
    const readMade = wants.some((w) => w.scope === "made");
    return docs.ok ? { ok: true, body: newKeyBody({ name, expiry: days, picked: s.calendars, spaces, docs: docs.docs, makeSpace: make ? permsOf(make.can, make.part) : null, readMade }) } : docs;
  },
};

const TIMEOUT = 15_000;

/** IkieApi를 ikie 공개 API로 */
export function httpIkieApi(origin: string, key: string): IkieApi {
  const call = async <T>(method: string, path: string, body?: unknown): Promise<{ ok: true; d: T } | { ok: false; error: string; status?: number; code?: string }> => {
    const r = await fetch(`${origin}${path}`, { method, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(TIMEOUT) }).catch((e: Error) => e);
    if (r instanceof Error) return { ok: false, error: `연결 안 됨: ${r.message}` };
    if (!r.ok) {
      const text = await r.text().catch(() => "");
      let code: string | undefined;
      try { code = (JSON.parse(text) as { error?: unknown }).error as string | undefined; } catch { code = undefined; }
      return { ok: false, error: `${method} ${path}: HTTP ${r.status} ${bodyLine(text, 200)}`, status: r.status, ...(typeof code === "string" ? { code } : {}) };
    }
    const j = await jsonOf(r);
    return j.ok ? { ok: true, d: j.d as T } : { ok: false, error: `${method} ${path}: ${j.error}`, status: r.status };
  };
  return {
    async calendars() {
      type Perms = { items: string; docs: string; propose?: string };
      const r = await call<{ expiresAt?: number | null; access: { all?: Perms | null; picked: (Perms & { id: string; name: string })[]; spaces?: (Perms & { id?: string; name: string })[]; makeSpace?: Perms | null; madeSpace?: { id: string; name: string } | null; makeKeys?: boolean; docs?: { id: string; access: string }[] } }>("GET", "/api/v1/agent/key");
      if (!r.ok) return r;
      const writes = (p: Perms) => p.items === "write" && p.docs === "write";
      // 모든 캘린더·공간 모두(ikie 2026-11 권한 개편)는 캘린더를 이름 대지 않는다: 고르지 못하니 이름만 알린다
      const wide = [...(r.d.access.all && writes(r.d.access.all) ? ["모든 캘린더"] : []), ...(r.d.access.spaces ?? []).filter(writes).map((s) => `공간 ${s.name} 모두`)];
      // 쓰기 공간(id가 있는 것): 사람이 앱에서 공간을 먼저 만들고 그 공간 하나에 쓰기를 준 키는 공간 만들기 없이 그 공간에 세운다
      const writable = (r.d.access.spaces ?? []).filter((x) => writes(x) && x.id).map((x) => ({ id: x.id!, name: x.name }));
      const space = { can: !!r.d.access.makeSpace, made: r.d.access.madeSpace ?? null, ...(writable.length ? { writable } : {}) };
      // 넣을 수 있는 자리(제안함 권한을 init이 본다): 제안 쓰기가 있는 캘린더·공간, 그리고 넣기(덧붙이기·쓰기)가 있는 문서 하나(제안함이 집의 부분이면 문서다)
      const proposeTo = [...[...r.d.access.picked, ...(r.d.access.spaces ?? [])].filter((x) => x.propose === "write" && x.id).map((x) => x.id!), ...(r.d.access.docs ?? []).filter((d) => d.access === "append" || d.access === "write").map((d) => d.id)];
      const perms = (p: Perms) => ({ items: p.items, docs: p.docs, propose: p.propose ?? "none" });
      const a = r.d.access;
      const issuer = { all: a.all ? perms(a.all) : null, picked: a.picked.map((c) => ({ id: c.id, ...perms(c) })), docs: (a.docs ?? []).map(({ id, access }) => ({ id, access })), makeSpace: a.makeSpace ? perms(a.makeSpace) : null, makeKeys: !!a.makeKeys };
      return { ok: true, calendars: r.d.access.picked.map(({ id, name, items, docs }) => ({ id, name, items, docs })), wide, space, proposeTo, issuer, ...(typeof r.d.expiresAt === "number" ? { expiresAt: r.d.expiresAt } : {}) };
    },
    async mintKey(m) {
      // ikie에는 키와 공간을 한 번에 만드는 길이 없다: 설정 키로 좁은 키를 만들고(POST /agent-keys/new, 공간 만들기 권한을 준다), 그 새 키로 공간을 만든다
      const body = newKeyBody({ name: m.name, expiry: m.expiry, picked: m.calendars, docs: m.docs, makeSpace: m.space });
      const r = await call<{ key?: { id: string }; secret?: string }>("POST", "/api/v1/agent-keys/new", body);
      // 계정의 살아 있는 키가 상한이면 ikie가 409 key_limit을 준다(ikie #1731, 그전엔 404 not_found): 사람만 풀 수 있으니 할 일을 분명히 알린다
      if (!r.ok && r.code === "key_limit") return { ok: false, error: `ikie 계정의 살아 있는 키가 상한에 닿아 새 키를 만들 수 없어요: 사람이 ikie 설정 › 연결한 도구 › 접근 키에서 안 쓰는 키를 철회하고 다시 init해요 (${r.error})` };
      // 설정 키가 닿지 않는 자리(문서 하나 등)는 ikie가 키를 만들기 전에 403 key_scope로 거절한다(ikieMintGaps가 보지 않는 문서 닿음): 무엇을 켤지 그대로 알린다
      if (!r.ok && r.code === "key_scope") return { ok: false, error: `설정 키가 새 키에 줄 권한에 닿지 않아 ikie가 키를 만들지 않았어요: ${IKIE_KEY_FIX}에서 설정 키에 그 권한을 켜고 다시 init해요 (${r.error})` };
      if (!r.ok) return { ok: false, error: r.error };
      if (!r.d.secret) return { ok: false, error: "설정 키 답에 새 키가 없어요" };
      const made = await httpIkieApi(origin, r.d.secret).createSpace(m.spaceName);
      if (!made.ok) return { ok: false, error: `새 키(${m.name})는 만들었지만 그 키로 공간을 만들지 못했어요: ${made.error}` };
      return { ok: true, secret: r.d.secret, space: { id: made.id, name: m.spaceName } };
    },
    async createSpace(name) {
      const r = await call<{ error: string | null; id: string | null }>("POST", "/api/v1/spaces", { name });
      if (!r.ok) return r;
      return r.d.id ? { ok: true, id: r.d.id } : { ok: false, error: `공간을 만들지 못했어요: ${r.d.error ?? "까닭 모름"}` };
    },
    async createDoc(d) {
      const r = await call<{ id: string }>("POST", "/api/v1/docs", d);
      return r.ok ? { ok: true, id: r.d.id } : r;
    },
    async saveFields(docId, fields: readonly IkieFieldInput[]) {
      const r = await call<unknown>("PUT", `/api/v1/docs/${encodeURIComponent(docId)}/fields`, { fields });
      return r.ok ? { ok: true } : r;
    },
    async addOptions(docId, field, names) {
      type F = { id: string; name: string; type: string; required?: boolean; unique?: boolean; noDecrease?: boolean; options?: { id: string; name: string }[] };
      const got = await call<{ fields: F[] }>("GET", `/api/v1/docs/${encodeURIComponent(docId)}/fields`);
      if (!got.ok) return got;
      const f = got.d.fields.find((x) => x.name === field);
      if (!f) return { ok: false, error: `칸 "${field}"이 없어요` };
      const have = f.options ?? [];
      const add = names.filter((n) => !have.some((o) => o.name === n));
      if (!add.length) return { ok: true };
      // 칸을 id로 가리켜 이름 맞추기가 새 칸으로 읽지 않게 하고, 있는 선택지는 id째로 보내 값이 따라가게 한다
      const body = { id: f.id, name: f.name, type: f.type, required: !!f.required, unique: !!f.unique, noDecrease: !!f.noDecrease, options: [...have.map(({ id, name }) => ({ id, name })), ...add.map((name) => ({ name }))] };
      const r = await call<unknown>("PUT", `/api/v1/docs/${encodeURIComponent(docId)}/fields`, { fields: [body] });
      return r.ok ? { ok: true } : r;
    },
    async setValues(docId, values) {
      const r = await call<unknown>("PATCH", `/api/v1/docs/${encodeURIComponent(docId)}/values`, { values });
      return r.ok ? { ok: true } : r;
    },
  };
}
