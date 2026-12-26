/**
 * 쓰임새: dna 맞추기(pull). CI·세션은 늘 최신 dna로 돌고(2026-11-09 결정), 이 일은 저장소에 커밋한 만든 파일을 최신 판의 글로 맞춘다:
 * 레지스트리의 최신 판 → package.json에 건 dna 꾸러미를 그 판으로(npm install) → 최신 판으로 apply·check → 바뀐 것이 있으면 PR.
 * 원천에서 고친 것이 모든 저장소에 퍼지는 길이다. @intent rule:dna.fix-generator@1
 * apply·check는 실행기(있는 자리 폴더의 것, 새 폴더부터)를 부른다: 실행기는 판을 고정하지 않으면 최신 판으로 띄운다. 본문에 손으로 쓴 옛 자리 길을 센 줄("옛 자리 길 N곳")도 싣는다.
 * 깔기 전에 옛 이름 선언을 지금 이름으로 옮기고(declaration-move), PR 본문에 손으로 쓴 옛 이름 쓰임을 센 줄("옛 이름 가져오기 N곳")을 싣는다
 */
import { installsOf, LOCK_RESYNC, needsLockResync, versionOf } from "../domain/update";
import { countOldUses, moveDeclaration, oldUsesArgs, oldUsesLine } from "../domain/declaration-move";
import { DECLARATION_IMPORT, LAUNCHER_FILE } from "../domain/pin";
import { oldPlaceArgs, oldPlaceLine } from "../domain/place-move";
import { MADE_FILE } from "../../contracts/made-files";
import type { UpdatePorts } from "../ports";
import { DNA_CLI } from "../../contracts/cli";
import { PLACE_MARKERS, readPlaced } from "../../contracts/place";
import { PRODUCT } from "../../contracts/dna-package";

export type UpdateResult = {
  ok: boolean;
  /** 저장소 파일이 바뀌었나(PR을 열 일) */
  changed: boolean;
  to?: string;
  /** 사람에게 보일 짧은 제목과 본문(Markdown). 본문은 PR 본문 상한(BODY_LIMIT) 안으로 출력을 줄인 것 */
  title: string;
  body: string;
  /** 줄이지 않은 본문: 실행 기록에 찍는다(본문이 줄었을 때 전체를 보는 곳) */
  log: string;
};

/**
 * PR 본문 상한. GitHub는 65536자를 넘는 본문으로 PR을 열지 않는다(2026-11-14 한 소비 저장소: apply·check 출력이 길어 PR 열기가 5번 실패).
 * 글자 수(UTF-16 단위)로 재 GitHub의 셈보다 작게 나오지 않게 하고, 여유를 둔다
 */
export const BODY_LIMIT = 60000;

const fence = (s: string) => `\`\`\`\n${s}\n\`\`\``;

/** 출력 하나를 max자 안으로: 앞과 끝을 줄 단위로 남기고, 가운데를 줄였다고 적는다 */
export function clip(out: string, max: number): string {
  const s = out.trim() || "(출력 없음)";
  if (s.length <= max) return s;
  const note = (n: number) => `… 가운데 ${n}줄을 줄였어요(PR 본문 상한). 전체는 이 워크플로 실행 기록의 "${PRODUCT} 새 판 받기" 단계에 있어요 …`;
  const half = Math.max(0, Math.floor((max - note(s.split("\n").length).length - 2) / 2));
  // 줄 가운데서 자르지 않게 앞은 마지막 줄바꿈까지, 끝은 첫 줄바꿈부터(한 줄이 너무 길면 글자로)
  const front = s.slice(0, half), back = s.slice(s.length - half);
  const head = front.includes("\n") ? front.slice(0, front.lastIndexOf("\n")) : front;
  const tail = back.includes("\n") ? back.slice(back.indexOf("\n") + 1) : back;
  const dropped = s.split("\n").length - (head ? head.split("\n").length : 0) - (tail ? tail.split("\n").length : 0);
  return [head, note(Math.max(0, dropped)), tail].filter(Boolean).join("\n");
}

/** 본문 틀(글)과 출력들을 상한 안으로 합친다: 틀은 그대로, 짧은 출력은 그대로, 남은 몫을 긴 출력끼리 똑같이 나눈다 */
export function fitBody(parts: readonly (string | { out: string })[], limit = BODY_LIMIT): { body: string; log: string } {
  const outs = parts.filter((x): x is { out: string } => typeof x !== "string").map((x) => x.out.trim() || "(출력 없음)");
  const full = (texts: readonly string[]) => { let k = 0; return parts.map((x) => (typeof x === "string" ? x : fence(texts[k++] ?? ""))).join("\n"); };
  const log = full(outs);
  if (log.length <= limit) return { body: log, log };
  let room = limit - full(outs.map(() => "")).length;
  const caps = outs.map(() => 0);
  const order = outs.map((o, k) => [o.length, k] as const).sort((a, b) => a[0] - b[0]);
  order.forEach(([len, k], n) => { const share = Math.floor(Math.max(0, room) / (order.length - n)); caps[k] = Math.min(len, share); room -= caps[k] ?? 0; });
  return { body: full(outs.map((o, k) => clip(o, caps[k] ?? 0))), log };
}

/** 최신 판의 dna로 명령 하나: 있는 실행기로(새 자리 폴더부터). 옮기기 전 저장소엔 옛 폴더의 실행기만 있고, apply가 새 길을 세운 뒤 check는 새 길로 돈다 */
const dna = (p: UpdatePorts, command: string) => p.shell.run("node", [PLACE_MARKERS.find((f) => p.files.read(f) !== null) ?? LAUNCHER_FILE, command]);

/** 실패: 출력 하나를 본문으로 */
const failed = (r: Omit<UpdateResult, "body" | "log">, out: string): UpdateResult => ({ ...r, ...fitBody([{ out }]) });

/** 판 태그 목록에서 가장 새 판(미리보기 태그는 보지 않는다) */
export function latestTag(tags: readonly string[]): string | null {
  const vs = tags.map((t) => [t, versionOf(t)] as const).filter((x): x is readonly [string, readonly [number, number, number]] => !!x[1]);
  return vs.sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1] || b[1][2] - a[1][2])[0]?.[0] ?? null;
}

/** 손으로 쓴 옛 쓰임(옛 이름·옛 자리 길)을 센 줄(셀 옛 것이 없으면 null): dna가 만든 파일(만든 파일 목록)은 다음 apply가 고치니 빼고 센다 */
async function oldUses(p: UpdatePorts, argsOf: (made: readonly string[]) => string[] | null, lineOf: typeof oldUsesLine): Promise<string | null> {
  let made: string[] = [];
  try { made = (JSON.parse(readPlaced(MADE_FILE, (x) => p.files.read(x)) ?? "{}") as { paths?: string[] }).paths ?? []; } catch { made = []; }
  const args = argsOf(made);
  if (!args) return null;
  const r = await p.shell.run("git", args);
  // git grep은 찾은 것이 없으면 1로 끝난다(출력 없음): 0곳. 셸은 출력 없는 실패에 실패 글을 out으로 주니 끝남 코드로 가른다(2 이상은 정말 실패)
  if (r.code === 1) return lineOf({ total: 0, files: [] });
  const counted = r.ok ? countOldUses(r.out) : null;
  return lineOf(counted, counted ? undefined : r.out.trim().split("\n").slice(-1)[0]);
}

/**
 * 저장소에 심긴 예약 워크플로(update --out)의 답: 새 판 PR을 열지 않는다. 그 워크플로는 changed가 true일 때만 PR을 여니, 최신 판의 이 답 하나로 모든 저장소에서 멈춘다.
 * CI·세션은 늘 최신 판으로 돌고 옛 판이 만든 파일은 알리기만 하니(terraform의 byOlder), 만든 파일을 판마다 맞추는 PR은 그 저장소의 CI만 태웠다
 * (사람 결정 2026-12-26: 지금 모두 멈춘다, 대화 541f668c652b1c260997 차례 3). 만든 파일을 맞출 일이 있으면 손으로 update(--out 없이)를 돌려 그 저장소가 스스로 올린다
 */
export const UPDATE_PRS_STOPPED: UpdateResult = {
  ok: true, changed: false, body: "", log: "",
  title: `새 판 PR은 더 열지 않아요. 만든 파일을 맞출 일이 있으면 ${DNA_CLI} update를 손으로 돌려요`,
};

export async function updateDna(p: UpdatePorts): Promise<UpdateResult> {
  const tags = await p.releases.tags();
  if (!tags.ok) return { ok: false, changed: false, title: tags.error, body: "", log: "" };
  const to = latestTag(tags.tags);
  if (!to) return { ok: false, changed: false, title: `${PRODUCT} 판 태그를 찾지 못했어요`, body: "", log: "" };
  // 선언을 지금 이름으로: 새 판의 dna가 선언을 지금 이름으로 먼저 찾고, 가져오기 이름은 package.json에 더할 이름과 같다(installsOf)
  const move = moveDeclaration((f) => p.files.read(f));
  if (move.kind === "conflict") return failed({ ok: false, changed: false, to, title: "선언을 지금 이름으로 옮기지 못했어요" }, move.error);
  if (move.kind === "write") { p.files.write(move.to, move.text); if (move.from !== move.to) p.files.remove(move.from); }
  // 레지스트리 토큰이 있는 환경이라 설치 스크립트는 돌리지 않는다(dna는 설치 스크립트가 없고, 다른 꾸러미의 스크립트는 CI가 토큰 없이 미리 돌렸다)
  // 판은 레지스트리를 새로 읽어 골랐으니(npm view) 깔 때도 새로 읽는다(--prefer-online): 앞서 npm ci가 캐시에 둔 꾸러미 목록에는 방금 나온 판이 없어
  // 고른 판을 "없다"고 했다(2026-11-18 15:48Z 한 소비 저장소 dna@0.362.0, 0.361.0 깨움으로 돌던 새 판 받기가 그사이 나온 판을 골랐다)
  const installs = installsOf(p.files.read("package.json"), to);
  for (const args of installs) {
    const install = await p.shell.run("npm", ["install", ...args, "--prefer-online", "--ignore-scripts", "--no-audit", "--no-fund"]);
    if (!install.ok) return failed({ ok: false, changed: true, to, title: `dna ${to}를 깔지 못했어요` }, install.out);
  }
  if (needsLockResync(installs)) {
    const lock = await p.shell.run("npm", LOCK_RESYNC);
    if (!lock.ok) return failed({ ok: false, changed: true, to, title: `dna ${to}를 깐 뒤 lock을 package.json에 맞추지 못했어요` }, lock.out);
  }
  const apply = await dna(p, "apply");
  if (!apply.ok) {
    // 선언을 옮긴 뒤 멈췄으면 손으로 쓴 옛 선언 가져오기가 먼저 의심이다: 센 줄을 실패 글 맨 앞에 싣는다(그 줄은 PR 본문에만 실려 PR 전에 죽으면 안 보였다)
    const moved = move.kind === "write" && move.from !== move.to ? await oldUses(p, oldUsesArgs, oldUsesLine) : null;
    const title = `dna ${to}로 다시 세우지 못했어요`;
    if (!moved || move.kind !== "write") return failed({ ok: false, changed: false, to, title }, apply.out);
    return { ok: false, changed: false, to, title, ...fitBody([`선언을 ${move.from}에서 ${move.to}로 옮긴 뒤 apply가 멈췄어요. 손으로 쓴 옛 선언 가져오기가 남았으면 지금 이름으로 고쳐요.`, "", moved, "", "## apply", { out: apply.out }]) };
  }
  const status = await p.shell.run("git", ["status", "--porcelain"]);
  if (!status.ok) return failed({ ok: false, changed: false, to, title: "바뀐 파일을 보지 못했어요" }, status.out);
  if (!status.out.trim()) return { ok: true, changed: false, to, title: `dna ${to}와 맞아요`, body: "", log: "" };
  const check = await dna(p, "check");
  const old = await oldUses(p, oldUsesArgs, oldUsesLine);
  const oldPlace = await oldUses(p, oldPlaceArgs, oldPlaceLine);
  const text = fitBody([
    `dna ${to}(최신 판)로 만든 파일과 원천(의도 문서·훅 묶음)을 다시 세웠어요.`,
    ...(move.kind === "write" ? ["", `${move.from === move.to ? `선언(${move.to})의 가져오기를 \`${DECLARATION_IMPORT}\`로 고쳤어요.` : `선언을 ${move.from}에서 ${move.to}로 옮기고 가져오기를 \`${DECLARATION_IMPORT}\`로 고쳤어요.`}${move.rewrites.length ? ` 고친 가져오기: ${move.rewrites.map((r) => `\`${r}\``).join(", ")}(남의 꾸러미가 바뀌었으면 되돌려요)` : ""}`] : []),
    ...(old ? ["", old] : []),
    ...(oldPlace ? ["", oldPlace] : []),
    "",
    "## apply",
    { out: apply.out },
    "",
    `## check ${check.ok ? "맞아요" : "어긋났어요: 합치기 전에 고쳐요"}`,
    { out: check.out },
    "",
    "만든 파일은 손으로 고치지 않아요. 어긋난 곳은 선언이나 원천 문서를 고치고 `" + DNA_CLI + " apply`해요.",
  ]);
  return { ok: true, changed: true, to, title: `dna ${to}로 맞추기`, ...text };
}
