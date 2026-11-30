/** 불변 실행 묶음의 파일 경계. 생성은 새 디렉터리만, 소비는 manifest와 모든 파일을 확인한 뒤.
 * OS 쓰기 차단·외부 실행 파일·부모 이동·수명은 실행 환경의 책임이다.
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { placeClashes, projectOfId, type ExecutionPlace, type SessionConfig } from "../../contracts/session-config";
import { executionRuntime, verifiedExecution, type ExecutionManifest } from "../domain/execution-runtime";
import { AGENT_FILE, type InstallHooksJson } from "../domain/agent-cli";
import { deviceDispatcherScript } from "../domain/device-dispatch";
import type { Change } from "../domain/edit";
import type { ExecutionBinding } from "../domain/facts";
import { checkSupplierFiles } from "./hook-suppliers";

const inside = (parent: string, child: string) => { const r = relative(parent, child); return !r || (!r.startsWith("../") && !isAbsolute(r)); };
const canonicalNew = (path: string) => join(realpathSync(dirname(resolve(path))), resolve(path).split("/").at(-1)!);
/** 입력은 조회 자료이며 권한이 아니다. 자기 선언은 바깥 입력으로 덮지 않는다. */
export function executionPlaces(session: SessionConfig, own: ExecutionPlace): ExecutionPlace[] {
  const e = session.hookExecution;
  if (e?.version !== 2) return [own];
  const here = { ...own, root: realpathSync(own.root) }, others = e.places.map((p) => ({ ...p, root: realpathSync(p.root) }));
  const seen = new Set<string>();
  for (const p of others) {
    if (seen.has(p.root)) fail("places의 중복 root: " + p.root);
    seen.add(p.root);
    if (p.root === here.root && stable(p) !== stable(here)) fail("places가 자기 선언과 달라요");
  }
  const places = [here, ...others.filter((p) => p.root !== here.root)];
  const clashes = placeClashes(places);
  for (const id of new Set(places.flatMap((p) => p.id ? [p.id] : []))) {
    const r = projectOfId({ kind: "ok", config: { projectId: id } }, places);
    if (r.kind === "bad") clashes.push(r.reason);
  }
  if (clashes.length) fail(clashes.join("; "));
  return places;
}
/** 최초 prepare에서만 상태 디렉터리를 독점한다. 실패한 시도도 재사용하지 않는다. */
export function executionState(session: SessionConfig, root: string, cli: string, versions: readonly number[], fresh: boolean): void {
  const b = executionBinding(session, root, cli, versions);
  if (b.version !== 2) return;
  if (fresh) {
    mkdirSync(b.stateDirectory, { mode: 0o700 });
    for (const p of ["source", "said", "tmp"]) mkdirSync(join(b.stateDirectory, p), { mode: 0o700 });
  }
  for (const p of [b.stateDirectory, ...["source", "said", "tmp"].map((p) => join(b.stateDirectory, p))]) if (realpathSync(p) !== p || !lstatSync(p).isDirectory()) fail("상태 경로가 바뀌었어요");
  process.env.TMPDIR = join(b.stateDirectory, "tmp");
}
const MANIFEST = "manifest.json";
const digest = (text: string) => createHash("sha256").update(text).digest("hex");
const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x);
const inputOf = (c: SessionConfig) => { const { name: _name, ...rest } = c; return rest; };
function fail(s: string): never { throw new Error("hookExecution: " + s); }
const localPath = (p: string) => !!p && !isAbsolute(p) && !p.split("/").some((x) => !x || x === "." || x === "..");
const regular = (base: string, path: string) => {
  if (!localPath(path)) fail("잘못된 묶음 경로: " + path);
  const file = join(base, path);
  if (realpathSync(file) !== file || !lstatSync(file).isFile()) fail("일반 파일이 아니거나 링크예요: " + path);
  return readFileSync(file, "utf8");
};
export function executionBinding(config: SessionConfig, root: string, cli: string, versions: readonly number[], own?: ExecutionPlace): ExecutionBinding {
  if (!versions.includes(config.hookExecution!.version)) fail("이 하네스는 요청한 실행 묶음 판을 지원하지 않아요");
  const e = config.hookExecution!;
  const place = realpathSync(root);
  if (!config.place || realpathSync(config.place) !== place) fail("place와 준비할 프로젝트가 달라요");
  // 부모는 이미 있어야 한다. 부모 별칭은 처음 한 번 풀고 실제 경로로 영수증을 낸다.
  const directory = canonicalNew(e.directory);
  const rel = relative(place, directory);
  if (!rel || (!rel.startsWith("../") && !isAbsolute(rel))) fail("실행 묶음은 worktree 밖에 두어요");
  if (e.version === 2) {
    const stateDirectory = canonicalNew(e.stateDirectory);
    if (inside(place, stateDirectory) || inside(stateDirectory, place) || inside(directory, stateDirectory) || inside(stateDirectory, directory)) fail("상태는 worktree·실행 묶음과 겹칠 수 없어요");
    return { version: 2, directory, place, cli: realpathSync(cli), stateDirectory, places: own ? executionPlaces(config, own) : [] };
  }
  return { directory, place, cli: realpathSync(cli) };
}
/** 먼저 디렉터리를 독점한다. 실패한 일부 묶음도 재사용하지 않는다(다음 시도는 새 이름). */
export function writeExecution(binding: ExecutionBinding, session: SessionConfig, files: readonly Change[], declared: string): void {
  mkdirSync(binding.directory, { mode: 0o700 });
  const all = [...files.filter((f) => f.kind !== "delete").map(({ path, text, executable }) => ({ path, text, executable })),
    { path: "dispatch.mjs", text: deviceDispatcherScript({ place: binding.place, entry: join(binding.directory, AGENT_FILE) }), executable: true },
    { path: "declared.json", text: declared, executable: false }];
  if (binding.version === 2) {
    for (const f of all) if (f.path.endsWith(".mjs")) {
      const prelude = "import " + JSON.stringify(pathToFileURL(join(binding.directory, "runtime.mjs")).href) + ";\n";
      const at = f.text.startsWith("#!") ? f.text.indexOf("\n") + 1 : 0;
      f.text = f.text.slice(0, at) + prelude + f.text.slice(at);
    }
    all.push({ path: "places.json", text: JSON.stringify(binding.places) + "\n", executable: false }, { path: "runtime.mjs", text: executionRuntime(binding, session), executable: false });
  }
  if (!all.some((f) => f.path === AGENT_FILE)) fail("이 선언은 훅 입구를 만들지 않아요");
  const seen = new Set<string>();
  for (const f of all) {
    if (!localPath(f.path) || seen.has(f.path) || f.path === MANIFEST) fail("중복되거나 잘못된 경로: " + f.path);
    seen.add(f.path);
    const to = join(binding.directory, f.path);
    mkdirSync(dirname(to), { recursive: true });
    if (realpathSync(dirname(to)) !== dirname(to)) fail("쓰기 도중 디렉터리가 링크로 바뀌었어요");
    writeFileSync(to, f.text, { flag: "wx", mode: f.executable ? 0o700 : 0o600 });
  }
  const body = { version: 1 as const, ...binding, input: digest(stable(inputOf(session))), files: all.map((f) => ({ path: f.path, sha256: digest(f.text), executable: f.executable })).sort((a, b) => a.path.localeCompare(b.path)) };
  writeFileSync(join(binding.directory, MANIFEST), JSON.stringify({ ...body, fingerprint: digest(stable(body)) }, null, 2) + "\n", { flag: "wx", mode: 0o600 });
}
export function readExecution(session: SessionConfig, root: string, versions: readonly number[]): ExecutionManifest {
  const requested = session.hookExecution!;
  if (!versions.includes(requested.version)) fail("이 하네스는 요청한 실행 묶음 판을 지원하지 않아요");
  const directory = realpathSync(requested.directory);
  if (lstatSync(requested.directory).isSymbolicLink()) fail("묶음은 링크일 수 없어요");
  const m: ExecutionManifest = JSON.parse(regular(directory, MANIFEST));
  if (!session.place || realpathSync(session.place) !== realpathSync(root)) fail("묶음과 세션 place가 달라요");
  let stateDirectory: string | undefined;
  if (requested.version === 2) {
    const b = executionBinding(session, root, m.cli, versions);
    if (b.version !== 2 || realpathSync(requested.stateDirectory) !== b.stateDirectory) fail("상태 경계가 준비한 것과 달라요");
    stateDirectory = b.stateDirectory;
    executionState(session, root, m.cli, versions, false);
  }
  verifiedExecution(m, { version: requested.version, directory, place: realpathSync(root), stateDirectory, input: digest(stable(inputOf(session))), entry: AGENT_FILE }, (p) => ({ text: regular(directory, p), executable: !!(lstatSync(join(directory, p)).mode & 0o111) }), digest, stable);
  return m;
}
/** 현재 worktree의 생성물·선언·원천을 읽지 않고 A의 검증한 입구를 설치한다. */
export function installExecution(session: SessionConfig, root: string, versions: readonly number[]): { status: number; result: InstallHooksJson; stderr: string } {
  const m = readExecution(session, root, versions);
  const supplierProblem = session.hookSuppliers && checkSupplierFiles(session.hookSuppliers);
  if (supplierProblem) fail(supplierProblem);
  const r = spawnSync(process.execPath, [join(m.directory, AGENT_FILE), "install-hooks", "--json"], { cwd: m.place, env: process.env, encoding: "utf8", maxBuffer: 1 << 24 });
  const line = r.stdout?.trim().split("\n").at(-1);
  const answer: InstallHooksJson = line ? JSON.parse(line) : { ok: false, why: r.error?.message ?? "훅 설치 영수증이 없어요" };
  if (r.status !== 0 || !answer.ok) return { status: r.status || 1, result: answer.ok ? { ok: false, why: "훅 설치가 실패했어요" } : answer, stderr: r.stderr ?? "" };
  // 설치 중에도 준비 묶음이 같았나 확인한다. 외부 실행 파일과 OS 봉인은 실행 환경이 확인한다.
  readExecution(session, root, versions);
  return { status: 0, stderr: r.stderr ?? "", result: { ...answer, hookExecution: { version: m.version, directory: m.directory, fingerprint: m.fingerprint, ...(m.version === 2 ? { stateDirectory: m.stateDirectory } : {}) }, sealed: [...answer.sealed, { path: m.directory, what: "불변 실행 묶음(추가·교체·삭제도 보호)" }, ...[MANIFEST, ...m.files.map((f) => f.path)].map((path) => ({ path: join(m.directory, path), what: "불변 실행 묶음 파일" }))] } };
}
