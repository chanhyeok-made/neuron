/**
 * dna init이 쓰는 처음 선언(순수). 아무것도 모르는 새 저장소에서 명령 하나로 규칙까지 서게, dna가 아는 기본값을 모두 채운다:
 * 메타 규칙·전역 원칙(꾸러미 사본이 있어 키 없이 실린다), Claude와 AGENTS.md, GitHub CI, 규칙 효과 재기(모든 저장소가 같은 dna 프로젝트)
 * @intent rule:dna.one-click@3
 */
import { oldMemoryPaths } from "../modules/session";
import { DNA_SPACE, dnaDatabasesOf, dnaPlacesAt, dnaPlacesOf, PRINCIPLE_DOCS, repoKeyGaps } from "../modules/intent";
import { DNA_CLI } from "../../contracts/cli";
import { DECLARATION_FILE, DECLARATION_FILE_MTS, DECLARATION_FILES } from "../../contracts/declaration";
import { DNA_REGISTRY, hasDna, LOCK_RESYNC, specOf, withNpmrc } from "../domain/update";
import { DECLARATION_IMPORT } from "../domain/pin";
import { DNA_FEEDBACK_INBOX } from "../../contracts/org";
import { DNA_PRODUCT_TABLE } from "../../contracts/products";
import { type DnaPlaces, repoKeyOrder } from "../domain/key-shape";
import type { SourceAdmin } from "../domain/source-schema";
import type { KeySink, Shell } from "../ports";
import { sinkNameOf } from "../domain/key-sink";
import { DNA_PROJECT_LIST } from "../../contracts/org";
import { PART_SCHEMAS, type PartId, type PartSchema, shapeProblems, type SourceStore } from "../domain/source-schema";
import { type DnaConfig, type DocSourceConfig, WORKLOG_TASKS_DEFAULT } from "../domain/config";
import { type Org, ORG } from "../../contracts/org";
import { PRODUCT } from "../../contracts/dna-package";

export const CONFIG_FILE = DECLARATION_FILE;
/**
 * 선언 파일이 될 수 있는 이름(찾는 차례). .ts는 package.json이 "type": "module"인 저장소에서만 ESM으로 읽힌다.
 * package.json이 없는 자리(Node가 아닌 저장소, 저장소 없는 폴더)나 CJS 저장소는 .mts로 둔다: Node가 늘 ESM으로 읽는다(도식 순서 8b)
 */
export const CONFIG_FILES = DECLARATION_FILES;

/** 이 자리의 선언 파일: 있는 것 가운데 처음 것, 없으면 null */
export function configFileOf(exists: (path: string) => boolean): string | null {
  return CONFIG_FILES.find((f) => exists(f)) ?? null;
}

/**
 * 읽은 선언이 쓸 만한가(순수): 선언 파일이 둘이면 어느 쪽이 정본인지 모르니 멈추고, default export에 project.name이 없으면(빈 파일 등) 뒤에서 TypeError로 죽기 전에 까닭을 담아 멈춘다.
 * found: 이 자리에 있는 선언 파일 이름(--config로 고른 자리면 빈 목록), name: 읽은 파일 이름
 * @intent principle:data.fail-loudly@1 principle:meta.one-source@3
 */
export function declarationProblemsOf(found: readonly string[], declared: unknown, name: string): string[] {
  const out: string[] = [];
  if (found.length > 1) out.push(`선언 파일이 ${found.length}개예요(${found.join("·")}): 어느 쪽이 정본인지 몰라 멈춰요. 하나만 두어요(빈 쪽이나 옛 쪽을 지워요)`);
  const project = (declared as { project?: { name?: unknown } } | null | undefined)?.project;
  if (typeof project?.name !== "string" || !project.name) out.push(`${name}의 default export에 project.name이 없어요${declared === undefined ? "(빈 파일이거나 export default가 없어요)" : ""}: defineConfig({ project: { name: … }, … })를 export default로 둬요`);
  return out;
}

/** 새로 쓸 선언 파일 이름: package.json이 ESM("type": "module")이면 .ts, 아니면(없거나 CJS) .mts */
export function newConfigFile(packageJson: string | null): string {
  let type: unknown;
  try { type = packageJson === null ? undefined : (JSON.parse(packageJson) as { type?: unknown }).type; } catch { type = undefined; }
  return type === "module" ? CONFIG_FILE : DECLARATION_FILE_MTS;
}

/** 원천에 만든 틀: 작업 캘린더, 작업 기록 묶음, 프로젝트 규칙 데이터베이스, 제보 데이터베이스, 프로젝트 메모리, 문서 틀을 둔 제품 공간(키가 만들 수 있을 때) */
export type SourceMade = { /** 작업 캘린더(할 일 줄을 쓸 때만, WORKLOG_TASKS_DEFAULT) */ calendar?: { id: string; name: string }; worklog: { id: string; name: string }; home: string; rules: string; context: string; spec: string; feedback: string; memory: string; /** 의도 바뀐 기록: intent add|edit가 쓰는 곳(없으면 새 프로젝트가 의도를 하나도 넣지 못한다) */ changelog: string; space: { id: string; name: string } };
/** 원천에서 dna가 읽고 쓰는 문서를 모은 자리의 이름(저장소의 .claude/처럼): intent.home */
export const HOME_TITLE = ".dna";
/** .dna 아래 문서 이름: "층 · 저장소"(층이 이름 앞에 보여 사람이 한눈에 가른다) */
export const homeTitle = (layer: string, name: string) => `${layer} · ${name}`;
/** .dna의 글: 저장소가 있든 없든 맞는 말로(선언 파일·apply는 저장소 있는 자리의 길일 뿐, 2026-11-10 인프라 주인) */
export const HOME_BODY = (name: string) => `${name} 프로젝트가 ${PRODUCT}으로 읽고 쓰는 원천이에요. 프로젝트 목록의 행이 이 자리를 가리키고, 이 아래 부분(프로젝트 규칙·스펙·맥락·제보·메모리)을 ${PRODUCT}이 자리를 세울 때(저장소 없는 자리는 \`${DNA_CLI} prepare\`, 저장소는 \`${DNA_CLI} apply\`) 지시 글과 의도 사본에 실어요. 작업 문서 같은 그냥 문서는 여기 두지 않아요. 문서 이름은 "층 · 주제"(규칙·스펙·맥락·안내·허락·제보·메모리)로 써서 무엇인지 이름에서 보이게 해요.`;
/** 프로젝트 메모리 문서(.dna 아래 "메모리 · <이름>"): init과 session init이 같은 모양으로 만든다 */
/** 선언의 세션 잇기 줄(init과 session init이 같은 글). kind: 원천 종류, 옛 판이 읽는 메모리 길 칸을 원천 길에서 지어 함께 적는다(modules/session oldMemoryPaths가 걷을 날을 든다) */
export const sessionDecl = (memory: string, kind?: string) => {
  const old = oldMemoryPaths(kind);
  return `  // 세션 잇기: 세션을 열 때 프로젝트 메모리를 넣고, 다음 세션이 물어야 할 사실은 그 자리에서 더한다\n  session: { memory: { doc: ${JSON.stringify(memory)}${old ? `, appendPath: ${JSON.stringify(old.appendPath)}, readPath: ${JSON.stringify(old.readPath)}` : ""} } },\n`;
};
/**
 * 이미 dna를 쓰는 저장소의 선언에 세션 잇기를 더한다(순수): 맨 끝 defineConfig({ … })의 닫는 줄 앞에 넣는다.
 * 이미 session이 있거나 닫는 줄을 찾지 못하면 null(손으로 쓴 선언을 짐작해 고치지 않는다)
 */
export function withSession(config: string, memory: string, kind?: string): string | null {
  if (/^\s*session\s*:/m.test(config)) return null;
  const end = config.lastIndexOf("\n});");
  if (end < 0) return null;
  const before = config.slice(0, end).replace(/\s*$/, "");
  return `${before}${before.endsWith(",") || before.endsWith("{") ? "" : ","}\n${sessionDecl(memory, kind).replace(/\n$/, "")}${config.slice(end)}`;
}
/** 선언의 제보함 줄(init과 feedback init이 같은 글) */
export const feedbackDecl = (inbox: string) => `  // 이 서비스에 들어온 제보(고객·에이전트)를 받는 원천의 제보 데이터베이스\n  feedback: { inbox: ${JSON.stringify(inbox)} },\n`;
/**
 * 이미 dna를 쓰는 저장소의 선언에 제보함을 더한다(순수): withSession과 같다. 새 판의 빚·다시 볼 것이 이 제보함에 쌓인다
 * (2026-11-03 이식한 저장소 다섯 중 넷에 제보함이 없어, 켜는 길이 init뿐이었다)
 */
export function withFeedback(config: string, inbox: string): string | null {
  if (/^\s*feedback\s*:/m.test(config)) return null;
  const end = config.lastIndexOf("\n});");
  if (end < 0) return null;
  const before = config.slice(0, end).replace(/\s*$/, "");
  return `${before}${before.endsWith(",") || before.endsWith("{") ? "" : ","}\n${feedbackDecl(inbox).replace(/\n$/, "")}${config.slice(end)}`;
}
export const productsDecl = (table: string) => `  // 제품 표(주인 지도): 제품마다 주인이 하나인 원천 표. 꾸러미 사본으로 퍼지고 주인이 하나인지 check가 본다\n  products: { table: ${JSON.stringify(table)} },\n`;
/** 선언에 제품 표를 더한다(순수): withFeedback과 같다 */
export function withProducts(config: string, table: string): string | null {
  if (/^\s*products\s*:/m.test(config)) return null;
  const end = config.lastIndexOf("\n});");
  if (end < 0) return null;
  const before = config.slice(0, end).replace(/\s*$/, "");
  return `${before}${before.endsWith(",") || before.endsWith("{") ? "" : ","}\n${productsDecl(table).replace(/\n$/, "")}${config.slice(end)}`;
}
/** 선언의 intent.docs에 걸 수 있는 의도 부분(\`<부분> init\`)과 그 줄의 설명 */
export const DOC_PARTS = {
  spec: { topic: "spec", note: "제품이 무엇이어야 하나(개념·지켜야 할 사실·명령): 코드가 @intent로 구현하고 시험이 지킨다" },
  context: { topic: "context", note: "이 제품·저장소의 맥락(설명마다 행): 구조·자리·적용 조건" },
} as const;
export type DocPart = keyof typeof DOC_PARTS;
/** 선언의 intent.docs에 의도 부분 하나를 더한다(순수): 목록("docs: [")의 맨 앞에 한 줄. 목록을 못 찾으면 null(손으로 더한다) */
export function withDocPart(config: string, part: DocPart, doc: string): string | null {
  const m = /^(\s*)docs\s*:\s*\[\n/m.exec(config.slice(config.search(/^\s*intent\s*:/m) >>> 0));
  if (!m || config.search(/^\s*intent\s*:/m) < 0) return null;
  const at = config.search(/^\s*intent\s*:/m) + m.index + m[0].length;
  const { topic, note } = DOC_PARTS[part];
  return `${config.slice(0, at)}${m[1]}  // ${note}\n${m[1]}  { topic: ${JSON.stringify(topic)}, doc: ${JSON.stringify(doc)}, layer: ${JSON.stringify(part)} },\n${config.slice(at)}`;
}
/** init이 쓰는 선언의 재료: source는 새 프로젝트가 서는 원천(조립 지점이 넘기는 집 원천, app의 HOME_SOURCE) */
export type InitFacts = { name: string; codeRoots: readonly string[]; source: DocSourceConfig; made?: SourceMade };
/** 프로젝트 규칙 데이터베이스의 topic(사본 파일 intents/rules.md) */
export const RULES_TOPIC = "rules";
/** 제품 스펙 데이터베이스의 topic(사본 파일 intents/spec.md): 제품이 무엇이어야 하나, 코드가 @intent로 구현한다 */
export const SPEC_TOPIC = DOC_PARTS.spec.topic;
/** 맥락 데이터베이스의 topic(제품·구조 설명과 저장소 자리) */
export const CONTEXT_TOPIC = DOC_PARTS.context.topic;

/** 저장소 이름: package.json name(범위 @x/ 는 뺀다) → git origin 이름 → 폴더 이름 */
export function nameOf(pkg: string | null, origin: string | undefined, dir: string): string {
  let fromPkg: string | undefined;
  try { fromPkg = pkg ? (JSON.parse(pkg) as { name?: string }).name : undefined; } catch { fromPkg = undefined; }
  return (fromPkg?.replace(/^@[^/]+\//, "") || origin?.split("/")[1] || dir).trim();
}

/** 코드 폴더 고르기: 흔한 이름 중 있는 것, 없으면 src */
export const CODE_ROOTS = ["src", "lib", "app", "packages", "apps"] as const;
export const codeRootsOf = (exists: (dir: string) => boolean) => { const r = CODE_ROOTS.filter(exists); return r.length ? r : ["src"]; };

/** org: 조직 값이 비운 칸(app·재기 싱크·레지스트리)에 기대는 기능은 켜지 않는다(재기, 새 판 받기, CI). 켜면 문이 멈춘다(setup/modules/org orgGaps) */
export function initConfig(f: InitFacts, org: Pick<Org, "app" | "metrics" | "registry"> = ORG): string {
  const docs = PRINCIPLE_DOCS.map((g) => `      { topic: ${JSON.stringify(g.topic)}, doc: ${JSON.stringify(g.doc)} },`).join("\n");
  return `/**
 * 이 저장소의 기본 틀 선언: \`${DNA_CLI} plan\`으로 볼 것을, \`${DNA_CLI} apply\`로 세워요(dna init이 썼어요).
 * ${f.made ? "프로젝트 규칙은 원천 데이터베이스(intent.docs의 layer: \"rule\")에 행으로 더해요" : `프로젝트 규칙을 두려면 원천 키(${f.source.keyEnv})를 두고 init을 다시 돌리거나, 원천에 문서를 만들고 intent.docs에 layer: \"rule\"로 걸어요`}
 */
// 이 이름은 ${PRODUCT} 실행기(${DNA_CLI.replace(/^node /, "")})가 돌 때 이어 줘요. 편집기·tsc에서 타입까지 보려면 이 꾸러미를 package.json에 받아요
import { defineConfig } from '${DECLARATION_IMPORT}';

export default defineConfig({
  project: { name: ${JSON.stringify(f.name)} },
  intent: {
    source: ${JSON.stringify(f.source).replace(/"(\w+)":/g, "$1: ").replace(/,/g, ", ").replace(/^\{/, "{ ").replace(/\}$/, " }")},
    dir: "intents",${f.made ? `\n    // 원천에서 ${PRODUCT}이 읽고 쓰는 문서를 모은 자리(.dna): 선언한 원천은 이 아래에, 그냥 문서는 밖에\n    home: ${JSON.stringify(f.made.home)},\n    // 제품 공간: 주인인 원천이 있어야 할 공간(check가 그 밖에 있는 원천을 알려요)\n    space: ${JSON.stringify(f.made.space.id)},` : ""}
    docs: [
${docs}${f.made ? `\n      // 이 저장소의 프로젝트 규칙(원천 데이터베이스, 의도마다 행): 메타 규칙을 이 저장소에 맞게 구체화해요\n      { topic: ${JSON.stringify(RULES_TOPIC)}, doc: ${JSON.stringify(f.made.rules)}, layer: "rule" },\n      // 이 제품이 무엇이어야 하나(원천 데이터베이스, 사실마다 행): 코드가 @intent로 구현하고 시험이 지켜요\n      { topic: ${JSON.stringify(SPEC_TOPIC)}, doc: ${JSON.stringify(f.made.spec)}, layer: "spec" },\n      // 이 제품·저장소의 맥락(원천 데이터베이스, 설명마다 행): 구조·자리·적용 조건\n      { topic: ${JSON.stringify(CONTEXT_TOPIC)}, doc: ${JSON.stringify(f.made.context)}, layer: "context" },` : ""}
    ],
    // @intent 표시를 찾는 코드 폴더(init이 흔한 이름 가운데 있는 것을 골랐고, 하나도 없으면 src)와 시험 파일 꼴
    code: { roots: ${JSON.stringify(f.codeRoots).replace(/,/g, ", ")}, test: "\\\\.test\\\\.(ts|tsx|js)$" },
  },${f.made ? `\n  worklog: {\n${f.made.calendar ? `    calendar: { name: ${JSON.stringify(f.made.calendar.name)}, id: ${JSON.stringify(f.made.calendar.id)} },\n` : "    // 할 일 줄은 두지 않아요. 한 일을 어디에 남기나(작업 문서, 원천에 그 도구가 없으면 PR 본문)는 지시 글의 '작업 기록' 절이 말해요\n    tasks: false,\n"}    docs: { name: ${JSON.stringify(f.made.worklog.name)}, id: ${JSON.stringify(f.made.worklog.id)} },\n  },` : ""}
${f.made ? `${feedbackDecl(f.made.feedback)}${sessionDecl(f.made.memory, f.source.kind)}` : ""}${org.metrics ? "  metrics: {},\n" : "  // 재기(metrics)는 켜지 않았어요: 조직 값에 metrics(보낼 곳)가 없어요\n"}${!org.registry ? `  // CI(ci)는 켜지 않았어요: 조직 값에 registry(${PRODUCT} 꾸러미를 받는 곳)가 없어 CI가 ${PRODUCT}을 받을 길이 없어요` : org.app ? `  ci: { provider: "github" },` : `  // 새 판 받기는 끄고 시작해요: 조직 값에 app(새 판 받기 GitHub App)이 없어요\n  ci: { provider: "github", update: false },`}
});
`;
}

/** 쓰임새: 선언이 없으면 처음 선언을 쓴다(있으면 건드리지 않는다). 그다음은 문이 apply를 부른다 */
export function writeInitConfig(files: { read(p: string): string | null; write(p: string, t: string): void }, f: InitFacts): { wrote: boolean; file: string } {
  const have = configFileOf((p) => files.read(p) !== null);
  if (have) return { wrote: false, file: have };
  const file = newConfigFile(files.read("package.json"));
  files.write(file, initConfig(f));
  return { wrote: true, file };
}

export { DNA_REPO } from "../domain/update";

/**
 * 쓰임새: 저장소가 dna를 판 태그로 걸게 한다. 선언(<제품>.config.ts)이 dna 꾸러미를 가져오므로, 저장소 밖에서 부른 init(npx github:…#vX init)도
 * 이 판을 저장소에 받아야 이어서 세울 수 있다. package.json이 없으면(Node가 아닌 자리) 걸지 않고, 이미 걸었으면(어느 판이든) 그대로 둔다
 */
/** 꾸러미 받기(pinDna)가 Files 포트 밖에서(npm install) 고치거나 만드는 파일: init을 되돌릴 때 먼저 적는다(init-undo) */
export const PIN_TOUCHES: readonly string[] = ["package.json", "package-lock.json", ".npmrc"];
export async function pinDna(p: { files: { read(p: string): string | null; write(p: string, t: string): void }; shell: Shell }, name: string, version: string): Promise<{ ok: true; pinned: string | null } | { ok: false; error: string }> {
  const pkg = p.files.read("package.json");
  // Node가 아닌 자리는 꾸러미로 걸지 않는다: 실행기가 최신 판을 받아 띄운다(apply가 둘을 세운다, 도식 7c·8b)
  // 레지스트리가 없는 조직도 걸지 않는다: 받을 곳이 없고, 실행기가 받은 꾸러미 폴더(DNA_PACKAGE_DIR)를 띄운다
  if (pkg === null || hasDna(pkg) || !DNA_REGISTRY) return { ok: true, pinned: null };
  // 레지스트리에서 받는다: .npmrc에 dna 구간(주소·토큰 환경 변수)을 먼저 둔다(apply도 같은 구간을 세운다)
  p.files.write(".npmrc", withNpmrc(p.files.read(".npmrc")));
  // 선택 의존(optional): 키가 없는 CI·사람도 설치가 막히지 않는다(이식한 저장소들과 같은 자리)
  // 선언이 가져오는 이름으로 건다: 레지스트리 꾸러미와 이름이 같으면 판만, 다르면 별칭(npm:<받는 꾸러미>@판)
  const spec = DECLARATION_IMPORT === DNA_REGISTRY.name ? version : specOf(`v${version}`);
  // 선택 의존으로 깔면 lock 맨 위가 package.json과 다르게 적혀(LOCK_RESYNC) lock만 다시 쓴다
  const installed = await p.shell.run("npm", ["install", "--save-optional", "--save-exact", `${DECLARATION_IMPORT}@${spec}`, "--no-audit", "--no-fund"]);
  const r = installed.ok ? await p.shell.run("npm", LOCK_RESYNC) : installed;
  return r.ok ? { ok: true, pinned: `${DECLARATION_IMPORT}@${spec}` } : { ok: false, error: `${DECLARATION_IMPORT}를 받지 못했어요: ${r.out.trim().split("\n").slice(-3).join(" ")}` };
}

/** 쓰임새: init이 받은 꾸러미(node_modules)를 git이 보지 않게 한다. .gitignore가 없으면 만들고, 있으면 줄이 없을 때만 더한다 */
export function ignoreModules(files: { read(p: string): string | null; write(p: string, t: string): void }): { wrote: boolean } {
  const now = files.read(".gitignore");
  if (now !== null && now.split("\n").some((l) => /^\/?node_modules\/?$/.test(l.trim()))) return { wrote: false };
  files.write(".gitignore", now === null || now === "" ? "node_modules/\n" : `${now}${now.endsWith("\n") ? "" : "\n"}node_modules/\n`);
  return { wrote: true };
}

/**
 * 선언이 고치는 dna 데이터베이스마다 그 부분의 스키마: 제보함·메모리·제품 표는 그 스키마, 나머지(규칙·스펙·맥락·안내)는 의도 스키마.
 * 제품 표는 products 모듈이 "dna fields로 더해요"라 알리는 곳이라 여기에도 있어야 한다(2026-11-12 칸 `기대 역할`을 더할 때 빠져 있었다)
 */
export function fieldTargetsOf(c: DnaConfig): { ref: string; schema: PartSchema }[] {
  const docs = dnaDatabasesOf(c).map((ref) => ({ ref, schema: ref === c.feedback?.inbox ? PART_SCHEMAS.feedback : ref === c.session?.memory?.doc ? PART_SCHEMAS.memory : PART_SCHEMAS.rules }));
  return c.products ? [...docs.filter((d) => d.ref !== c.products!.table), { ref: c.products.table, schema: PART_SCHEMAS.products }] : docs;
}
/**
 * \`dna fields\`: 부분마다 더하기만 하면 맞는 칸 어긋남(빠진 칸, 빠진 선택지)을 원천 포트로 더한다. check와 같은 판정(shapeProblems)이라 check가 "더해요"라 한 것만 더하고,
 * 종류가 다른 같은 이름 칸·이름이 다른 선택지는 바꾸지 않는다(사람이 본다: 바꾸면 값이 사라진다). 여러 번 돌려도 같다
 * @intent principle:code.one-implementation@1 principle:code.same-check@1
 */
export async function fixFields(source: SourceStore, targets: readonly { ref: string; schema: PartSchema }[]): Promise<{ added: string[]; had: string[]; failed: { id: string; error: string }[] }> {
  const out: { added: string[]; had: string[]; failed: { id: string; error: string }[] } = { added: [], had: [], failed: [] };
  for (const { ref, schema } of targets) {
    const seen = await source.fields(ref);
    if (!seen.ok) { out.failed.push({ id: ref, error: seen.error }); continue; }
    const adds = shapeProblems(schema, seen.fields).flatMap((p) => (p.add ? [p.add] : []));
    if (!adds.length) { out.had.push(ref); continue; }
    const r = await source.addFields(ref, adds, schema.rows);
    if (r.ok) out.added.push(ref); else out.failed.push({ id: ref, error: r.error });
  }
  return out;
}

/** \`<부분> init\`: 이미 dna를 쓰는 저장소에 부분 하나를 켠다(원천 포트로 스키마대로 만든다). init·session init·feedback init·spec init이 같은 길이다 */
/** 부분 하나를 켠다. topic(사본 이름)은 그 부분이 처음 하나일 때 부분 이름 그대로가 기본이다 */
export const enablePart = (source: SourceStore, part: PartId, name: string, topic: string = part) => source.provision(PART_SCHEMAS[part], name, topic);

/**
 * 쓰임새: 접근 키 하나로 원천에 처음 틀을 만든다. 키가 할 일·문서를 쓸 수 있는 캘린더(하나여야 한다, 여럿이면 고르지 않고 실패)를 작업 캘린더로 적고,
 * 키의 제품 공간(이미 만든 공간이 있으면 그것, 없으면 새로) 맨 위에 문서 "<이름>"과 .dna를 두어 작업 기록 묶음, 프로젝트 규칙 데이터베이스, 제보 데이터베이스, 프로젝트 메모리를 만든다(dna 저장소와 같은 모양).
 * 공간을 만들 수 없거나 dna 제안함에 낼 수 없는 키(공용 키 등)면 아무것도 만들지 않고 실패한다: 개인 문서로 조용히 비켜 가면 제품 공간 없이 세워진다(2026-11-05 한 소비 저장소)
 */
/** 설정 키가 만드는 프로젝트 키의 이름과 날수 */
export const repoKeyName = (name: string) => `${name} 원천 키`;
export const REPO_KEY_DAYS = 365;
export { DNA_SPACE, dnaPlacesAt, dnaPlacesOf, repoKeyGaps };
/** 새 프로젝트가 기대는 dna 집: dna 몫 자리와 dna 공간(키가 이 공간에 넣을 수 있어도 제안함에 낸다) */
export type DnaAt = { places: DnaPlaces; space: string };
/** 새 프로젝트가 서는 dna 집(조직 값 home, 그 원천 종류의 제안함 모습): 설정 키로 만드는 프로젝트 키와 새 집이 본다 */
const NEW_AT = (): DnaAt => ({ places: dnaPlacesOf(ORG.home.source?.kind as string | undefined), space: DNA_SPACE });
/**
 * 남의 규칙 읽기 판정(readerGaps)에 들지 않는 dna 몫의 문서(한 곳): 어느 프로젝트 키든 받을 수 있는 dna의 공용 자리라 "읽는 프로젝트" 칸과 견주지 않는다.
 * 제보함(넣기)·프로젝트 목록(읽기)·제품 표(어느 자리에서든 `dna products set`으로 고친다). 제품 표는 dna 저장소 .dna 아래라, 빼지 않으면 그 쓰기를 가진 키(조정)가
 * 늘 "칸에 없는 읽기"로 떠 자리 준비가 막힘으로 보였다(2026-11-13 전화 대화 c31a4ac1a93baab55221)
 * @intent principle:meta.one-source@3
 */
export const DNA_SHARED_DOCS: readonly string[] = [DNA_FEEDBACK_INBOX, DNA_PROJECT_LIST, DNA_PRODUCT_TABLE];
/**
 * init이 설정 키로 새 프로젝트를 세우나(순수): 선언이 없는 폴더에서 설정 키가 있으면 언제나.
 * 설정 키(setupKeyEnv: 원천 종류가 정한 환경 변수, 조립 지점이 넘긴다)는 새 프로젝트를 세울 때만 주는 키라, 있으면 그 뜻이 분명하다. 이미 도는 세션(예: dna 자리)의 원천 키·세션 설정은 그 세션의 프로젝트 것이라
 * 새 프로젝트에 이어받지 않는다: 이어받으면 새 공간 대신 세션의 프로젝트 키로 틀이 만들어진다(제보 17ce844a)
 * @intent rule:dna.one-click@3
 */
export const initsWithSetupKey = (hasConfig: boolean, env: Readonly<Record<string, string | undefined>>, setupKeyEnv: string): boolean => !hasConfig && !!env[setupKeyEnv];
/**
 * 쓰임새: 설정 키로 만든 프로젝트 키를 둔다. 받는 곳(KeySink)이 있으면 그곳에 넘기고 keyRef만 돌려준다(값은 파일에도 남지 않는다).
 * 받는 곳이 없으면 이 기기의 키 파일에 둔다(사람 기기의 길). 받는 곳이 못 받으면 키를 잃지 않게 키 파일에 두고 그 까닭을 함께 알린다:
 * 키는 이미 원천에 만들어져 있어, 버리면 아무도 쥐지 못한 키가 남는다(principle:data.no-loss)
 * @intent rule:dna.one-click@3 principle:data.no-loss@2 principle:data.fail-loudly@1
 */
export function holdRepoKey(sink: KeySink | null, toFile: (secret: string) => string, project: string, secret: string): { kind: "sink"; keyRef: string } | { kind: "file"; file: string; sinkError?: string } {
  if (!sink) return { kind: "file", file: toFile(secret) };
  const name = sinkNameOf(project);
  const r = name ? sink.put(name, secret) : { ok: false as const, error: `프로젝트 이름 "${project}"을 받는 곳의 이름 모양으로 바꿀 수 없어요` };
  return r.ok ? { kind: "sink", keyRef: r.keyRef } : { kind: "file", file: toFile(secret), sinkError: r.error };
}
/** 설정 키의 기본 이름(받는 쪽이 --name으로 바꾼다) */
export const SETUP_KEY_NAME = "dna 설정 키";
/**
 * 설정 키가 따로 고를 작업 캘린더(순수, setup-key): 준 것(--work)이 있으면 그것. 없으면 init이 새 프로젝트에 할 일 줄을 쓰게 할 때(mintRepoKey와 같은 tasks 기본값)만
 * 이 자리 선언의 작업 캘린더를 쓰고, 그것도 없으면 짐작하지 않고 실패한다. 할 일 줄을 쓰지 않으면 init이 새 키에 캘린더 쓰기를 주지 않으니 설정 키도 캘린더를 고르지 않는다
 * (작업 기록을 안 쓰는 조직이 --work 없이 돌린다, 조정 대화 fe13082b699a76347238 차례 11)
 * @intent rule:dna.one-click@3 principle:data.fail-loudly@1 principle:code.same-check@1
 */
export function setupKeyWork(given: string | undefined, declared: string | undefined, tasks: boolean = WORKLOG_TASKS_DEFAULT): { ok: true; work: string | undefined } | { ok: false; error: string } {
  if (given) return { ok: true, work: given };
  if (!tasks) return { ok: true, work: undefined };
  return declared ? { ok: true, work: declared } : { ok: false, error: "작업 캘린더를 몰라요: --work <캘린더 id>로 줘요. init이 새 프로젝트 키에 그 캘린더 쓰기를 줘서(할 일 줄), 설정 키가 그 캘린더 하나를 따로 골라야 해요" };
}
const DAY_MS = 86_400_000;
/**
 * 새 프로젝트 키의 날수(순수): REPO_KEY_DAYS, 설정 키가 끝나는 때가 있으면 그 안에 끝나는 온 날수까지. 기본 원천은 만드는 키보다 짧게 사는 새 키만 만든다(넘치면 key_scope).
 * 하루도 남지 않으면 null
 */
export function repoKeyDays(expiresAt: number | undefined, now: number): number | null {
  if (expiresAt === undefined) return REPO_KEY_DAYS;
  const left = Math.floor((expiresAt - now) / DAY_MS);
  return left >= 1 ? Math.min(REPO_KEY_DAYS, left) : null;
}
/**
 * 쓰임새: 설정 키(사람이 한 번 만들어 둔, 키를 만들 수 있는 넓은 키)로 프로젝트 몫의 새 키와 공간을 만든다. 사람 손이 프로젝트마다 키 만들기에서 설정 키 한 번으로 준다.
 * 새 키 권한은 프로젝트 키 모양 한 곳(domain/key-shape repoKeyOrder, check도 같은 권한과 견준다). 설정 키 안에 들지 않으면(원천 어댑터가 보는 view.mint.gaps) 만들지 않고 무엇을 켤지 알린다:
 * 모자란 설정 키로 만든 키는 만들어지더라도 새 공간에서 곧 멈춘다(2026-11-10 인프라 주인의 401)
 * @intent rule:dna.one-click@3 rule:dna.abstract-first@1
 */
export async function mintRepoKey(admin: SourceAdmin, name: string, now: number = Date.now(), tasks: boolean = WORKLOG_TASKS_DEFAULT, dna: DnaAt = NEW_AT()): Promise<{ ok: true; secret: string; space: { id: string; name: string } } | { ok: false; error: string }> {
  const st = await admin.standing();
  if (!st.ok) return st;
  const { work, mint, expiresAt, guide } = st.view;
  if (!mint || !admin.mintKey) return { ok: false, error: "키 자신의 권한을 읽지 못해 설정 키로 쓸 수 없어요" };
  // 작업 캘린더는 할 일 줄을 쓸 때만 바란다(worklog.tasks): 쓰지 않으면 새 키에 캘린더 쓰기를 주지 않는다
  if (tasks && work.length !== 1) return { ok: false, error: `설정 키에 작업 캘린더 하나를 따로 골라 항목·문서 쓰기로 둬요(지금 ${work.length}개): 새 프로젝트 키가 그 캘린더에 작업 기록을 써요` };
  const expiry = repoKeyDays(expiresAt, now);
  const order = repoKeyOrder(repoKeyName(name), name, expiry ?? REPO_KEY_DAYS, tasks ? work[0]!.id : undefined, dna.places);
  const gaps = mint.gaps(order);
  if (gaps.length) return { ok: false, error: `설정 키에 빠진 권한이 있어요: ${gaps.join(", ")}. ${mint.fix}에서 그 키에 켜고 다시 init해요` };
  if (expiry === null) return { ok: false, error: `설정 키가 하루 안에 끝나요: ${guide.renew} 그 키로 init해요` };
  const m = await admin.mintKey(order);
  return m.ok ? { ok: true, secret: m.secret, space: m.home } : m;
}

/**
 * 앞서 멈춘 init이 원천에 이미 만든 공간(space)·맨 위 문서(root)·.dna(home): 있으면 다시 만들지 않는다. onSpace·onMade는 새로 만든 때마다 곧바로 부른다(부르는 쪽이 자취에 적는다, use-cases/init-source).
 * 공간은 설정 키 없이 만든 것(키 없이 도는 원천, 공간을 만들 수 있는 사람 키)도 여기로 이어 받는다: 원천이 "이 키가 만든 공간"을 알려 주지 않는 종류(파일 원천)는 이것 없이는 다시 돌 때마다 공간을 하나 더 만든다
 * @intent rule:dna.one-click@3
 */
export type HomeResume = { space?: { id: string; name: string }; root?: string; home?: string; onMade?(k: "root" | "home", id: string): void; onSpace?(space: { id: string; name: string }): void };

export async function makeProjectHome(p: SourceAdmin, name: string, sourceAt: (home: string) => SourceStore, minted?: { space: { id: string; name: string } }, tasks: boolean = WORKLOG_TASKS_DEFAULT, resume: HomeResume = {}): Promise<{ ok: true; made: SourceMade } | { ok: false; error: string }> {
  const h = await makeHome(p, name, minted, tasks, NEW_AT(), resume);
  if (!h.ok) return h;
  // 이어 받은 .dna면 있는 부분을 읽고 빠진 것만 만든다(ensureParts가 여러 번 돌려도 같다)
  const parts = await ensureParts(sourceAt(h.home), name, !resume.home);
  if (!parts.ok) return parts;
  const { rules, context, spec, feedback, memory, worklog, changelog } = parts.refs as Record<RequiredPart, string>;
  return { ok: true, made: { ...(h.calendar ? { calendar: h.calendar } : {}), worklog: { id: worklog, name: `작업 기록 · ${name}` }, home: h.home, rules, context, spec, feedback, memory, changelog, space: h.space } };
}

/**
 * 쓰임새: 키의 제품 공간(이미 만든 공간이 있으면 그것, 없으면 새로) 맨 위에 문서 "<이름>"과 .dna를 둔다(부분은 아직 없다: ensureParts).
 * 키가 할 일·문서를 쓸 수 있는 캘린더(하나여야 한다, 여럿이면 고르지 않고 실패)를 작업 캘린더로 고른다.
 * 공간을 만들 수 없거나 dna 제안함에 낼 수 없는 키(공용 키 등)면 아무것도 만들지 않고 실패한다
 */
export async function makeHome(p: SourceAdmin, name: string, minted?: { space: { id: string; name: string } }, tasks: boolean = WORKLOG_TASKS_DEFAULT, dna: DnaAt = NEW_AT(), resume: HomeResume = {}): Promise<{ ok: true; calendar?: { id: string; name: string }; space: { id: string; name: string }; home: string } | { ok: false; error: string }> {
  const st = await p.standing();
  if (!st.ok) return st;
  const { work: writable, wide, home: h, adds } = st.view;
  if (tasks && writable.length !== 1) return { ok: false, error: writable.length ? `키가 쓸 수 있는 캘린더가 여럿이에요(${writable.map((c) => c.name).join(", ")}): 작업 캘린더 하나만 쓰기로 둔 키를 써요` : wide.length ? `키가 ${wide.join(", ")}에 쓰기를 받았지만 그 안의 어느 캘린더인지 키로는 알 수 없어요: 키 권한에서 작업 캘린더 하나를 따로 골라 항목·문서 쓰기로 둬요` : "키가 할 일·문서를 쓸 수 있는 캘린더가 없어요(작업 캘린더에 항목·문서 쓰기)" };
  // 작업 캘린더는 할 일 줄을 쓸 때만(worklog.tasks)
  const calendar = tasks ? { id: writable[0]!.id, name: writable[0]!.name } : undefined;
  // 설정 키가 만들어 준 키(그 키가 만든 공간), 또는 사람이 앱에서 공간을 먼저 만들고 그 공간 하나에 쓰기를 준 키: 공간 만들기 없이 그 공간에 세운다
  const given = minted?.space ?? resume.space ?? (!h.made && h.writable?.length === 1 ? h.writable[0] : undefined);
  const makeSpace = p.makeHome?.bind(p);
  if (!given && !h.made && !(h.can && makeSpace)) return { ok: false, error: `키가 제품 공간을 만들 수 없어요: ${st.view.guide.newKey} 그 키로 다시 init해요. 공용 키로는 공간 없이 개인 문서에 세워져요` };
  if (!adds.some((id) => id === dna.places.proposals || id === dna.space)) return { ok: false, error: `키가 ${PRODUCT} 제안함에 낼 수 없어요: 키 권한에서 DNA를 읽기·제안 쓰기로 둬요(전역 문서를 바꿀 것은 \`${DNA_CLI} propose\`로 내요). 고친 키로 다시 init해요` };
  let space: { id: string; name: string };
  if (given) space = given;
  else if (h.made) space = h.made;
  else {
    const made = await makeSpace!(name);
    if (!made.ok) return made;
    space = { id: made.id, name };
    resume.onSpace?.(space);
  }
  if (!resume.root) {
    const root = await p.addTop(space.id, name, `${name} 저장소의 문서 자리예요. ${PRODUCT} 몫(작업 기록·프로젝트 규칙)은 옆의 .dna 아래에 있어요.`);
    if (!root.ok) return root;
    resume.onMade?.("root", root.id);
  }
  // dna 몫(.dna): 공간 맨 위에 문서 자리와 나란히. 원천은 모두 이 아래에 둔다
  let home = resume.home;
  if (!home) {
    const made = await p.addTop(space.id, HOME_TITLE, HOME_BODY(name));
    if (!made.ok) return made;
    home = made.id;
    resume.onMade?.("home", home);
  }
  return { ok: true, ...(calendar ? { calendar } : {}), space, home };
}

/**
 * 원천의 필수 부분(규칙·맥락·스펙·제보·메모리·작업 기록, 구성도 14df4ee6 8절)과 의도 바뀐 기록: 새 프로젝트가 .dna 아래에 처음부터 갖는 것(한 곳).
 * 바뀐 기록은 intent add|edit가 쓰기 전에 요구한다: 만들지 않으면 세운 프로젝트가 의도를 하나도 넣지 못한다(rule:dna.one-click, review 2026-11-13).
 * 작업 기록도 .dna의 부분이다: 선언 파일에만 적으면 선언 없이 프로젝트 DB만 읽는 자리(저장소 없는 자리)의 지시 글에 작업 문서 자리가 실리지 않는다(제보 a560102a)
 */
export const REQUIRED_PARTS = ["rules", "context", "spec", "feedback", "memory", "worklog", "changelog"] as const satisfies readonly PartId[];
export type RequiredPart = (typeof REQUIRED_PARTS)[number];

/**
 * 쓰임새: .dna 아래에 필수 부분 가운데 없는 것만 원천 포트로 스키마대로 만든다(어디에 어떻게 두는지는 어댑터 몫). 여러 번 돌려도 같다:
 * 만들다 멈춘 프로젝트를 다시 부르면 빠진 부분만 채운다. fresh면 방금 만든 .dna라 있는 부분을 읽지 않는다
 * @intent rule:dna.one-click@3
 */
export async function ensureParts(source: SourceStore, name: string, fresh = false): Promise<{ ok: true; refs: Partial<Record<RequiredPart, string>>; added: RequiredPart[] } | { ok: false; error: string }> {
  const refs: Partial<Record<RequiredPart, string>> = {};
  if (!fresh) {
    const found = await source.parts();
    if (!found.ok) return found;
    for (const x of found.parts) if ((REQUIRED_PARTS as readonly string[]).includes(x.part) && !refs[x.part as RequiredPart]) refs[x.part as RequiredPart] = x.ref;
  }
  const added: RequiredPart[] = [];
  for (const part of REQUIRED_PARTS) {
    if (refs[part]) continue;
    const r = await enablePart(source, part, name);
    if (!r.ok) return r;
    refs[part] = r.ref;
    added.push(part);
  }
  return { ok: true, refs, added };
}
