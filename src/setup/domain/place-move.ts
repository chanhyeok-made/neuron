/**
 * 자리 폴더 옮기기(순수, 이름 neuron 3층 3b-2): dna가 커밋하는 자리 파일은 새 자리 폴더(PLACE_DIR)에 쓴다. 그 옛 폴더 쌍둥이(contracts/place placeTwinsOf)는
 * 지우고, 남이 길로 부르는 것(실행기·입구, 커밋하는 실행 파일)은 새 길을 같은 프로세스에서 부르는 넘기기로 둔다(출력·끝 코드가 그대로, 대화 aa8e243d7b7337312878 차례 16).
 * 커밋하는 실행 파일(러너 slot.sh·cache.sh)은 저장소 워크플로가 길로 부른다: 0.436.0이 넘기기 없이 지워 한 소비 저장소의 ios 잡이 옛 길에서 멈췄다(조정 대화 a0e2ec4af0cf15c0b859 차례 1).
 * 넘기기는 옛 길에 파일이 있을 때만 쓴다: 새로 세우는 자리엔 옛 길이 생기지 않는다(새 init은 지금 이름만, 조정 대화 6cd37f173d0708d046e1 차례 63).
 * git은 커밋에서 이름 바꾸기로 본다. 손으로 판을 올리고 apply만 돌린 자리도 같은 길로 옮겨진다(새 판 받기만의 일이 아니다).
 * 세션 파일(at session)은 지우지 않는다: 도는 세션이 옛 길을 부를 수 있고, 커밋하지 않아 PR에 오지 않는다. 입구(agent.mjs)는 세션 파일이라 넘기기도 세션 파일로 둔다(옛 판 기기 디스패처가 옛 길로 부른다).
 * 손 파일(dna가 만들지 않는 옛 폴더의 파일)은 건드리지 않는다: 새 판 받기 PR 본문이 "옛 자리 길"로 센다
 * @intent principle:meta.one-source@3 principle:code.api-compat@3
 */
import { PLACE_DIR, PLACE_DIRS, PLACE_ENTRIES, PLACE_MARKERS, placeTwinsOf } from "../../contracts/place";
import { escape, ownPathspecs } from "./declaration-move";
import { PLACE_HOOKS_MARK } from "./device-dispatch";
import type { FileEdit } from "./edit";
import { PRODUCT } from "../../contracts/dna-package";

/**
 * 옛 길의 넘기기 글(순수): .mjs는 새 길을 import로 부른다(새 길 스크립트는 제 자리 import.meta.url에서 뿌리를 찾고 두 길의 깊이가 같아 그대로 돈다).
 * 그 밖의 실행 파일(셸)은 제 자리에서 새 길을 exec한다(인자·끝 코드가 그대로, 부른 곳의 작업 폴더도 그대로)
 */
export function forwarderText(from: string, to: string): string {
  const up = "../".repeat(from.split("/").length - 1);
  if (!from.endsWith(".mjs")) return `#!/bin/sh
# ${PRODUCT}이 만든 넘기기(손으로 고치지 않아요): 자리 폴더를 ${to.split("/")[0]}/로 옮겼어요. 이 길(${from})은 2026-12-31에 걷어요. 지금 길: ${to}
exec "$(dirname "$0")/${up}${to}" "$@"
`;
  return `#!/usr/bin/env node
// ${PRODUCT}이 만든 넘기기(손으로 고치지 않아요): 자리 폴더를 ${to.split("/")[0]}/로 옮겼어요. 이 길(${from})은 2026-12-31에 걷어요. 지금 길: ${to}. ${PLACE_HOOKS_MARK}(옛 판 기기 디스패처가 이 표시로 hooks 문을 안다)
import "${up}${to}";
`;
}

/** 넘기기를 두는 길(옛 폴더): 실행기와 입구, 그리고 커밋하는 실행 파일(남이 길로 부른다). 새 길 → 옛 길 */
const forwardOf = (e: FileEdit, old: string): boolean =>
  (e.path === PLACE_MARKERS[0] && PLACE_MARKERS.includes(old)) || (e.path === PLACE_ENTRIES[0] && PLACE_ENTRIES.includes(old)) || (!!e.executable && e.at !== "session");

/** 고치기들 → 옛 자리 폴더를 걷는 고치기(지우기·넘기기). 같은 길을 다른 고치기가 쓰면 그대로 둔다 */
// @until 2026-12-31 옛 자리 폴더가 PLACE_DIRS에서 빠지면 쌍둥이가 없어 아무것도 내지 않는다: 그때 이 단위와 compose의 부름을 걷는다
export function placeMoves(edits: readonly FileEdit[]): FileEdit[] {
  const written = new Set(edits.filter((e) => !e.remove).map((e) => e.path));
  const seen = new Set<string>();
  const out: FileEdit[] = [];
  for (const e of edits) {
    if (e.remove || !e.path.startsWith(`${PLACE_DIR}/`)) continue;
    for (const old of placeTwinsOf(e.path)) {
      if (written.has(old) || seen.has(old)) continue;
      const forward = forwardOf(e, old);
      if (e.at === "session" && !forward) continue;
      seen.add(old);
      const at = e.at === "session" ? { at: "session" as const, serves: e.serves } : {};
      out.push(forward
        ? { ...at, path: old, by: e.by, what: `옛 길 넘기기(${e.path}로 옮김, 2026-12-31에 걷음)`, executable: true, onlyIfExists: true, next: () => forwarderText(old, e.path) }
        : { path: old, by: e.by, what: `옛 자리 폴더의 것 걷기(${e.path}로 옮김)`, remove: true, next: () => "" });
    }
  }
  return out;
}

/**
 * 손으로 쓴 옛 자리 길을 세는 git grep 인자(순수, 새 판 받기 PR 본문의 "옛 자리 길 N곳"). 옛 길이 없으면(옛 자리 폴더가 없다) null.
 * 세는 것은 dna가 옮기는 길만이다: 만든 파일 목록의 옛 폴더 쌍둥이와 실행기·입구. 선언이 고른 폴더(예: intent.dir .dna/intents)는 옮기지 않아 세지 않는다.
 * 빼는 곳은 옛 이름 셈과 같다(ownPathspecs). 조정에 약속한 줄 모양이다(대화 6cd37f173d0708d046e1 차례 63 뒤의 답): 말을 바꾸면 조정에 알린다
 */
// @until 2026-12-31 옛 자리 폴더가 PLACE_DIRS에서 빠지면 null이 된다: 그때 이 셈과 update의 부름을 걷는다
export function oldPlaceArgs(made: readonly string[]): string[] | null {
  const olds = PLACE_DIRS.slice(1);
  const paths = [...new Set([...PLACE_MARKERS.slice(1), ...PLACE_ENTRIES.slice(1), ...made.filter((m) => olds.some((d) => m.startsWith(`${d}/`)))])].sort();
  if (!paths.length) return null;
  return ["grep", "-n", "-I", "-E", "-e", `(^|[^[:alnum:]_.-])(${paths.map(escape).join("|")})`, "--", ".", ...ownPathspecs(made)];
}

/** 새 판 받기 본문의 한 줄: "옛 자리 길 N곳(경로 줄수, …)"(조정이 이 줄을 읽어 센다) */
export function oldPlaceLine(counted: { total: number; files: readonly { path: string; lines: number }[] } | null, why?: string): string {
  if (!counted) return `옛 자리 길을 세지 못했어요${why ? `: ${why}` : ""}`;
  if (!counted.total) return "옛 자리 길 0곳";
  const list = counted.files.map((f) => `${f.path} ${f.lines}`).join(", ");
  return `옛 자리 길 ${counted.total}곳(${list}): 2026-12-31까지 지금 길(${PLACE_DIR}/ 아래 같은 길, 실행기는 ${PLACE_MARKERS[0]})로 고쳐요. 그날 옛 길 넘기기를 걷어요`;
}
