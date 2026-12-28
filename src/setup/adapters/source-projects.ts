/**
 * 프로젝트 목록 포트(contracts/project)를 원천 포트 위에(원천 종류를 모른다, 7c에 기본 원천 어댑터에서 옮겼다): 목록은 neuron 집의 데이터베이스 하나이고(전역 문서처럼 neuron이 그 자리를 안다), 행 제목이 이름, 칸 ".dna"가 부분 DB 자리, 칸 "저장소"가 코드 저장소다.
 * 저장소 키에는 이 목록 읽기 권한을 따로 준다(전역 문서는 꾸러미 사본이라 키가 DNA 공간을 읽지 않는다, 모양은 domain/key-shape). 행은 적어서(프로젝트 수) 목록 하나를 읽고 고른다
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import { NEURON_PROJECT_LIST } from "../../contracts/org";
import { PROJECT_LIST_FIELDS, type DocGrant, type ProjectRecord, type ProjectStore, type Receive, type RuleExclude } from "../domain/source-schema";
import { grantsOf, grantsText } from "../domain/doc-grants";
import { bundleOf, receivesFieldText, receivesOf } from "../domain/receives";
import { BUNDLE_KIND, SHELF_KIND, type Bundle, type BundleUse, type ProjectNamesField } from "../../contracts/project";
import type { DocSource, Source, SourceWrites } from "../ports";

// 목록의 칸 이름은 neuron 말(domain/source-schema PROJECT_LIST_FIELDS, neuron 집을 세울 때도 같은 칸). 받는 문서의 판정은 domain/doc-grants

type ListRow = { id: string; title: string; values: Readonly<Record<string, unknown>>; retired?: true };

/** 목록 행 → 프로젝트(순수). .dna 칸이 빈 행과 걷은 행(retired, 대화 e2d87d4b7d9755ca36b7 차례 143)은 프로젝트가 아니라 건너뛴다 */
export function projectsOfRows(rows: readonly ListRow[]): ProjectRecord[] {
  return rows.flatMap((r) => {
    if (r.retired) return [];
    // 묶음 행은 프로젝트가 아니다(bundlesOfRows, .dna가 있어도)
    if (String(r.values[PROJECT_LIST_FIELDS.kind] ?? "").trim() === BUNDLE_KIND) return [];
    const home = String(r.values[PROJECT_LIST_FIELDS.home] ?? "").trim();
    const repo = String(r.values[PROJECT_LIST_FIELDS.repo] ?? "").trim();
    const number = String(r.values[PROJECT_LIST_FIELDS.number] ?? "").trim();
    // 관계 칸: 가리킨 행 id들(어댑터가 행으로 펼쳐 주면 그 id)
    const v = r.values[PROJECT_LIST_FIELDS.reads];
    const reads = Array.isArray(v) ? v.map((x: unknown) => (typeof x === "string" ? x : typeof (x as { id?: unknown })?.id === "string" ? (x as { id: string }).id : "")).filter(Boolean) : [];
    // 받는 문서: 들어오는 여기서 한 번 가른다. 틀린 칸은 그 행에 까닭만 싣고 행은 그대로 둔다(그 프로젝트의 키 몸을 낼 때만 실패)
    const g = grantsOf(String(r.values[PROJECT_LIST_FIELDS.grants] ?? ""));
    const grants = g.ok ? (g.grants.length ? { grants: g.grants } : {}) : { grantsError: g.error };
    // 종류·받는 선반: 받는 문서와 같이 틀린 칸은 그 행에 까닭만 싣는다(그 행을 쓸 때만 실패)
    const k = String(r.values[PROJECT_LIST_FIELDS.kind] ?? "").trim();
    const kind = !k ? {} : k === SHELF_KIND ? { kind: "shelf" as const } : { kindError: `종류 "${k}"를 몰라요(비우거나 "${SHELF_KIND}"·"${BUNDLE_KIND}")` };
    const rv = receivesOf(String(r.values[PROJECT_LIST_FIELDS.receives] ?? ""));
    const receives = rv.ok ? { ...(rv.receives.length ? { receives: rv.receives } : {}), ...(rv.excludes?.length ? { excludes: rv.excludes } : {}), ...(rv.bundles?.length ? { bundles: rv.bundles } : {}) } : { receivesError: rv.error };
    const skills = [...new Set(String(r.values[PROJECT_LIST_FIELDS.skills] ?? "").split(/[\s,]+/).filter(Boolean))];
    const when = [...new Set(String(r.values[PROJECT_LIST_FIELDS.when] ?? "").split("\n").map((x) => x.trim()).filter(Boolean))];
    // 그리기(걸음 4 스위치): 비거나 "지금"이면 기본(지금 원천), 모르는 값은 까닭만 싣는다(조용히 지금 길로 넘어가지 않게 prepare가 시작 글에 알린다)
    return home ? [{ id: r.id, name: r.title.trim(), home, ...(repo ? { repo } : {}), ...(number ? { number } : {}), ...(reads.length ? { reads } : {}), ...grants, ...kind, ...receives, ...(skills.length ? { skills } : {}), ...(when.length ? { when } : {}) }] : [];
  });
}

/** 걷은 프로젝트 행의 id(순수): 그 id로 찾으면 없는 것처럼 넘기지 않고 걷었다고 실패한다(principle:data.fail-loudly) */
export const retiredOfRows = (rows: readonly ListRow[]): ReadonlySet<string> => new Set(rows.filter((r) => r.retired).map((r) => r.id));
/** 걷은 프로젝트를 찾을 때의 까닭(목록 get·places 한 곳의 말) */
export const retiredProject = (id: string): string => `프로젝트 ${id}는 프로젝트 목록에서 걷은(retired) 프로젝트예요: 세션 설정의 projectId를 살아 있는 프로젝트로 바꾸거나 자리 줄을 걷어요`;

/** 목록 행 → 묶음(순수): 종류가 묶음인 행만. 칸 "받는 선반"의 판정은 domain bundleOf(틀리면 그 묶음에 까닭만 싣는다) */
export const bundlesOfRows = (rows: readonly ListRow[]): Bundle[] =>
  rows.filter((r) => !r.retired && String(r.values[PROJECT_LIST_FIELDS.kind] ?? "").trim() === BUNDLE_KIND).map((r) => bundleOf(r.id, r.title.trim(), String(r.values[PROJECT_LIST_FIELDS.receives] ?? "")));

/** 목록 행 하나의 칸 값(순수): 쓸 때와 읽을 때(projectsOfRows)가 같은 칸 이름을 쓴다 */
export const projectRowValues = (p: { home: string; repo?: string; number?: string; kind?: "shelf" }): Record<string, string> => ({ [PROJECT_LIST_FIELDS.home]: p.home, ...(p.repo ? { [PROJECT_LIST_FIELDS.repo]: p.repo } : {}), ...(p.number ? { [PROJECT_LIST_FIELDS.number]: p.number } : {}), ...(p.kind === "shelf" ? { [PROJECT_LIST_FIELDS.kind]: SHELF_KIND } : {}) });

/** create를 주면(목록에 행을 더할 수 있는 키의 원천 쓰기) add가, write를 주면(행 칸 값 바꾸기) setReads·setGrants가 열린다 */
export function sourceProjects(read: DocSource, list: string = NEURON_PROJECT_LIST, create?: Pick<Source, "add">, write?: Pick<SourceWrites, "set" | "addFields">): ProjectStore {
  type Loaded = { ok: true; projects: ProjectRecord[]; bundles: Bundle[]; retired: ReadonlySet<string> } | { ok: false; error: string };
  const loads = new Map<boolean, Promise<Loaded>>();
  // fresh: 사본(사본 층)에서 찾던 행이 없으면 원천의 지금 목록을 한 번 더 본다(목록은 띄울 때마다 읽지 않고 사본으로 답한다)
  const load = (fresh = false) => {
    if (!loads.has(fresh)) loads.set(fresh, read.read(list, fresh ? { fresh: true } : undefined).then((d): Loaded => {
      if (!d.ok) return { ok: false as const, error: `프로젝트 목록(${list})을 읽지 못했어요: ${d.error}` };
      if (!d.rows) return { ok: false as const, error: `프로젝트 목록(${list})이 데이터베이스가 아니에요` };
      return { ok: true as const, projects: projectsOfRows(d.rows), bundles: bundlesOfRows(d.rows), retired: retiredOfRows(d.rows) };
    }));
    return loads.get(fresh)!;
  };
  /** 고르기: 사본 목록에 없으면 지금 목록에서 다시 고른다 */
  const pick = async <T>(choose: (ps: ProjectRecord[]) => T | undefined): Promise<{ ok: true; found?: T } | { ok: false; error: string }> => {
    const r = await load();
    if (!r.ok) return r;
    const found = choose(r.projects);
    if (found !== undefined) return { ok: true, found };
    // 지금 목록을 못 읽으면(잠깐 막힘) 사본 목록의 답(없음)을 그대로 둔다
    const now = await load(true);
    const again = now.ok ? choose(now.projects) : undefined;
    return again !== undefined ? { ok: true, found: again } : { ok: true };
  };
  // 칸이 없는 목록(처음 쓸 때)이면 글 칸을 먼저 더한다. 칸 더하기는 빠진 칸만 보낸다(있는 칸은 그대로)
  const ensureText = async (name: string): Promise<{ ok: true } | { ok: false; error: string }> => {
    if (!write) return { ok: false, error: `프로젝트 목록(${list})의 칸을 고칠 키가 없어요` };
    const d = await read.read(list, { rows: false, fresh: true });
    if (!d.ok) return { ok: false, error: `프로젝트 목록(${list})의 칸을 읽지 못했어요: ${d.error}` };
    if ((d.fields ?? []).some((f) => f.name === name)) return { ok: true };
    const f = await write.addFields(list, [{ name, type: "text" }]);
    return f.ok ? { ok: true } : { ok: false, error: `프로젝트 목록(${list})에 칸 "${name}"을 더하지 못했어요: ${f.error}` };
  };
  return {
    async all(opts?: { fresh?: boolean }) {
      const r = await load(!!opts?.fresh);
      return r.ok ? { ok: true, projects: r.projects, ...(r.bundles.length ? { bundles: r.bundles } : {}) } : r;
    },
    async get(id) {
      const r = await pick((ps) => ps.find((p) => p.id === id));
      if (!r.ok) return r;
      if (r.found) return { ok: true, project: r.found };
      // 못 찾았으면 pick이 지금 목록까지 읽었다: 걷은 행이면 그렇다고 말한다
      const now = await load(true);
      return { ok: false, error: now.ok && now.retired.has(id) ? retiredProject(id) : `프로젝트 목록에 ${id}가 없어요: 세션 설정의 projectId를 봐요` };
    },
    async byHome(home) {
      const r = await pick((ps) => { const f = ps.filter((p) => p.home === home); return f.length ? f : undefined; });
      if (!r.ok) return r;
      const found = r.found ?? [];
      if (found.length > 1) return { ok: false, error: `프로젝트 목록에서 .dna ${home}를 여러 행(${found.map((p) => p.id).join(", ")})이 가리켜요: 하나로 합쳐요` };
      return { ok: true, ...(found[0] ? { project: found[0] } : {}) };
    },
    ...(create ? {
      async add(p: { name: string; home: string; repo?: string; number?: string; kind?: "shelf" }) {
        if (p.number) { const f = await ensureText(PROJECT_LIST_FIELDS.number); if (!f.ok) return f; }
        if (p.kind) { const f = await ensureText(PROJECT_LIST_FIELDS.kind); if (!f.ok) return f; }
        const r = await create.add(list, { title: p.name, body: "", values: projectRowValues(p) });
        return r.ok ? { ok: true as const, id: r.id } : { ok: false as const, error: `프로젝트 목록(${list})에 행을 더하지 못했어요: ${r.error}` };
      },
      // 묶음 행: 종류 칸만 적고 .dna는 두지 않는다(줄은 setReceives로)
      async addBundle(name: string) {
        const f = await ensureText(PROJECT_LIST_FIELDS.kind);
        if (!f.ok) return f;
        const r = await create.add(list, { title: name, body: "", values: { [PROJECT_LIST_FIELDS.kind]: BUNDLE_KIND } });
        return r.ok ? { ok: true as const, id: r.id } : { ok: false as const, error: `프로젝트 목록(${list})에 묶음 행을 더하지 못했어요: ${r.error}` };
      },
    } : {}),
    ...(write ? {
      // 관계 칸은 가리킬 행 id 배열로 쓴다(빈 배열이면 비운다)
      async setReads(id: string, reads: readonly string[]) {
        const r = await write.set(id, { [PROJECT_LIST_FIELDS.reads]: [...reads] });
        return r.ok ? { ok: true as const } : { ok: false as const, error: `프로젝트 목록 행 ${id}의 "${PROJECT_LIST_FIELDS.reads}"를 바꾸지 못했어요: ${r.error}` };
      },
      async setGrants(id: string, grants: readonly DocGrant[]) {
        const name = PROJECT_LIST_FIELDS.grants;
        const f = await ensureText(name);
        if (!f.ok) return f;
        const r = await write.set(id, { [name]: grantsText(grants) });
        return r.ok ? { ok: true as const } : { ok: false as const, error: `프로젝트 목록 행 ${id}의 "${name}"을 바꾸지 못했어요: ${r.error}` };
      },
      async setReceives(id: string, receives: readonly Receive[], excludes: readonly RuleExclude[] = [], bundles: readonly BundleUse[] = []) {
        const name = PROJECT_LIST_FIELDS.receives;
        const f = await ensureText(name);
        if (!f.ok) return f;
        const r = await write.set(id, { [name]: receivesFieldText(receives, excludes, bundles) });
        return r.ok ? { ok: true as const } : { ok: false as const, error: `프로젝트 목록 행 ${id}의 "${name}"을 바꾸지 못했어요: ${r.error}` };
      },
      async setNames(id: string, field: ProjectNamesField, names: readonly string[]) {
        const name = PROJECT_LIST_FIELDS[field];
        const f = await ensureText(name);
        if (!f.ok) return f;
        const r = await write.set(id, { [name]: names.join(field === "when" ? "\n" : ", ") });
        return r.ok ? { ok: true as const } : { ok: false as const, error: `프로젝트 목록 행 ${id}의 "${name}"을 바꾸지 못했어요: ${r.error}` };
      },
    } : {}),
  };
}
