/**
 * 프로젝트 DB 포트(SourceStore)를 원천 종류와 상관없이 하나로(7c, 설계 9611e4f1): 프로젝트 DB는 집의 .dna 데이터베이스(칸: 종류·이름)이고, 부분 하나가 그 행이면서 그 자체로 데이터베이스다(행 하나가 하위 페이지).
 * 프로젝트 id는 .dna의 자리다. 읽기는 원천 읽기 포트(DocSource), 만들기·칸·행 쓰기는 부분 쓰기 포트(PartWrites)이고, 원천 종류마다 PartWrites 어댑터 하나만 둔다.
 * 2026-11-19에 기본 원천 어댑터에서 옮겼다: 칸 이름·선택지는 neuron 말이고 원천 말이 아니다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-engine@1 principle:code.one-implementation@1
 */
// 순수 칸 모양은 계약(contracts/source)에서 바로 읽는다: domain/source-schema는 조직 값(부분 표)을 읽어, 틀의 문(src/frame.ts)이 이 파일을 내면 문이 조직 값을 고르기 전에 읽게 된다
import { seedFields, type FieldDef, type FoundPart, type Grant, type PartId, type PartSchema, type Result, type RowsAre, type SourceStore } from "../../contracts/source";
import type { DocSource } from "../ports";
import type { SeenDoc } from "../domain/shared-rules";
import { NEURON_CLI } from "../../contracts/cli-name";
import { VOCAB_LABEL } from "../../contracts/vocab";
import { PRODUCT } from "../../contracts/neuron-package";

/** 프로젝트 DB 설정: 프로젝트 DB(.dna) 자리 = 프로젝트 id */
export type PartStoreSettings = { home: string };
/**
 * 부분 쓰기 포트(원천 종류마다 어댑터 하나): 프로젝트 DB와 부분을 세우고 고치는 쓰기. 원천 쓰기 포트(Source)보다 칸을 온전히 받는다(겹치지 않음·줄지 않음·관계 대상).
 * saveFields의 target은 관계 칸이 가리킬 자리(자기 자신은 ref, 다른 부분은 찾은 자리, 없으면 null)
 */
export interface PartWrites {
  addRow(parent: string, row: { title: string; body: string; values?: Readonly<Record<string, unknown>> }): Promise<Result<{ id: string }>>;
  setValues(row: string, values: Readonly<Record<string, unknown>>): Promise<Result<object>>;
  /** rows: 행 하나가 무엇인가(칸을 처음 둘 때만 뜻이 있다, contracts RowsAre) */
  saveFields(ref: string, fields: readonly FieldDef[], target: (part: PartId) => string | null, rows?: RowsAre): Promise<Result<object>>;
  addOptions(ref: string, field: string, names: readonly string[]): Promise<Result<object>>;
}

/** 프로젝트 DB 종류 칸의 선택지(사람이 원천에서 보는 말) */
export const PART_LABELS: Readonly<Record<PartId, string>> = { rules: "규칙", principles: "제품 원칙", spec: "스펙", context: "맥락", guide: "안내", memory: "메모리", worklog: "작업 기록", permissions: "허락", vault: "금고", products: "제품 표", changelog: "바뀐 기록", vocab: VOCAB_LABEL };
/** 걷은 부분의 선택지: neuron은 제보를 받지 않는다. 옛 제보함 행이 원천에 남아 있어도(지우지 않는다) 부분으로도, 종류를 모르는 자리(loose)로도 알리지 않는다 */
const RETIRED_PART_LABELS: ReadonlySet<string> = new Set(["제보"]);
/**
 * 프로젝트 DB의 칸: 종류(무슨 부분), 이름(사본 이름, 프로젝트 안에서 겹치지 않는다).
 * 필수로 두지 않는다: 기본 원천은 행이 있는 문서에 필수 칸을 두면 빈 행 때문에 막는다(2026-11-09 한 소비 저장소 #1593 field_conflict). 빈 행은 parts()가 loose로 알린다
 */
/** 작업 기록 행의 칸: 할 일 줄(작업 캘린더의 start_work·finish_work)을 쓰나. 비면 neuron 기본값(WORKLOG_TASKS_DEFAULT) */
export const TASKS_FIELD = { name: "할 일 줄", on: "씀", off: "안 씀" } as const;
/** 부분 행의 칸: 이 프로젝트에서 그 필수 부분을 뺀 까닭과 허락 글(비면 빼지 않았다, FoundPart.waived) */
export const WAIVED_FIELD = "뺀 까닭";
export const HOME_FIELDS: readonly FieldDef[] = [
  { name: "종류", type: "select", options: Object.values(PART_LABELS) },
  { name: "이름", type: "text", unique: true },
  { name: TASKS_FIELD.name, type: "select", options: [TASKS_FIELD.on, TASKS_FIELD.off] },
  { name: WAIVED_FIELD, type: "text" },
];
/**
 * 데이터베이스로 두지 않고 그냥 문서로 그리는 부분: 작업 기록은 작업 캘린더의 할 일과 그 아래 작업 문서로 그린다(contracts/worklog.ts).
 * 칸을 두면 아래 문서가 행이 되어 필수 칸(상태)이 값 없이 만드는 작업 문서(start_work)를 막는다(원천 field_invalid required, 2026-11-16 확인)
 */
export const PLAIN_PARTS: ReadonlySet<PartId> = new Set(["worklog"]);
const BODIES: Readonly<Record<PartId, (name: string) => string>> = {
  rules: (n) => `${n} 저장소 자신의 프로젝트 규칙이에요. ${PRODUCT} 메타 규칙을 이 저장소에 맞게 구체화해요. 의도 하나가 행 하나예요.`,
  principles: (n) => `${n}만의 판단이에요: 전역 원칙을 이 제품에 맞게 정한 것이고, 어느 제품에서나 참인 판단은 전역 원칙에 둬요. 의도 하나가 행 하나예요.`,
  spec: (n) => `제품 ${n}의 스펙이에요: 무엇이어야 하는지(개념·지켜야 할 사실·명령)를 적어요. 코드가 \`@intent\`로 구현하고 시험이 지켜요. 의도 하나가 행 하나예요.`,
  context: (n) => `${n}의 맥락이에요: 구조·데이터 설명. 의도 하나가 행 하나예요.`,
  guide: (n) => `${n}의 안내예요: 사용자에게 주는 설명. 의도 하나가 행 하나예요.`,
  memory: (n) => `${n}에서 일하는 세션들이 같이 보는 사실이에요. 세션을 열 때 실리고, 한 줄씩 더해요. 규칙은 여기 두지 않고 원천 문서에 두고, 여기엔 id·위치만 적어요. 사실 하나가 행 하나예요.`,
  worklog: (n) => `${n}에서 한 일의 작업 문서를 모아 둬요. 부탁 하나가 아래 문서 하나예요(할 일 줄을 켠 프로젝트면 작업 캘린더의 할 일이 그 문서를 붙여요).`,
  permissions: (n) => `${n}에서 에이전트에게 미리 주는 허락이에요. 행 하나가 까닭 하나이고, 규칙 칸에 권한 규칙 글(한 줄에 하나), 종류 칸에 허락·막기·묻기를 둬요.`,
  products: (n) => `${n}의 제품 표예요: 제품 하나가 행 하나이고(행 제목이 제품 이름), 주인은 번호 하나예요. 표의 내용은 주인들이 확인하고, 꾸러미에 사본이 실려 어느 저장소에서든 주인을 찾아요.`,
  changelog: (n) => `${n}의 원천 의도(규칙·스펙·맥락·원칙)를 더하고·고치고·지운 기록이에요. 행 하나가 바뀜 하나이고, 무엇이(전·뒤)·왜(까닭·근거)·누가 허락했나를 남겨요. ${NEURON_CLI} intent 명령이 쓰고 ${NEURON_CLI} check가 원천과 맞대 봐요.`,
  vocab: (n) => `${n}의 분류 표예요: 배움(메모리 행)의 적용 조건에 쓰는 낱말이에요. 행 하나가 낱말 하나이고, 축(영역·관심), 위 낱말 하나, 뜻 한 줄, 같은 말을 둬요. ${NEURON_CLI} learn add가 이 표에 없는 낱말을 막아요.`,
  vault: (n) => `${n}에서 에이전트가 비밀 값을 쓸 금고예요. 행 하나가 금고 하나이고, 이름 칸이 금고 이름이에요(열쇠는 적은 금고만 열어요).`,
};

export function partStore(settings: PartStoreSettings, write: PartWrites, read: DocSource): SourceStore {
  /** 다른 부분을 가리키는 관계 칸의 대상 자리: 그 부분이 .dna 아래 꼭 하나 있어야 한다(없거나 여럿이면 짐작하지 않고 실패, principle:data.fail-loudly) */
  async function targets(fields: readonly FieldDef[]): Promise<Result<{ at: Partial<Record<PartId, string>> }>> {
    const want = [...new Set(fields.flatMap((f) => (f.type === "relation" && f.to && f.to !== "self" ? [f.to] : [])))];
    if (!want.length) return { ok: true, at: {} };
    const found = await store.parts();
    if (!found.ok) return found;
    const at: Partial<Record<PartId, string>> = {};
    for (const part of want) {
      const refs = found.parts.filter((p) => p.part === part).map((p) => p.ref);
      if (refs.length !== 1) return { ok: false, error: `관계 칸이 가리킬 ${PART_LABELS[part]} 부분이 .dna 아래 ${refs.length ? `여럿이에요(${refs.join(", ")}): 하나로 합쳐요` : "없어요: 먼저 만들어요"}` };
      at[part] = refs[0]!;
    }
    return { ok: true, at };
  }
  /** 관계 칸의 대상은 이미 데이터베이스여야 하는 원천이 있다(기본 원천: 칸을 처음 두면 데이터베이스가 된다): 관계 아닌 칸을 먼저, 관계 칸을 뒤에(어느 원천에도 맞는 차례) */
  async function put(ref: string, fields: readonly FieldDef[], rows?: RowsAre): Promise<Result<object>> {
    const t = await targets(fields);
    if (!t.ok) return t;
    for (const pass of [fields.filter((f) => f.type !== "relation"), fields.filter((f) => f.type === "relation")]) {
      if (!pass.length) continue;
      const r = await write.saveFields(ref, pass, (part) => t.at[part] ?? null, rows);
      if (!r.ok) return r;
    }
    return { ok: true as const };
  }
  const homeValues = (part: PartId, topic: string) => ({ 종류: PART_LABELS[part], 이름: topic });
  /** .dna를 프로젝트 DB로(칸 종류·이름이 없으면 더한다, 있으면 그대로): 칸을 두면 아래 문서가 행이 된다. 한 번 되면 다시 하지 않는다(읽기 캐시가 옛 모양을 줘도 칸을 두 번 만들지 않게) */
  let ready: Promise<Result<object>> | undefined;
  function homeReady(): Promise<Result<object>> {
    // .dna의 행은 아래 부분 문서다(부분마다 제 칸을 가진 문서): 행 종류 doc
    ready ??= store.addFields(settings.home, HOME_FIELDS, "doc").then((r) => (r.ok ? { ok: true as const } : { ok: false as const, error: `.dna(${settings.home})를 프로젝트 DB로 두지 못했어요: ${r.error}` }));
    return ready.then((r) => { if (!r.ok) ready = undefined; return r; });
  }
  const store: SourceStore = {
    async provision(schema: PartSchema, name: string, topic: string) {
      const h = await homeReady();
      if (!h.ok) return h;
      const doc = await write.addRow(settings.home, { title: `${PART_LABELS[schema.part]} · ${name}`, body: BODIES[schema.part](name), values: homeValues(schema.part, topic) });
      if (!doc.ok) return doc;
      if (PLAIN_PARTS.has(schema.part)) return { ok: true, ref: doc.id };
      const r = await put(doc.id, seedFields(schema), schema.rows);
      return r.ok ? { ok: true, ref: doc.id } : { ok: false, error: `${doc.id}의 칸을 두지 못했어요: ${r.error}` };
    },
    async fields(ref) {
      const d = await read.read(ref, { rows: false });
      if (!d.ok) return d;
      return d.fields ? { ok: true, fields: d.fields } : { ok: false, error: `${ref}는 데이터베이스가 아니에요` };
    },
    async addFields(ref, fields, rows) {
      const d = await read.read(ref, { rows: false });
      if (!d.ok) return d;
      const have = (name: string) => (d.fields ?? []).find((h) => h.name === name);
      const missing = fields.filter((f) => !have(f.name));
      const r = await put(ref, missing, rows);
      if (!r.ok) return r;
      const added = missing.map((f) => f.name);
      // 있는 칸에 빠진 선택지는 선택지 더하기로(이름이 다른 선택지는 건드리지 않는다)
      for (const f of fields) {
        const h = have(f.name);
        const more = h ? (f.options ?? []).filter((o) => !(h.options ?? []).includes(o)) : [];
        if (!more.length) continue;
        const o = await write.addOptions(ref, f.name, more);
        if (!o.ok) return o;
        added.push(f.name);
      }
      return { ok: true, added };
    },
    async rows(ref) {
      const d = await read.read(ref);
      if (!d.ok) return d;
      return d.rows ? { ok: true, rows: d.rows.map((x) => ({ id: x.id, title: x.title, body: x.body, values: x.values, revision: x.revision })) } : { ok: false, error: `${ref}는 데이터베이스가 아니에요` };
    },
    async add(ref, row) {
      const r = await write.addRow(ref, { title: row.title, body: row.body ?? "", ...(row.values ? { values: row.values } : {}) });
      return r.ok ? { ok: true, id: r.id } : r;
    },
    async set(row, values) {
      const r = await write.setValues(row, values);
      return r.ok ? { ok: true } : r;
    },
    async parts() {
      // 프로젝트 DB의 행: 종류 칸으로 부분을 가르고 이름 칸이 사본 이름이다. 종류·이름이 빈 행은 loose(claim으로 적는다)
      const home = await read.read(settings.home);
      if (!home.ok) return home;
      // 아직 칸이 없는 .dna(옛 모양): 아래 문서는 모두 종류를 모르는 자리다(제목으로 짐작하지 않는다)
      if (!home.fields) return { ok: true, parts: [], loose: [...(home.children ?? [])] };
      const byLabel = new Map(Object.entries(PART_LABELS).map(([part, label]) => [label, part as PartId]));
      const parts: FoundPart[] = [], loose: string[] = [];
      for (const r of home.rows ?? []) {
        const label = String(r.values["종류"] ?? "").trim();
        if (RETIRED_PART_LABELS.has(label)) continue;
        const part = byLabel.get(label);
        const topic = String(r.values["이름"] ?? "").trim();
        const t = String(r.values[TASKS_FIELD.name] ?? "").trim();
        const tasks = part === "worklog" && (t === TASKS_FIELD.on || t === TASKS_FIELD.off) ? { tasks: t === TASKS_FIELD.on } : {};
        const why = String(r.values[WAIVED_FIELD] ?? "").trim();
        if (part && topic) parts.push({ part, ref: r.id, topic, name: r.title, ...tasks, ...(why ? { waived: why } : {}) });
        else loose.push(r.id);
      }
      return { ok: true, parts, loose };
    },
    async claim(ref, part, topic) {
      const h = await homeReady();
      if (!h.ok) return h;
      return write.setValues(ref, homeValues(part, topic));
    },
    async setTasks(ref, tasks) {
      // 칸이 없는 옛 .dna면 먼저 더한다(homeReady는 빠진 칸·선택지만 더한다)
      const h = await homeReady();
      if (!h.ok) return h;
      return write.setValues(ref, { [TASKS_FIELD.name]: tasks ? TASKS_FIELD.on : TASKS_FIELD.off });
    },
    async setWaived(ref, why) {
      const h = await homeReady();
      if (!h.ok) return h;
      return write.setValues(ref, { [WAIVED_FIELD]: why ?? "" });
    },
  };
  return store;
}

/**
 * 이 키가 받은 문서마다 위 문서와 부분 종류(남의 프로젝트 규칙 읽기, domain/shared-rules SeenDoc): 키 자신의 문서 목록을 읽고, 문서마다 칸만 읽어 위 문서(.dna)와
 * 그 행의 "종류"를 본다. 대상의 .dna는 읽지 않는다(읽는 키는 부분 하나씩만 받는다). 키 권한을 원천이 알려 주지 않으면 실패한다(짐작하지 않는다)
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
export async function seenDocs(read: DocSource): Promise<Result<{ docs: SeenDoc[] }>> {
  const who = await read.whoami?.();
  if (!who) return { ok: false, error: "이 키의 권한을 읽지 못했어요(GET agent/key)" };
  if (!who.ok) return who;
  const k = who.key;
  const byLabel = new Map(Object.entries(PART_LABELS).map(([part, label]) => [label, part as PartId]));
  // 문서 하나에 걸린 권한만(자리 전체 권한은 받은 문서가 아니다): 할 수 있는 것을 문서 권한 이름으로(쓰기 write, 더하기 append, 읽기 read)
  const access = (g: Grant) => (g.can.includes("write") ? "write" : g.can.includes("add") ? "append" : "read");
  const docs = await Promise.all(k.grants.filter((g) => g.doc).map((g) => ({ id: g.ref, access: access(g), ...(g.name !== undefined ? { title: g.name } : {}) })).map(async (d): Promise<SeenDoc> => {
    const r = await read.read(d.id, { rows: false });
    if (!r.ok) return { id: d.id, access: d.access, ...(d.title ? { title: d.title } : {}) };
    const part = byLabel.get(String(r.row?.["종류"] ?? "").trim());
    const topic = String(r.row?.["이름"] ?? "").trim();
    return { id: d.id, access: d.access, title: d.title ?? r.title ?? d.id, ...(r.parent !== undefined ? { parent: r.parent } : {}), ...(part ? { part } : {}), ...(topic ? { topic } : {}) };
  }));
  return { ok: true, docs };
}

/**
 * 키마다 받은 문서가 없는 원천(권한은 조직 판정)에서 위 문서(.dna)마다 그 행(부분)을 읽는다(남의 프로젝트 규칙 읽기, SeenDoc): 위 문서를 행까지 한 번 읽고,
 * 행마다 그 "종류"·"이름"과 쓸 수 있나(writable, 쓰기와 같은 판정)를 본다. 넘치는 것은 키가 받은 것이 아니라 조직이 보이게 한 것이라 가르지 않는다(byKey false).
 * 위 문서를 읽지 못하면 그 프로젝트의 부분이 빠진 것으로 남는다(readerGaps가 빠진 것으로 알린다)
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
export async function seenUnder(read: DocSource, homes: readonly string[], writable: (id: string) => Promise<boolean>): Promise<Result<{ docs: SeenDoc[]; byKey: false }>> {
  const byLabel = new Map(Object.entries(PART_LABELS).map(([part, label]) => [label, part as PartId]));
  const under = await Promise.all([...new Set(homes)].map(async (home): Promise<SeenDoc[]> => {
    const r = await read.read(home, { rows: true });
    if (!r.ok || !r.rows) return [];
    return Promise.all(r.rows.map(async (row): Promise<SeenDoc> => {
      const part = byLabel.get(String(row.values["종류"] ?? "").trim());
      const topic = String(row.values["이름"] ?? "").trim();
      return { id: row.id, access: (await writable(row.id)) ? "write" : "read", title: row.title || row.id, parent: home, ...(part ? { part } : {}), ...(topic ? { topic } : {}) };
    }));
  }));
  return { ok: true, docs: under.flat(), byKey: false };
}
