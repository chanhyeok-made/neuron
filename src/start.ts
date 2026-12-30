import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { NEURON_CLI } from "./contracts/cli-name";
import { DEVICE_DIRS } from "./contracts/device-home";
import { PLACE_MARKERS, placeFileOf } from "./contracts/place";
import { makeHome, UNSET_TOPICS } from "./home-new";

/**
 * start <이름> [--notion <쪽 주소>] [--at <폴더>] [--json]: 처음 쓰는 사람의 한 명령. 집(원천)·조직 값 파일·프로젝트를 차례로 세우고,
 * 세션 생성기에 넣을 값(조직 값 파일 경로·프로젝트 id)을 낸다. 따로 부르던 home new → 조직 값 파일 손으로 → init을 잇기만 하고 새 판정은 없다.
 * - 집과 조직 값은 <폴더>(기본 ~/.neuron/<이름>)에 둔다. 그 폴더에 org.json이 있으면 다시 세우지 않고 그 값을 쓴다(다시 불러도 같은 집).
 * - 원천은 파일(<폴더>/home)이 기본이고, --notion이면 그 Notion 쪽(키는 NEURON_NOTION_KEY, home new와 같은 길)이다.
 * - 프로젝트는 지금 폴더가 저장소(.git)이거나 이미 선 자리(실행기가 있음)면 거기, 아니면 <폴더>/work에 세운다(사람의 홈 같은 곳에 지시 글을 흩지 않게).
 * - 레지스트리: 받은 폴더(NEURON_PACKAGE_DIR)로 돌면 조직 값에 넣지 않고(그 폴더를 쓴다), 범위 있는 꾸러미(npx @<범위>/<제품>)로 돌면 공개 npm을 넣는다:
 *   넣지 않으면 세운 자리의 실행기가 NEURON_PACKAGE_DIR을 달라고 멈춘다(2026-12-07 npx로 세운 자리에서 확인).
 * 처음 쓰는 사람의 걸음이 길었다(조정 대화 b2c5c85992df56668426 차례 1): 받기·설치·집·조직 값 손으로·init을 따로 했다.
 * @intent rule:neuron.one-click@1 principle:data.fail-loudly@1
 */
export type StartArgs = { readonly name: string | undefined; readonly json: boolean; readonly notion: string | undefined; readonly at: string | undefined };

/** 명령 인자(["start",이름,…])에서 start의 값(값을 받는 옵션의 값은 낱말이 아니다) */
export function startArgsOf(argv: readonly string[]): StartArgs {
  const valued = new Set(["--notion", "--at", "--root"]);
  const val = (o: string) => { const i = argv.indexOf(o); return i < 0 ? undefined : argv[i + 1]; };
  const words = argv.filter((a, j) => !a.startsWith("--") && !valued.has(argv[j - 1] ?? ""));
  return { name: words[1], json: argv.includes("--json"), notion: val("--notion"), at: val("--at") };
}

/** 이름(순수): 조직·프로젝트 이름이 되고 폴더 이름이 된다 */
export const startNameOk = (name: string): boolean => /^[a-z0-9][a-z0-9-]{0,39}$/.test(name);

/** 기본 폴더(홈/.neuron/<이름>)가 기기 파일의 폴더와 겹치는 이름인가(순수): keys면 키 폴더가, source면 걷는 사본 자리가 된다. --at을 주면 겹치지 않는다 */
export const startNameTaken = (name: string, at: string | undefined): boolean => at === undefined && DEVICE_DIRS.includes(name);

/** 지금 폴더에 프로젝트를 세우나(순수): 저장소거나 이미 선 자리. 폴더 .neuron만으로는 자리가 아니다: 사람의 홈에도 기기 자리 홈/.neuron이 있다 */
export const startsHere = (cwd: string, exists: (path: string) => boolean): boolean => exists(join(cwd, ".git")) || placeFileOf(cwd, PLACE_MARKERS, exists) !== null;

/** 조직 값에 넣을 레지스트리(순수): 받은 폴더로 돌면 없음, 범위 있는 꾸러미 이름이면 공개 npm */
export function startRegistryOf(packageName: string, packageDir: string | undefined): Record<string, string> | undefined {
  const scope = /^(@[a-z0-9][a-z0-9._-]*)\//.exec(packageName)?.[1];
  if (packageDir || !scope) return undefined;
  return { scope, url: "https://registry.npmjs.org/", downloadHost: "registry.npmjs.org", tokenEnv: "NEURON_NPM_TOKEN", readVault: "none" };
}

/**
 * start --json이 내는 한 줄(순수). 이 칸 이름(org·source.origin·project.id·package·registry)은 이 줄을 붙여 넣어 칸을 채우는 쪽의 계약이라 바꾸지 않는다:
 * 바꿀 일이 생기면 그 쪽 주인에게 먼저 묻는다(대화 65056c10a30020f00014 차례 10). package·registry는 npx로 돌 때만 있다.
 */
export function startAnswerOf(orgFile: string, source: unknown, project: { dir: string; id: string }, pkg: string, registryUrl: string | undefined): Record<string, unknown> {
  return { ok: true, org: orgFile, source, project, ...(registryUrl ? { package: pkg, registry: registryUrl } : {}) };
}

/** 프로젝트를 세울 폴더(순수 판정에 쓰는 사실만 받는다) */
export const startProjectDir = (cwd: string, isPlace: boolean, home: string): string => (isPlace ? cwd : join(home, "work"));

export async function runStart(args: StartArgs): Promise<never> {
  const { name, json } = args;
  const stop = (error: string): never => { writeSync(2, `${json ? JSON.stringify({ ok: false, error }) : error}\n`); process.exit(1); };
  const usage = `쓰는 법: neuron start <이름> [--notion <Notion 쪽 주소>] [--at <폴더>] [--json](세운 저장소에서는 ${NEURON_CLI} start …)`;
  if (!name) return stop(usage);
  if (!startNameOk(name)) return stop(`이름은 영문 소문자·숫자·-로 40자까지 써요(받은 것 "${name}"). ${usage}`);
  if (startNameTaken(name, args.at)) return stop(`"${name}"은 neuron이 이 기기에서 쓰는 폴더 이름(${DEVICE_DIRS.join("·")})이에요: 다른 이름을 쓰거나 --at으로 다른 폴더를 줘요`);
  const dir = resolve(args.at ?? join(homedir(), ".neuron", name));
  const orgFile = join(dir, "org.json");
  const said: string[] = [];
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { name: string };
  const registry = startRegistryOf(pkg.name, process.env.NEURON_PACKAGE_DIR);
  let source: unknown;
  if (existsSync(orgFile)) {
    let org: { name?: unknown; home?: { source?: unknown } };
    try { org = JSON.parse(readFileSync(orgFile, "utf8")); } catch (e) { return stop(`${orgFile}을 읽지 못했어요(${(e as Error).message}): 고치거나 그 파일을 치우고 다시 불러요`); }
    if (org.name !== name) return stop(`${orgFile}은 다른 조직(${String(org.name)})이에요: --at으로 다른 폴더를 줘요`);
    source = org.home?.source;
    said.push(`이미 세운 집을 써요(${orgFile})`);
  } else {
    const decl = args.notion ? { kind: "notion", origin: args.notion } : { kind: "file", origin: join(dir, "home") };
    mkdirSync(dir, { recursive: true });
    const r = await makeHome(name, decl, { home: null, topics: UNSET_TOPICS });
    if (!r.ok) return stop(`집을 세우지 못했어요: ${r.error}`);
    const org = { name, people: { approver: "나", coordinator: "나" }, ...(registry ? { registry } : {}), home: r.home };
    writeFileSync(orgFile, `${JSON.stringify(org, null, 2)}\n`);
    source = decl;
    said.push(`집을 세웠어요(원천 ${decl.kind}: ${decl.origin})`);
  }
  const cwd = process.cwd();
  const projectDir = startProjectDir(cwd, startsHere(cwd, existsSync), dir);
  mkdirSync(projectDir, { recursive: true });
  // init은 같은 입구(process.argv[1])로 따로 띄운다: 조직 값을 이 실행 중에 바꾸지 않는다(문이 이미 열렸다)
  const init = spawnSync(process.execPath, [process.argv[1]!, "init"], { cwd: projectDir, env: { ...process.env, NEURON_ORG: orgFile }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const out = `${init.stdout ?? ""}${init.stderr ?? ""}`;
  if (init.status !== 0) return stop(`프로젝트를 세우지 못했어요(${projectDir}, init 끝 코드 ${init.status}):\n${out.trim()}\n집과 조직 값은 남았어요(${orgFile}): 고친 뒤 같은 명령을 다시 불러요`);
  const projectId = /프로젝트 id: ([^\s(]+)/.exec(out)?.[1];
  if (!projectId) return stop(`init은 끝났는데 프로젝트 id 줄이 없어요(${projectDir}):\n${out.trim()}`);
  const answer = startAnswerOf(orgFile, source, { dir: projectDir, id: projectId }, pkg.name, registry?.url);
  if (json) { writeSync(1, `${JSON.stringify(answer)}\n`); process.exit(0); }
  writeSync(1, [
    `neuron을 세웠어요: ${said.join(", ")}.`,
    `- 조직 값 파일: ${orgFile}`,
    `- 프로젝트 폴더: ${projectDir}`,
    `- 프로젝트 id: ${projectId}`,
    "",
    `확인: cd "${projectDir}" && node .neuron/agent.mjs boot (## 프로젝트 메모리로 시작하는 글이 나오면 이은 거예요). 그 폴더에서 Claude Code나 Codex를 열면 저절로 실려요.`,
    `세션 생성기에 이을 때는 조직 값 파일 경로와 프로젝트 id를 넣어요.`,
    "",
  ].join("\n"));
  process.exit(0);
}
