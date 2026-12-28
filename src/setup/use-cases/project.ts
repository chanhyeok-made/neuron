/**
 * 프로젝트 DB 옮기기(유스케이스): 옛 .dna(종류·사본 이름이 없는 자리)를 선언이 건 대로 프로젝트 DB의 행으로 적는다. 여러 번 돌려도 같다(적은 자리는 loose가 아니다).
 * 선언이 모르는 자리는 적지 않고 돌려준다(check가 parts:loose로 알린다). 설계 문서 119070d6
 * @intent rule:neuron.source-copy@1 principle:data.fail-loudly@1
 */
import { projectDrift, type ProjectNamesField, type ProjectRecord, type ProjectStore } from "../../contracts/project";
import type { NeuronConfig, DocSourceConfig } from "../domain/config";
import { NEURON_CLI } from "../../contracts/cli";
import { missingParts } from "../domain/parts";
import { claimsFromConfig, projectFromParts, withDeclaredWaivers, withProjectParts } from "../domain/project-pack";
import type { SessionWaive } from "../../contracts/session-config";
import type { FoundPart, PartId, SourceStore } from "../domain/source-schema";
import { enablePart } from "./init";
import { ownedTopics, PRINCIPLE_DOCS } from "../modules/intent";
import { type Org, ORG } from "../../contracts/org";
import { PLACE_DIR } from "../../contracts/place";
import { DEFAULT_CODE_EXTS } from "../../intent/config";
import type { Shell } from "../ports";
import { missingSkills, type ShelfIndex } from "../../contracts/skills";
import { projectAsked } from "../domain/shared-rules";

export type AdoptResult = { claimed: string[]; unknown: string[]; failed: { ref: string; error: string }[] };

export async function adoptLoose(source: SourceStore, c: NeuronConfig): Promise<{ ok: true } & AdoptResult | { ok: false; error: string }> {
  const found = await source.parts();
  if (!found.ok) return found;
  const { claims, unknown } = claimsFromConfig(c, found.loose);
  const out: AdoptResult = { claimed: [], unknown, failed: [] };
  for (const x of claims) {
    const r = await source.claim(x.ref, x.part, x.topic);
    if (r.ok) out.claimed.push(`${x.topic}(${x.ref})`);
    else out.failed.push({ ref: x.ref, error: r.error });
  }
  return { ok: true, ...out };
}

/**
 * 원천의 프로젝트 + 저장소 선언(유스케이스): 프로젝트 DB의 부분이 선언의 같은 칸을 이긴다(정본은 원천 하나). 원천을 못 읽으면 선언 그대로다:
 * 원천 읽기 실패(키·네트워크)는 원천 문서를 읽는 길이 같은 까닭으로 알리고 막는다(여기서 따로 알리지 않는다). problems: 프로젝트 DB 모양이 틀린 것(하나여야 할 부분이 여럿)
 * waive: 세션 설정이 이 프로젝트에서 뺀 부분(withDeclaredWaivers로 행에 얹어 같은 판정을 탄다)
 */
export async function withSourceProject(source: SourceStore | null, declared: NeuronConfig, waive: readonly SessionWaive[] = []): Promise<SourceProject> {
  if (!source) return { config: declared, problems: [], missing: [] };
  const found = await source.parts();
  if (!found.ok) return { config: declared, problems: [], missing: [] };
  return projectWith(found.parts, declared, waive);
}
/** missing: 요구인데 원천도 선언도 걸지 않았고 빼지도 않은 필수 부분(missingParts). 원천을 못 읽었으면 모르니 비운다 */
export type SourceProject = { config: NeuronConfig; problems: string[]; missing: PartId[] };

/** 찾은 부분을 선언에 얹는다(순수) */
function projectWith(parts: readonly FoundPart[], declared: NeuronConfig, waive: readonly SessionWaive[]): SourceProject {
  // 세션 설정의 waive는 행이 없는 부분도 뺀 것으로 센다(행이 없으면 withDeclaredWaivers가 얹을 곳이 없다)
  const waivedBySession = waive.map((w) => w.part);
  if (!parts.length) return { config: declared, problems: [], missing: missingParts(declared, waivedBySession) };
  const declaredWaive = withDeclaredWaivers(parts, waive);
  const pack = projectFromParts(declaredWaive.parts);
  const { config, replaced } = withProjectParts(declared, pack);
  // 가려진 문서를 말없이 두지 않는다: 빈 부분이 새로 생겨 옛 규칙을 가린 것일 수 있다
  const hidden = replaced.map((r) => `선언의 ${r.topic} 문서(${r.from}) 대신 프로젝트 DB의 ${r.to}를 써요. 선언을 걷기 전 커밋이면 main을 받아요. ${r.to}가 비어 있으면 옛 문서의 내용이 실리지 않은 것이니 이 프로젝트의 주인에게 알려요`);
  return { config, problems: [...declaredWaive.problems, ...pack.problems, ...hidden], missing: missingParts(config, [...pack.waived, ...waivedBySession]) };
}

/**
 * 빠진 필수 부분 채우기(유스케이스, project fill): 이 자리 원천 키로 프로젝트 DB를 지금 읽어 빠진 필수 부분만 스키마대로 만든다. 여러 번 돌려도 같다.
 * 선언이 이미 건 부분과 뺀 부분(프로젝트 DB 칸·세션 설정 waive)은 만들지 않는다: 만들면 선언의 자리를 원천 행이 덮거나 뺀 기능이 켜진다.
 * 남의 프로젝트 DB는 채우지 않는다: 그 자리가 자기 키로 돌린다(rule:neuron.key-no-fallback)
 * @intent rule:neuron.one-click@1 principle:meta.check-over-memory@2
 */
export async function fillParts(source: SourceStore, declared: NeuronConfig, waive: readonly SessionWaive[] = []): Promise<{ ok: true; added: { part: PartId; ref: string }[]; say: string } | { ok: false; error: string }> {
  const found = await source.parts();
  if (!found.ok) return found;
  const { missing } = projectWith(found.parts, declared, waive);
  if (!missing.length) return { ok: true, added: [], say: "빠진 필수 부분이 없어요" };
  const added: { part: PartId; ref: string }[] = [];
  for (const part of missing) {
    const r = await enablePart(source, part, declared.project.name);
    // 앞에서 만든 것은 남긴다: 다시 부르면 남은 것만 만든다
    if (!r.ok) return { ok: false, error: `${part} 부분을 만들지 못했어요${added.length ? `(앞서 만든 것: ${added.map((a) => a.part).join(", ")})` : ""}: ${r.error}` };
    added.push({ part, ref: r.ref });
  }
  return { ok: true, added, say: `빠진 필수 부분을 만들었어요: ${added.map((a) => `${a.part}(${a.ref})`).join(", ")}. 이 자리 지시 글에 바로 실으려면 \`${NEURON_CLI} prepare --fresh\`` };
}

/**
 * 선언 없는 자리의 시험 파일 꼴: 읽는 코드 말(DEFAULT_CODE_EXTS)마다 그 말의 관례. TypeScript 꼴만 두면 Swift 시험의 @intent가 시험이 아니라 구현으로 세어진다
 * (앱 저장소가 선언을 걷고 "시험이 없어요"가 0에서 1로 늘었다, 2026-12-27)
 */
const BARE_TESTS = "(\\.(test|spec)\\.([cm]?[jt]sx?|sh)|Tests?\\.(swift|kt)|_test\\.(go|py)|(^|/)test_[^/]*\\.py|(^|/)tests/.*\\.rs)$";
/** 선언이 없는 자리의 사본 폴더와 코드 모양(코드 뿌리는 trackedCodeRoots가 준다). 사본은 자리 폴더 안에 둔다: 저장소 뿌리에 세운 파일이 저장소의 같은 이름 폴더와 섞이지 않게 */
export const BARE_INTENT = { dir: `${PLACE_DIR}/intents`, code: { roots: [] as string[], test: BARE_TESTS } };

/**
 * 이름 목록 칸 바꾸기(유스케이스, project skills·project when): 칸을 통째로 바꾼다. 같으면 쓰지 않는다. 틀린 이름(problem)이면 쓰기 전에 실패한다
 * @intent principle:data.fail-loudly@1
 */
export async function changeNames(store: ProjectStore, field: ProjectNamesField, ask: string, given: readonly string[], problem: (names: readonly string[]) => string | null = () => null): Promise<{ ok: true; project: ProjectRecord; same: boolean } | { ok: false; error: string }> {
  const all = await store.all?.({ fresh: true });
  if (!all) return { ok: false, error: "이 원천은 프로젝트 목록 전체를 주지 않아요" };
  if (!all.ok) return all;
  const project = projectAsked(all.projects, ask);
  if (!project) return { ok: false, error: `프로젝트 목록에 "${ask}"가 없어요` };
  const names = [...new Set(given.map((n) => n.trim()).filter(Boolean))];
  const bad = problem(names);
  if (bad) return { ok: false, error: bad };
  if (JSON.stringify(names) === JSON.stringify(project[field] ?? [])) return { ok: true, project, same: true };
  if (!store.setNames) return { ok: false, error: "이 자리의 프로젝트 목록은 칸을 고칠 수 없어요(쓰기 키 없음)" };
  const w = await store.setNames(project.id, field, names);
  return w.ok ? { ok: true, project: { ...project, [field]: names }, same: false } : w;
}

/** 선반에 없는 스킬 이름이면 까닭(project skills가 쓰기 전에 본다) */
export const skillNamesProblem = (shelf: ShelfIndex) => (names: readonly string[]): string | null => {
  const gone = missingSkills(names, shelf);
  return gone.length ? `선반에 없는 스킬이에요: ${gone.join(", ")}(아무것도 바꾸지 않았어요, 이름은 \`${NEURON_CLI} skills\`)` : null;
};

/** 남의 코드 사본을 두는 관례의 폴더: 그 안의 @intent는 다른 저장소의 의도를 가리켜 "없는 의도" 오류가 된다(전화 대화 5aaeadb74ff8a366f153 차례 17, 2026-12-27) */
const COPIED_ROOTS: readonly string[] = ["vendor", "third_party"];

/**
 * 선언 없는 자리의 코드 뿌리: git이 추적하는 코드 파일이 있는 맨 위 폴더(점으로 시작하는 도구 폴더와 남의 코드 사본 폴더 COPIED_ROOTS는 뺀다). 흔한 이름 목록으로 고르면 그 밖의 폴더가 조용히 빠져 저장소의 사실에서 읽는다.
 * git 저장소가 아니거나 코드가 없으면 빈 목록이다(저장소 없는 자리). 비워 두면 표시가 있어도 intent check가 0건으로 통과한다(전화 대화 3e4b6797770451ff844d 차례 8, 2026-12-26)
 * @intent principle:data.facts-only@3 principle:data.fail-loudly@1
 */
export async function trackedCodeRoots(shell: Shell): Promise<string[]> {
  const ls = await shell.run("git", ["ls-files", "-z"]);
  if (!ls.ok) return [];
  const code = ls.out.split("\0").filter((f) => f.includes("/") && !f.startsWith(".") && DEFAULT_CODE_EXTS.some((e) => f.endsWith(e)));
  return [...new Set(code.map((f) => f.slice(0, f.indexOf("/"))))].filter((d) => !COPIED_ROOTS.includes(d)).sort();
}

/**
 * 선언 없는 자리의 선언(순수): 프로젝트 목록의 행 하나와 원천 읽는 곳만으로 프로젝트 층을 세운다. 부분(의도 문서·메모리·제보함·허락)은 withSourceProject가 프로젝트 DB에서 채운다.
 * 코드 뿌리(roots)는 저장소에서 읽은 것을 받는다(trackedCodeRoots). CI·derive는 없다: 저장소에 맞는 사실이라 선언이 있는 자리에서만 말한다. 검사 바닥만은 저장소의 floor.json(floor)이 있으면 싣는다
 * 재기는 init이 쓰는 선언과 같게 조직 값에 보낼 곳(metrics)이 있으면 켠다: 끄면 이 자리의 시작 훅·세우기가 재기에 하나도 닿지 않아
 * 자리 넘기기(걸음 4·8)의 수를 못 잰다(2026-12-11 저장소 없는 자리 13곳이 11-01부터 session.started 0, 대화 63f5be317c5ed412f6fe 차례 151)
 */
export function bareDeclaration(project: ProjectRecord, source: DocSourceConfig, org: Pick<Org, "metrics"> & Partial<Pick<Org, "home">> = ORG, floor?: NeuronConfig["floor"], roots: readonly string[] = []): NeuronConfig {
  // 전역 원칙은 init이 쓰는 선언과 같은 목록(PRINCIPLE_DOCS)에서 싣는다(메타는 늘 실린다)
  // 받는 문서 칸이 틀리면 싣지 않는다(project-docs·project-key check가 그 칸을 틀렸다고 알린다)
  const grants = !project.grantsError && project.grants?.length ? { grants: project.grants } : {};
  // 전역 문서와 제품 표의 주인은 조직 값이 정한다: 주인의 자리만 그 문서를 고칠 수 있고 꾸러미 사본(copies)을 만든다
  // 주인의 원천은 .dna가 놓인 공간이 아니라 조직 집의 공간(home.space)에 있다: 안 실으면 키 모양을 .dna의 공간으로 재서 막는다
  const owns = ownedTopics(org.home, project.name);
  const products = org.home?.owner === project.name ? { products: { table: org.home.products } } : {};
  return { project: { name: project.name, id: project.id, ...grants }, bare: true, ...products, intent: { source, home: project.home, docs: [...PRINCIPLE_DOCS], ...(owns.length ? { owns } : {}), ...(products.products ? { space: org.home!.space } : {}), ...(project.when?.length ? { when: [...project.when] } : {}), ...BARE_INTENT, code: { ...BARE_INTENT.code, roots: [...roots] } }, ...(org.metrics ? { metrics: {} } : {}), ...(floor ? { floor } : {}), ...(project.skills?.length ? { skills: project.skills } : {}) } as NeuronConfig;
}

/**
 * 선언에 프로젝트 id를 잇는다(유스케이스): 목록에서 이 선언의 .dna(intent.home)를 가리키는 행을 찾아 project.id를 채운다(목록이 정본, 선언에 다시 적지 않아도 된다).
 * 목록을 못 읽거나 행이 없으면 선언 그대로 두고 까닭을 돌려준다. 선언과 목록이 어긋나면 그것도
 */
export async function withProjectId(store: ProjectStore | null, declared: NeuronConfig): Promise<{ config: NeuronConfig; problems: string[] }> {
  const home = declared.intent?.home;
  if (!store || !home) return { config: declared, problems: [] };
  const r = await store.byHome(home);
  if (!r.ok) return { config: declared, problems: [r.error] };
  if (!r.project) return { config: declared, problems: [`프로젝트 목록에 이 .dna(${home})를 가리키는 행이 없어요: 목록에 이 프로젝트를 더해요`] };
  const drift = projectDrift({ ...(declared.project.id ? { id: declared.project.id } : {}), name: declared.project.name, home }, r.project);
  return { config: { ...declared, project: { ...declared.project, id: r.project.id } }, problems: drift };
}

/**
 * 세션 설정이 준 프로젝트가 이 자리 선언의 것인가(순수): 목록 행의 .dna가 선언의 intent.home과 같으면 이 자리가 그 프로젝트다(project.id를 잇고 어긋남을 돌려준다).
 * 다르면 남의 자리라 선언 그대로다(세션 판정이 남의 자리로 다룬다)
 */
export function ownedBy(declared: NeuronConfig, given: ProjectRecord): { config: NeuronConfig; problems: string[] } {
  const home = declared.intent?.home;
  if (!home || home !== given.home) return { config: declared, problems: [] };
  const problems = projectDrift({ ...(declared.project.id ? { id: declared.project.id } : {}), name: declared.project.name, home }, given);
  return { config: { ...declared, project: { ...declared.project, id: given.id } }, problems };
}
