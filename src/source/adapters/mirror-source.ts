/**
 * 나란히 쓰기(설계 95cb1896 9절 가·11-2): 정본 원천 포트에 쓴 뒤 같은 쓰기를 그림자 원천 길(문서 저장 요청)에 보내고, 두 쪽을 되읽어 견준 수를 센다.
 * 정본의 답이 명령의 답이다: 그림자가 실패해도 명령은 바뀌지 않고 수(missed)에만 남는다(정본은 아직 앞 원천, principle:code.side-by-side).
 * 새 행·문서는 정본이 정한 id를 그대로 그림자에 준다(principle:data.fixed-ids). 판(revision)은 정본이 이미 봤으니 그림자에는 싣지 않는다(두 쪽의 판 수는 다를 수 있다).
 * 읽기는 정본만 한다(그림자 읽기의 견줌은 render compare가 맡는다)
 * @intent principle:code.side-by-side@1 principle:data.fixed-ids@1 principle:code.contain-failure@1 rule:dna.abstract-first@1
 */
import type { FieldDef, NewRow, PartRef, Source, WireAnswer } from "../../contracts/source";
import { storeAddCall, storeAddDocCall, storeAddFieldsCall, storeAppendCall, storeReadCall, storeSetCall, storeSetTextCall, type StoreCall, type StoreField } from "./store-wire";

/** 그림자 원천 길: 문서 저장 요청 하나를 보내고 답을 받는다(던지지 않는다) */
export type ShadowSend = (call: StoreCall) => Promise<WireAnswer>;
/**
 * 쓰기 하나마다 하나: 두 쪽이 같다 · 다르다 · 그림자에 쓰지 못했다(못 닿음·거절·실패).
 * off: 같지 않은 쓰기마다 한 줄(요청 종류·id·까닭, 글 내용은 싣지 않는다): 어긋남을 수가 아니라 줄마다 읽어 닫는다(principle:code.side-by-side)
 * marks: off와 같은 줄을 까닭 글 없이 모양으로(`<요청>:<id>:<무엇>`, 무엇은 title·body·row를 +로 잇거나 missed.<갈래>. 모양의 정본은 재기 칸 offs(metrics/domain/event)): 재기 source.mirrored의 offs에 실려 명령이 끝난 뒤에도 줄마다 읽힌다
 */
export type MirrorTally = { same: number; differ: number; missed: number; off: string[]; marks: string[] };
export const mirrorTally = (): MirrorTally => ({ same: 0, differ: 0, missed: 0, off: [], marks: [] });
/** 못 쓴 까닭의 갈래: 못 닿음 · 거절(열쇠·권한) · 그 밖의 실패 · 되읽기 실패 */
export type MirrorMiss = "unreached" | "refused" | "failed" | "reread";

/** 견줄 모양(순수): 제목·글·행의 칸 값(글·숫자). 칸 이름 차례는 보지 않는다 */
export function mirrorShapeOf(d: { title?: unknown; body?: unknown; row?: unknown }): string {
  const row = d.row && typeof d.row === "object" ? Object.entries(d.row as Record<string, unknown>).filter(([, v]) => typeof v === "string" || typeof v === "number").sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)) : [];
  return JSON.stringify([typeof d.title === "string" ? d.title : "", typeof d.body === "string" ? d.body : "", row]);
}

/** 그림자 따라 쓰기 하나: 요청(정본이 정한 id를 실은 것)과 되읽어 견줄 문서 id(없으면 그림자 쓰기가 됐나만), reread false면 되읽지 않는다(넣기만 받는 권한은 정본을 되읽지 못한다) */
export type MirrorFollow = (call: StoreCall, id: string | null, reread?: boolean) => Promise<void>;

/**
 * 그림자에 쓰고, 문서 하나(id)를 두 쪽에서 되읽어 견준 것을 tally에 센다(던지지 않는다). 감싸개(mirrorSource)와, 원천에 바로 쓰는 입구 스크립트가 넘긴 쓰기를 뒤에 따라 쓰는 명령(source-mirror)이 같이 쓴다(구현 하나)
 * @intent principle:code.one-implementation@1 principle:code.contain-failure@1
 */
export function mirrorFollow(primary: Pick<Source, "read">, shadow: ShadowSend, tally: MirrorTally): MirrorFollow {
  return async (call, id, reread = true) => {
    const target = id ?? String(call.ref ?? "");
    const at = `${call.op} ${target}`;
    const mark = (what: string) => tally.marks.push(`${call.op}:${/^[A-Za-z0-9_-]{0,128}$/.test(target) ? target : ""}:${what}`);
    const missed = (kind: MirrorMiss, why: string) => { tally.missed++; tally.off.push(`${at}: 그림자에 못 씀(${why.slice(0, 200)})`); mark(`missed.${kind}`); };
    const missKind = (w: { refused?: true; unreached?: true }): MirrorMiss => (w.unreached ? "unreached" : w.refused ? "refused" : "failed");
    try {
      // 새 행은 정본을 먼저 되읽어 정본이 정한 만든 때를 id와 함께 그림자에 준다(만든 때는 사실이라 그림자가 제 때로 짓지 않는다, principle:data.fixed-ids)
      const early = call.op === "add" && id !== null && reread && call.created === undefined ? await primary.read(id, { rows: false, fresh: true }) : null;
      if (early && !early.ok) return missed("reread", `정본 되읽기: ${early.error}`);
      const born = early ? await createdOfRow(primary, String(call.ref ?? ""), early.row) : undefined;
      const w = await shadow(born ? { ...call, created: born } : call);
      if (w.error !== undefined) return missed(missKind(w), w.error);
      if (id === null || !reread) { tally.same++; return; }
      const [p, s] = await Promise.all([early ?? primary.read(id, { rows: false, fresh: true }), shadow(storeReadCall(id, false))]);
      if (!p.ok) return missed("reread", `정본 되읽기: ${p.error}`);
      if (s.error !== undefined) return missed("reread", `그림자 되읽기: ${s.error}`);
      const [pa, sa] = [JSON.parse(mirrorShapeOf(p)) as unknown[], JSON.parse(mirrorShapeOf((s.json ?? {}) as Record<string, unknown>)) as unknown[]];
      const parts = ([["제목", "title"], ["글", "body"], ["칸", "row"]] as const).filter((_, i) => JSON.stringify(pa[i]) !== JSON.stringify(sa[i]));
      if (!parts.length) { tally.same++; return; }
      tally.differ++;
      tally.off.push(`${at}: 다름(${parts.map(([k]) => k).join("·")})`);
      mark(parts.map(([, m]) => m).join("+"));
    } catch (e) { missed("failed", (e as Error).message); }
  };
}

/** 정본 행의 만든 때 칸 값(위 데이터베이스의 created_time 칸 이름으로 찾는다). 없거나 못 읽으면 undefined: 그림자가 제 때로 짓고 견줌이 다름으로 센다 */
async function createdOfRow(primary: Pick<Source, "read">, db: string, row: Readonly<Record<string, string | number>> | undefined): Promise<string | undefined> {
  if (!db || !row) return undefined;
  const up = await primary.read(db, { rows: false });
  const name = up.ok ? up.fields?.find((f) => f.type === "created_time")?.name : undefined;
  const v = name ? row[name] : undefined;
  return typeof v === "string" && v ? v : undefined;
}

/**
 * 정본 원천 포트 위에 나란히 쓰기를 얹는다: 정본의 다른 것(키 정보·표·공간)은 그대로 물려받는다. 문(cli)은 더 쓰지 않고(정본이 neuron, app.neuronPrimaryFor) 시험이 따라 쓰기를 이 감싸개로 본다
 * @until 2027-02-28 입구 스크립트가 neuron에 바로 쓰면(쓰기 넘김 2단계) 이 파일과 시험을 걷는다
 */
export function mirrorSource<S extends Source>(primary: S, shadow: ShadowSend, tally: MirrorTally): S {
  const follow = mirrorFollow(primary, shadow, tally);
  const mirrored: Partial<Source> = {
    async add(ref: PartRef, row: NewRow, opts?: { appendOnly?: boolean }) {
      const r = await primary.add(ref, row, opts);
      if (r.ok) await follow({ ...storeAddCall(ref, row), id: r.id }, r.id, opts?.appendOnly !== true);
      return r;
    },
    async addDoc(parent: PartRef, title: string, body: string) {
      const r = await primary.addDoc(parent, title, body);
      if (r.ok) await follow({ ...storeAddDocCall(parent, title, body), id: r.id }, r.id);
      return r;
    },
    async set(row: string, values: Readonly<Record<string, unknown>>) {
      const r = await primary.set(row, values);
      if (r.ok) await follow(storeSetCall(row, values), row);
      return r;
    },
    async setText(row: string, t: { title?: string; body?: string; revision: number }) {
      const r = await primary.setText(row, t);
      if (r.ok) await follow(storeSetTextCall(row, { ...(t.title !== undefined ? { title: t.title } : {}), ...(t.body !== undefined ? { body: t.body } : {}) }), row);
      return r;
    },
    async append(row: string, text: string) {
      const r = await primary.append(row, text);
      if (r.ok) await follow(storeAppendCall(row, text), row);
      return r;
    },
    async addFields(ref: PartRef, fields: readonly FieldDef[]) {
      const r = await primary.addFields(ref, fields);
      if (r.ok) await follow(storeAddFieldsCall(ref, fields as readonly StoreField[]), null);
      return r;
    },
  };
  return Object.assign(Object.create(primary) as S, mirrored);
}
