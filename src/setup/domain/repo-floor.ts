/**
 * 저장소의 검사 바닥 가르기(순수, neuron repos): 선언 글이나 floor.json 글 → 있음·없음·모름, 그리고 사람이 읽는 표.
 * 읽기(어느 저장소의 어느 파일)는 쓰임새(use-cases/repos)가 하고, 여기는 받은 글만 가른다.
 * 부탁: 조정 전화 대화 baf58cc13ed2699fddc3 차례 1(2026-11-21)
 * @intent principle:meta.check-over-memory@2 principle:data.fail-loudly@1 principle:code.pure-largest@1
 */
import { DECLARATION_FILES } from "../../contracts/declaration";
import { FLOOR_FILE } from "../../floor/contract";
import { declaredKeys } from "./declaration-keys";
import { PRODUCT } from "../../contracts/neuron-package";

/** neuron을 쓰지 않는 저장소의 검사 바닥 선언(이름의 정본은 검사 바닥 계약) */
export const FLOOR_JSON = FLOOR_FILE;

/**
 * 저장소 하나의 검사 바닥: declared 선언에 있음(checks: 검사 id들, 글로 못 따라가면 null과 까닭) · missing 선언은 있는데 floor 칸이 없음 ·
 * no-declaration neuron 선언 파일도 floor.json도 뿌리에 없음 · unknown 선언 글로 가를 수 없음 · unread 저장소나 파일을 못 읽음
 */
export type RepoFloor =
  | { kind: "declared"; file: string; checks: string[] | null; why?: string }
  | { kind: "missing"; file: string }
  | { kind: "no-declaration" }
  | { kind: "unknown"; file: string; why: string }
  | { kind: "unread"; error: string };
export type RepoRow = { project: string; repo: string; floor: RepoFloor };
export type ReposView = { repos: RepoRow[]; /** 저장소 칸이 빈 프로젝트(검사 바닥은 저장소에 두니 표에 들지 않는다) */ noRepo: string[] };

/** 선언 글 하나 → 검사 바닥(순수) */
export function floorOfDeclaration(file: string, text: string): RepoFloor {
  const top = declaredKeys(text, []);
  if (top.kind === "unknown") return { kind: "unknown", file, why: top.why };
  if (top.kind === "absent" || !top.keys.includes("floor")) return { kind: "missing", file };
  const checks = declaredKeys(text, ["floor", "checks"]);
  return checks.kind === "keys" ? { kind: "declared", file, checks: checks.keys } : { kind: "declared", file, checks: null, why: checks.kind === "unknown" ? checks.why : "floor.checks가 없어요" };
}

/** floor.json 글 → 검사 바닥(순수). JSON이 아니면 모른다 */
export function floorOfJson(text: string): RepoFloor {
  try {
    const checks = (JSON.parse(text) as { checks?: unknown }).checks;
    return { kind: "declared", file: FLOOR_JSON, checks: checks && typeof checks === "object" ? Object.keys(checks) : null, ...(checks && typeof checks === "object" ? {} : { why: "checks가 없어요" }) };
  } catch (e) {
    return { kind: "unknown", file: FLOOR_JSON, why: `JSON이 아니에요(${e instanceof Error ? e.message : String(e)})` };
  }
}

const at = (r: RepoRow) => `${r.project}(${r.repo})`;
/** 사람이 읽는 표(순수): 있음 · 없음 · 가를 수 없음 · 못 읽음 · 저장소 없는 프로젝트 차례 */
export function renderRepos(v: ReposView): string {
  const pick = <K extends RepoFloor["kind"]>(k: K) => v.repos.filter((r): r is RepoRow & { floor: Extract<RepoFloor, { kind: K }> } => r.floor.kind === k);
  const has = pick("declared"), missing = pick("missing"), bare = pick("no-declaration"), unknown = pick("unknown"), unread = pick("unread");
  const lines: string[] = [];
  const block = (title: string, rows: readonly string[]) => { if (rows.length) lines.push(`${title}(${rows.length}):`, ...rows.map((l) => `- ${l}`)); };
  block("검사 바닥 있음", has.map((r) => `${at(r)} · ${r.floor.file} · ${r.floor.checks ? `검사 ${r.floor.checks.length}개: ${r.floor.checks.join(", ")}` : `검사 수 모름(${r.floor.why})`}`));
  block("검사 바닥 없음(선언에 floor 칸이 없어요)", missing.map((r) => `${at(r)} · ${r.floor.file}`));
  block(`선언 파일 없음(뿌리에 ${[...DECLARATION_FILES, FLOOR_JSON].join("·")}이 없어요)`, bare.map(at));
  block("가를 수 없음(선언을 글로 따라가지 못했어요)", unknown.map((r) => `${at(r)} · ${r.floor.file}: ${r.floor.why}`));
  block("못 읽음(그 저장소를 볼 수 있는 gh 로그인이나 GH_TOKEN으로 다시 돌려요)", unread.map((r) => `${at(r)}: ${r.floor.error}`));
  if (v.noRepo.length) lines.push(`저장소 칸이 빈 프로젝트 ${v.noRepo.length}개(표에 들지 않아요): ${v.noRepo.join(", ")}`);
  lines.push(`저장소 ${v.repos.length}개 가운데 검사 바닥 있음 ${has.length}, 없음 ${missing.length + bare.length}${unknown.length + unread.length ? `, 모름 ${unknown.length + unread.length}` : ""}. 들이는 법: ${PRODUCT} 꾸러미의 docs/floor.md`);
  return lines.join("\n");
}
