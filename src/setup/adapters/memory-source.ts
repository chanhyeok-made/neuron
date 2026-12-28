/**
 * SourceStore와 원천 포트(Source)를 메모리 안에(바깥 없이): 시험과 원천 없이 돌리는 자리. 같은 계약 시험(source.test.ts, source/adapters/source.test.ts)을 기본 원천 어댑터와 함께 지킨다
 * @intent principle:code.ports-adapters@1
 */
import type { SourceDoc, SourceField as DocField, SourceRow as DocRow } from "../domain/facts";
import { seedFields, type AdminView, type Can, type Grant, type FieldDef, type KeyGrants, type KeyView, type NamedSpace, type PartId, PartRef, SeenField, Source, type SourceAccess, type SourceAdmin, SourceRow, SourceStore } from "../domain/source-schema";
import { keyShapeGaps } from "../domain/key-shape";
import type { Proposal, Proposals } from "../ports";

/** 자리 하나(부분, 또는 addDoc으로 만든 문서). parent가 있으면 프로젝트 DB의 행이 아니라 그 아래 문서다(parts에 싣지 않는다) */
type Part = { part?: PartId; topic?: string; name: string; fields: SeenField[]; rows: SourceRow[]; tasks?: boolean; waived?: string; parent?: PartRef; body?: string; revision?: number; database?: boolean };

/** 프로젝트 DB 하나를 메모리에: 자리마다 종류·사본 이름(비면 loose). loose로 시작할 자리를 줄 수 있다(옮기기 시험) */
export function memorySource(loose: readonly PartRef[] = []): SourceStore & Source & { store: ReadonlyMap<PartRef, Part> } {
  const parts = new Map<PartRef, Part>(loose.map((ref) => [ref, { name: ref, fields: [], rows: [] }]));
  let n = 0;
  const seen = (f: FieldDef): SeenField => ({ name: f.name, type: f.type, required: !!f.required, unique: !!f.unique, noDecrease: !!f.noDecrease, ...(f.options ? { options: [...f.options] } : {}) });
  const at = (ref: PartRef) => parts.get(ref);
  const gone = (ref: PartRef) => ({ ok: false as const, error: `부분 ${ref}이 없어요` });
  /** 행 하나와 그 행이 든 자리 */
  const rowAt = (id: string) => { for (const p of parts.values()) { const i = p.rows.findIndex((r) => r.id === id); if (i >= 0) return { p, i, r: p.rows[i]! }; } return null; };
  const docField = (f: SeenField): DocField => ({ name: f.name, type: f.type as DocField["type"], required: !!f.required, unique: !!f.unique, noDecrease: !!f.noDecrease, ...(f.options ? { options: f.options } : {}) });
  const self: SourceStore & Source & { store: ReadonlyMap<PartRef, Part> } = {
    store: parts,
    async provision(schema, name, topic) {
      if ([...parts.values()].some((p) => p.topic === topic)) return { ok: false, error: `사본 이름 ${topic}이 프로젝트에 이미 있어요` };
      const ref = `${schema.part}-${++n}`;
      parts.set(ref, { part: schema.part, topic, name, fields: seedFields(schema).map(seen), rows: [], database: true });
      return { ok: true, ref };
    },
    async fields(ref) { const p = at(ref); return p ? { ok: true, fields: p.fields } : gone(ref); },
    async addFields(ref, fields) {
      const p = at(ref);
      if (!p) return gone(ref);
      p.database = true;
      const added: string[] = [];
      for (const f of fields) {
        const have = p.fields.find((h) => h.name === f.name);
        if (!have) { p.fields.push(seen(f)); added.push(f.name); continue; }
        const more = (f.options ?? []).filter((o) => !(have.options ?? []).includes(o));
        if (more.length) { Object.assign(have, { options: [...(have.options ?? []), ...more] }); added.push(f.name); }
      }
      return { ok: true, added };
    },
    async rows(ref) { const p = at(ref); return p ? { ok: true, rows: p.rows } : gone(ref); },
    // 넣기만(appendOnly)도 같은 자리에 든다: 메모리 안에는 권한이 없다
    async add(ref, row) {
      const p = at(ref);
      if (!p) return gone(ref);
      const id = `${ref}-row-${p.rows.length + 1}`;
      p.rows.push({ id, title: row.title, body: row.body ?? "", values: row.values ?? {}, revision: 1 });
      return { ok: true, id };
    },
    async set(row, values) {
      const h = rowAt(row);
      if (!h) return { ok: false, error: `행 ${row}이 없어요` };
      h.p.rows[h.i] = { ...h.r, values: { ...h.r.values, ...values }, revision: (h.r.revision ?? 1) + 1 };
      return { ok: true };
    },
    async read(ref) {
      const p = at(ref);
      if (p) {
        const doc: SourceDoc = { revision: p.revision ?? 1, body: p.body ?? "", title: p.name, ...(p.parent !== undefined ? { parent: p.parent } : {}) };
        return { ok: true, ...doc, ...(p.database ? { fields: p.fields.map(docField), rows: p.rows.map((r) => ({ id: r.id, title: r.title, body: r.body, revision: r.revision ?? 1, values: r.values as DocRow["values"] })) } : {}), children: [...p.rows.map((r) => r.id), ...[...parts].filter(([, x]) => x.parent === ref).map(([id]) => id)] };
      }
      const h = rowAt(ref);
      if (!h) return { ok: false, error: `문서 ${ref}이 없어요` };
      const scalar = Object.fromEntries(Object.entries(h.r.values).filter(([, v]) => typeof v === "string" || typeof v === "number")) as Record<string, string | number>;
      return { ok: true, revision: h.r.revision ?? 1, body: h.r.body, title: h.r.title, row: scalar, children: [] };
    },
    async setText(row, t) {
      const h = rowAt(row);
      if (!h) return { ok: false, error: `행 ${row}이 없어요` };
      if ((h.r.revision ?? 1) !== t.revision) return { ok: false, error: `행 ${row}의 판이 ${h.r.revision ?? 1}이에요(읽은 판 ${t.revision}): 다시 읽고 고쳐요` };
      h.p.rows[h.i] = { ...h.r, ...(t.title !== undefined ? { title: t.title } : {}), ...(t.body !== undefined ? { body: t.body } : {}), revision: t.revision + 1 };
      return { ok: true };
    },
    async append(row, text) {
      // addDoc으로 만든 문서에도 덧붙인다(원천 어댑터들처럼 문서·행을 가리지 않는다)
      const d = at(row);
      if (d?.parent !== undefined) { d.body = d.body ? `${d.body}\n\n${text}` : text; d.revision = (d.revision ?? 1) + 1; return { ok: true }; }
      const h = rowAt(row);
      if (!h) return { ok: false, error: `행 ${row}이 없어요` };
      h.p.rows[h.i] = { ...h.r, body: h.r.body ? `${h.r.body}\n\n${text}` : text, revision: (h.r.revision ?? 1) + 1 };
      return { ok: true };
    },
    async addDoc(parent, title, body) {
      if (!at(parent)) return gone(parent);
      const ref = `doc-${++n}`;
      parts.set(ref, { name: title, fields: [], rows: [], parent, body, revision: 1 });
      return { ok: true, id: ref };
    },
    async parts() {
      const all = [...parts].filter(([, p]) => p.parent === undefined);
      return { ok: true, parts: all.flatMap(([ref, p]) => (p.part && p.topic ? [{ part: p.part, ref, topic: p.topic, name: p.name, ...(p.part === "worklog" && p.tasks !== undefined ? { tasks: p.tasks } : {}), ...(p.waived ? { waived: p.waived } : {}) }] : [])), loose: all.filter(([, p]) => !p.part || !p.topic).map(([ref]) => ref) };
    },
    async setTasks(ref, tasks) {
      const p = at(ref);
      if (!p) return gone(ref);
      p.tasks = tasks;
      return { ok: true };
    },
    async setWaived(ref, why) {
      const p = at(ref);
      if (!p) return gone(ref);
      if (why) p.waived = why;
      else delete p.waived;
      return { ok: true };
    },
    async claim(ref, part, topic) {
      const p = at(ref);
      if (!p) return gone(ref);
      if ([...parts].some(([r, x]) => r !== ref && x.topic === topic)) return { ok: false, error: `사본 이름 ${topic}이 프로젝트에 이미 있어요` };
      Object.assign(p, { part, topic });
      return { ok: true };
    },
  };
  return self;
}

/**
 * 메모리 원천에 키 권한을 씌운다(원천이 키로 막는 것처럼): 자리마다 받은 권한(Grant)으로 읽기·쓰기·넣기를 막는다. 행은 그 행이 든 자리의 권한을 따르고, "*"는 모든 자리다.
 * 넣기(add)는 넣기만 길(appendOnly)일 때만 든다. 이식한 저장소 키(읽기·넣기)로 부분 제안함에 내고, 끝내지는 못하는 시나리오가 이것 위에서 돈다
 */
export function memoryKeyed(src: ReturnType<typeof memorySource>, grants: readonly Grant[]): Source {
  const placeOf = (ref: string) => (src.store.has(ref) ? ref : [...src.store].find(([, p]) => p.rows.some((r) => r.id === ref))?.[0]);
  const can = (ref: string, c: Can) => { const at = placeOf(ref); return grants.some((g) => (g.ref === "*" || g.ref === at) && g.can.includes(c)); };
  const no = (ref: string, c: Can) => Promise.resolve({ ok: false as const, error: `키가 ${ref}에 ${c} 권한이 없어요` });
  return {
    read: (ref, o) => (can(ref, "read") ? src.read(ref, o) : no(ref, "read")),
    rows: (ref) => (can(ref, "read") ? src.rows(ref) : no(ref, "read")),
    add: (ref, row, o) => (can(ref, "write") || (o?.appendOnly && can(ref, "add")) ? src.add(ref, row) : no(ref, o?.appendOnly ? "add" : "write")),
    set: (row, v) => (can(row, "write") ? src.set(row, v) : no(row, "write")),
    setText: (row, t) => (can(row, "write") ? src.setText(row, t) : no(row, "write")),
    append: (row, t) => (can(row, "write") || can(row, "tail") ? src.append(row, t) : no(row, "write")),
    addFields: (ref, f) => (can(ref, "write") ? src.addFields(ref, f) : no(ref, "write")),
    addDoc: (parent, title, body) => (can(parent, "write") ? src.addDoc(parent, title, body) : no(parent, "write")),
  };
}

/** 원천 키 포트(SourceAccess)를 메모리 안에: 준 키 모습을 그대로 답한다(없으면 원천이 알려 주지 않는 것). 같은 계약 시험(source/adapters/access.test.ts)을 기본 원천 어댑터와 함께 지킨다 */
export function memoryAccess(key: KeyView | undefined): SourceAccess {
  return { async whoami() { return key ? { ok: true, key } : undefined; } };
}

/**
 * 메모리 안 원천의 키 하나(세우는 쪽): 작업 기록을 둘 자리, 더하기를 할 수 있는 자리, 이미 만든 집, 집을 만들 수 있나, 끝나는 때,
 * 그리고 새 키를 만들 수 있으면 그 키 자신의 권한(issuer: 원천 종류를 모르는 키 모습, 새 집은 모든 자리 "*" 권한과 견준다)
 */
export type MemoryAdminKey = { work?: readonly NamedSpace[]; adds?: readonly string[]; made?: NamedSpace | null; can?: boolean; expiresAt?: number; issuer?: KeyView };

/**
 * 원천을 처음 세우는 포트(SourceAdmin)를 메모리 안에: 집(공간)과 그 맨 위 문서를 들고, 새 키는 키 자신의 권한 안에 들 때만 만든다(원천이 막는 것처럼).
 * 주문이 키 안에 드나는 neuron의 키 모양 판단(keyShapeGaps)을 그대로 쓴다. 같은 계약 시험(admin.test.ts)을 기본 원천 어댑터와 함께 지킨다
 * @intent principle:code.ports-adapters@1 rule:neuron.abstract-first@1
 */
export function memoryAdmin(key: MemoryAdminKey = {}): SourceAdmin & { homes: ReadonlyMap<string, { name: string; top: { id: string; title: string; body: string }[] }> } {
  const homes = new Map<string, { name: string; top: { id: string; title: string; body: string }[] }>(key.made ? [[key.made.id, { name: key.made.name, top: [] }]] : []);
  let n = 0;
  const issuer = key.issuer;
  const gaps = (g: KeyGrants): string[] => {
    if (!issuer) return ["키 만들기"];
    const home = keyShapeGaps(g.home.length ? [{ ref: "*", name: "새 집", can: g.home }] : [], issuer).missing;
    return [...home, ...keyShapeGaps(g.wants, issuer).missing];
  };
  const makeHome = async (name: string) => {
    const id = `home-${++n}`;
    homes.set(id, { name, top: [] });
    return { ok: true as const, id };
  };
  return {
    homes,
    async standing() {
      const view: AdminView = {
        work: key.work ?? [],
        wide: [],
        home: { made: key.made ?? null, can: key.can ?? true },
        adds: key.adds ?? [],
        ...(key.expiresAt !== undefined ? { expiresAt: key.expiresAt } : {}),
        ...(issuer ? { mint: { gaps, fix: "메모리 원천의 키 권한" } } : {}),
        guide: { renew: "메모리 원천의 키를 늘려", newKey: "메모리 원천에서 이 저장소 몫의 키를 만들고" },
      };
      return { ok: true, view };
    },
    makeHome,
    async addTop(home, title, body) {
      const h = homes.get(home);
      if (!h) return { ok: false, error: `집 ${home}이 없어요` };
      const id = `${home}-top-${h.top.length + 1}`;
      h.top.push({ id, title, body });
      return { ok: true, id };
    },
    ...(issuer
      ? {
          async mintKey(o) {
            const g = gaps(o);
            if (g.length) return { ok: false, error: `키 자신의 권한 밖이에요: ${g.join(", ")}` };
            const h = await makeHome(o.homeName);
            return { ok: true, secret: `memory-key-${n}`, home: { id: h.id, name: o.homeName } };
          },
        }
      : {}),
  };
}

/**
 * 제안함(Proposals)을 메모리 안에: 제안함마다 제안 행(제목·글·저장소·링크·끝남). 없는 제안함에는 내지 못한다(원천이 막는 것처럼).
 * 같은 계약 시험(proposals.test.ts)을 기본 원천 어댑터와 함께 지킨다
 * @intent principle:code.ports-adapters@1 rule:neuron.abstract-first@1
 */
export function memoryProposals(inboxes: readonly string[]): Proposals & { rows: ReadonlyMap<string, { inbox: string; p: Proposal; done?: string }> } {
  const rows = new Map<string, { inbox: string; p: Proposal; done?: string }>();
  const known = new Set(inboxes);
  let n = 0;
  return {
    rows,
    async send(inbox, p) {
      if (!known.has(inbox)) return { ok: false, error: `제안함 ${inbox}이 없어요` };
      const id = `proposal-${++n}`;
      rows.set(id, { inbox, p });
      return { ok: true, id };
    },
    async open(inbox) {
      if (!known.has(inbox)) return { ok: false, error: `제안함 ${inbox}이 없어요` };
      return { ok: true, items: [...rows].filter(([, r]) => r.inbox === inbox && r.done === undefined).map(([id, r]) => ({ id, title: r.p.title })) };
    },
    async read(id) {
      const r = rows.get(id);
      return r ? { ok: true, notes: r.p.notes ?? "", links: [{ url: r.p.link, title: r.p.repo ?? "" }] } : { ok: false, error: `제안 ${id}이 없어요` };
    },
    async close(id, note) {
      const r = rows.get(id);
      if (!r) return { ok: false, error: `제안 ${id}이 없어요` };
      r.done = note;
      return { ok: true };
    },
  };
}
