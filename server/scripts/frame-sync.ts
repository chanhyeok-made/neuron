/**
 * 틀 묶음 맞추기(공개 묶음 3, 옛 길 걷기 조건을 채우는 장치): 이 저장소 main의 사본 폴더(intents/·skills/) 파일을 swdid 조직의 파일 항목으로 맞추고,
 * 틀 묶음(frame)의 최신 판이 지금 항목과 다르면 새 판을 낸다. 손으로 PUT하던 일(대화 63f5be317c5ed412f6fe 차례 328~329)을 장치로 바꾼다.
 *
 *   NEURON_FRAME_SYNC_KEY=… npx tsx server/scripts/frame-sync.ts [--dry] [--key-env NEURON_FRAME_SYNC_KEY]
 *   (주소 NEURON_SERVICE_URL은 꼭 줘요: 이 스크립트는 공개 트리에도 있어 조직 값을 고르지 않는다. 우리 CI는 조직 값 neuron.url에서 넣는다)
 *
 * - 꾸러미가 정본인 훅 항목(판정·승인 바람)도 여기서 맞춘다: 자리마다 시작 때 들이던 것을 main 한 곳으로 옮겼다(2026-12-26, 전화 대화 0f024e86a9ba5cb03b59).
 * - 여러 번 돌려도 같다: 글·경로가 같은 항목은 쓰지 않고, 틀 묶음은 최신 판의 (id, rev)가 지금과 다를 때만 낸다.
 * - main에서 지워진 파일의 항목은 지우지 않고 종류를 file-retired로 바꿔 남긴다(그리기 파일에서 빠지고, 글은 잃지 않는다. 다시 생기면 file로 돌아온다).
 * - 틀 묶음에 넣지 않는 것(FRAME_LEAVES_OUT)은 조정 결정 그대로다(대화 63f5be317c5ed412f6fe 차례 311: 우리 조직·제품 값이 든 파일과 remotion 스킬).
 * - 입력이 바뀐 합치기와 하루 한 번 돌고(.github/workflows/frame-sync.yml·daily.yml), 글은 지문으로만 견주고(걷을 항목의 글만 받는다) 묶음도 (id, rev)만 받는다: 모두 받으면 바뀐 것이 없어도 한 번에 약 5.3MB였다(2026-12-28).
 * - 경로를 id로 바꿀 수 없거나 두 경로가 한 id가 되면 짐작하지 않고 멈춘다.
 * @intent principle:code.side-by-side@1 principle:data.fail-loudly@1 principle:data.no-loss@1 principle:meta.check-over-memory@1 principle:code.pure-largest@1
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { COPIES_DIRS } from "../../src/contracts/org-shape";
import { HOOK_KIND } from "../../src/setup/domain/hook-items";
import { newHookItems } from "../../src/setup/domain/hook-rows";
import type { ItemOut } from "../../src/setup/domain/neuron-rows";
import { FILE_KIND } from "../src/bundle";
import { ID } from "../src/shapes";

/** main에서 지워진 파일의 항목 종류: 그리기 파일(FILE_KIND)에서 빠지고 글은 남는다 */
export const RETIRED_KIND = "file-retired";
/** 틀 묶음 id */
export const FRAME_BUNDLE = "frame";
/** 틀 묶음에 넣지 않는 사본 파일(조정 결정, 대화 63f5be317c5ed412f6fe 차례 311): 우리 조직·제품 값이 든 것, 그리고 remotion 스킬 */
const LEAVES_OUT = new Set(["intents/products.json", "intents/products.md", "intents/rules-org.md", "skills/candidates.json", "skills/shelf.json"]);
export const inFrame = (path: string): boolean => !LEAVES_OUT.has(path) && !path.startsWith("skills/remotion-");

/** 사본 파일 경로 → 항목 id(`file:` + 소문자 경로, `/`는 `:`, `_`는 `-`). 모양에 안 맞으면 null */
export function fileItemId(path: string): string | null {
  const id = `file:${path.toLowerCase().replace(/_/g, "-").replace(/\//g, ":")}`;
  return ID.test(id) ? id : null;
}

export type RepoFile = { path: string; text: string };
/** 지금 항목의 색인 줄(GET /v1/index?print=1): print는 글(body.text)의 md5 */
export type FileItem = { id: string; kind: string; line: string; print: string | null; rev: number };
export const printOf = (text: string): string => createHash("md5").update(text, "utf8").digest("hex");
export type Put = { id: string; kind: string; line: string; body: { path: string; text: string } };
export type SyncPlan = { puts: Put[]; /** 걷을 항목 id */ retires: string[]; same: number; frame: string[] };

/**
 * 순수: 저장소 파일과 지금 항목(file·file-retired)으로 쓸 것을 정한다. frame은 맞춘 뒤 틀 묶음에 담을 id(정렬).
 * 막힘(경로가 id가 안 됨·두 경로가 한 id)은 던진다
 */
export function planSync(files: readonly RepoFile[], items: readonly FileItem[]): SyncPlan {
  const byId = new Map(items.map((i) => [i.id, i])), seen = new Map<string, string>();
  const puts: Put[] = [], frame: string[] = [];
  let same = 0;
  for (const f of files) {
    const id = fileItemId(f.path);
    if (!id) throw new Error(`${f.path}: 항목 id로 바꿀 수 없어요(모양 ${ID})`);
    if (seen.has(id)) throw new Error(`${seen.get(id)}와 ${f.path}가 같은 항목 id(${id})가 돼요`);
    seen.set(id, f.path);
    if (inFrame(f.path)) frame.push(id);
    const now = byId.get(id);
    if (now && now.kind === FILE_KIND && now.line === f.path && now.print === printOf(f.text)) { same++; continue; }
    puts.push({ id, kind: FILE_KIND, line: f.path, body: { path: f.path, text: f.text } });
  }
  const retires = items.filter((i) => i.kind === FILE_KIND && !seen.has(i.id)).map((i) => i.id);
  return { puts, retires, same, frame: frame.sort() };
}

type StoredFile = { id: string; line: string; body: Record<string, unknown> };
/** 순수: 걷는 항목. 글은 그대로 남긴다 */
export const retiredOf = (i: StoredFile): Put => ({ id: i.id, kind: RETIRED_KIND, line: i.line, body: { path: String(i.body.path ?? i.line), text: String(i.body.text ?? "") } });

/** 순수: 틀 묶음 최신 판이 지금 항목과 같은가(같은 id 집합, 같은 rev) */
export function frameCurrent(latest: readonly { id: string; rev: number }[] | null, want: readonly string[], revs: ReadonlyMap<string, number>): boolean {
  if (!latest || latest.length !== want.length) return false;
  const got = new Map(latest.map((i) => [i.id, i.rev]));
  return want.every((id) => got.get(id) === revs.get(id));
}

/** 저장소의 사본 파일(git이 아는 것만) */
function repoFiles(): RepoFile[] {
  const paths = execFileSync("git", ["ls-files", "-z", ...COPIES_DIRS], { encoding: "utf8" }).split("\0").filter(Boolean).sort();
  return paths.map((path) => ({ path, text: readFileSync(path, "utf8") }));
}

async function main(args: string[]): Promise<number> {
  const k = args.indexOf("--key-env"), keyEnv = k >= 0 ? args[k + 1]! : "NEURON_FRAME_SYNC_KEY", dry = args.includes("--dry");
  const url = process.env.NEURON_SERVICE_URL?.replace(/\/$/, ""), key = process.env[keyEnv];
  if (!url) throw new Error("NEURON_SERVICE_URL이 없어요");
  if (!key) throw new Error(`${keyEnv}가 없어요`);
  const auth = { authorization: `Bearer ${key}` };
  const call = async (method: string, path: string, body?: unknown): Promise<unknown> => {
    const r = await fetch(`${url}${path}`, { method, headers: { ...auth, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!r.ok) throw new Error(`${method} ${path} ${r.status}: ${await r.text()}`);
    return r.json();
  };
  const commit = execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { encoding: "utf8" }).trim();
  const indexOf = async (kind: string) => ((await call("GET", `/v1/index?kind=${kind}&print=1`)) as { lines: FileItem[] }).lines;
  const items = [...(await indexOf(FILE_KIND)), ...(await indexOf(RETIRED_KIND))];
  // 지문을 모르는 옛 서버면 모두 다르다고 짐작해 다 쓰지 않고 멈춘다
  if (items.some((i) => i.print === undefined)) throw new Error("서버가 글 지문(print)을 주지 않아요: 이 스크립트보다 옛 판이에요");
  const plan = planSync(repoFiles(), items);
  console.log(`항목: 같음 ${plan.same}, 쓸 것 ${plan.puts.length}, 걷을 것(file-retired) ${plan.retires.length}, 틀 묶음 ${plan.frame.length}개`);
  for (const p of plan.puts) console.log(`- 씀 ${p.line}`);
  for (const id of plan.retires) console.log(`- 걷음 ${id}`);
  const hooks = newHookItems(((await call("GET", `/v1/items?kind=${HOOK_KIND}`)) as { items: ItemOut[] }).items);
  for (const h of hooks) console.log(`- 훅 항목 씀 ${h.id}`);
  if (dry) return 0;
  for (const h of hooks) await call("PUT", `/v1/items/${encodeURIComponent(h.id)}`, { kind: h.kind, line: h.line, body: h.body, why: `꾸러미 훅 항목 맞추기(main ${commit})` });
  const revs = new Map(items.map((i) => [i.id, i.rev]));
  const retires: Put[] = [];
  for (const id of plan.retires) retires.push(retiredOf(((await call("GET", `/v1/items/${encodeURIComponent(id)}`)) as { item: StoredFile }).item));
  for (const p of [...plan.puts, ...retires]) {
    const got = (await call("PUT", `/v1/items/${encodeURIComponent(p.id)}`, { kind: p.kind, line: p.line, body: p.body, why: `틀 묶음 맞추기(main ${commit})` })) as { item: { rev: number } };
    revs.set(p.id, got.item.rev);
  }
  const bundles = (await call("GET", "/v1/bundles")) as { bundles: { id: string; versions: { version: number }[] }[] };
  const v = bundles.bundles.find((b) => b.id === FRAME_BUNDLE)?.versions[0]?.version;
  const latest = v ? ((await call("GET", `/v1/bundles/${FRAME_BUNDLE}/${v}?heads=1`)) as { items: { id: string; rev: number }[] }).items : null;
  if (frameCurrent(latest, plan.frame, revs)) { console.log(`틀 묶음 판 ${v}이 지금 항목과 같아 내지 않아요`); return 0; }
  const out = (await call("POST", `/v1/bundles/${FRAME_BUNDLE}/publish`, { ids: plan.frame, note: `main ${commit}` })) as { version?: number; count?: number };
  console.log(`틀 묶음 판 ${out.version}을 냈어요(${out.count}개)`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e: unknown) => {
    console.error(`frame-sync: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(2);
  });
}
