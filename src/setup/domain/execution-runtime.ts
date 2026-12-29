/** 판 2 묶음의 모든 입구가 공유하는 부트스트랩. 입력과 상태 위치만 고정하고 상태 내용은 해시하지 않는다.
 * @intent principle:code.one-implementation@1 principle:code.checked-at-boundary@1
 */
import type { ExecutionPlace, SessionConfig } from "../../contracts/session-config";
import type { ExecutionBinding } from "./facts";
import { AGENT_FILE } from "./agent-cli";
import { embedFunctions } from "./script";
export type ExecutionManifest = { version: 1 | 2; directory: string; place: string; cli: string; stateDirectory?: string; places?: readonly ExecutionPlace[]; input: string; files: { path: string; sha256: string; executable: boolean }[]; fingerprint: string };
/** 파일 어댑터와 생성한 입구가 같은 manifest 판정을 쓴다. I/O는 읽기 포트로만 받는다. */
export function verifiedExecution(value: unknown, expected: { version: number; directory: string; place: string; input: string; entry: string; stateDirectory?: string }, read: (path: string) => { text: string; executable: boolean }, hash: (s: string) => string, stable: (v: unknown) => string): ExecutionManifest {
  const fail = (): never => { throw new Error("hookExecution: 준비한 입력·경계·파일이 달라요"); };
  const m = value as ExecutionManifest;
  if (!m || ![1, 2].includes(m.version) || m.version !== expected.version || m.directory !== expected.directory || m.place !== expected.place || m.input !== expected.input || typeof m.cli !== "string" || !Array.isArray(m.files) || !m.files.length) fail();
  if (m.version === 2 && (m.stateDirectory !== expected.stateDirectory || !Array.isArray(m.places))) fail();
  const { fingerprint, ...body } = m;
  if (typeof fingerprint !== "string" || hash(stable(body)) !== fingerprint) fail();
  const seen = new Set<string>();
  for (const f of m.files) {
    if (!f || typeof f.path !== "string" || f.path.startsWith("/") || f.path.split("/").some((p) => !p || p === "." || p === "..") || seen.has(f.path) || typeof f.executable !== "boolean" || !/^[a-f0-9]{64}$/.test(f.sha256)) fail();
    seen.add(f.path);
    const got = read(f.path);
    if (hash(got.text) !== f.sha256 || (f.executable && !got.executable)) fail();
  }
  if (![expected.entry, "dispatch.mjs", "declared.json", ...(m.version === 2 ? ["places.json", "runtime.mjs"] : [])].every((p) => seen.has(p))) fail();
  if (m.version === 2 && stable(JSON.parse(read("places.json").text)) !== stable(m.places)) fail();
  return m;
}
export function executionRuntime(binding: ExecutionBinding, session: SessionConfig): string {
  const { name: _name, ...input } = session;
  return `const {readFileSync,lstatSync,realpathSync}=await import('node:fs');
const {join}=await import('node:path');
const {createHash}=await import('node:crypto');
const B=${JSON.stringify(binding)}, input=${JSON.stringify(input)};
const hash=(s)=>createHash("sha256").update(s).digest("hex");
const stable=(v)=>JSON.stringify(v,(_k,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
const fail=()=>{throw new Error("hookExecution: 준비한 실행 입력·상태 경계가 달라요")};
const regular=(p)=>{const f=join(B.directory,p);if(realpathSync(f)!==f||!lstatSync(f).isFile())fail();return readFileSync(f,"utf8")};
if(realpathSync(B.directory)!==B.directory)fail();
${embedFunctions([verifiedExecution])}
verifiedExecution(JSON.parse(regular("manifest.json")),{version:2,directory:B.directory,place:B.place,stateDirectory:B.stateDirectory,input:hash(stable(input)),entry:${JSON.stringify(AGENT_FILE)}},p=>({text:regular(p),executable:!!(lstatSync(join(B.directory,p)).mode&0o111)}),hash,stable);
for(const d of [B.stateDirectory,...["source","said","tmp"].map(p=>join(B.stateDirectory,p))])if(realpathSync(d)!==d||!lstatSync(d).isDirectory())fail();
if(realpathSync(input.hookExecution.stateDirectory)!==B.stateDirectory)fail();
globalThis["process"].env.NEURON_SESSION_CONFIG=JSON.stringify(input);
globalThis["process"].env.TMPDIR=join(B.stateDirectory,"tmp");
`;
}
