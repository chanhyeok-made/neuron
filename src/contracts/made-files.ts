/**
 * dna가 만드는 파일 목록의 계약(순수, 모양만): 저장소의 .dna/made.json. dna apply가 새 판 받기(dna-update)를 켠 저장소에 만든다.
 * 바깥(예: 리뷰 App)은 이 파일로 "이 PR은 dna가 만드는 파일만 바꿨다"를 판단 없이 경로로 가른다: PR이 바꾼 경로가 모두 paths에 맞으면 dna 몫이다.
 * dna는 누가 읽는지 모르고 판정(통과시키나)도 모른다. 부탁: 전화 대화 cd10199f95b2df03371a(2026-11-12, 한 소비 저장소의 필수 검사 review).
 *
 * 형식 1:
 *   { "format": 1, "paths": ["<글롭>"…], "untracked": ["<글롭>"…] }
 *   - paths의 글롭 문법은 .dna/contracts.json과 같다(contracts/product-contracts.ts, glob.ts globRegex): 저장소 루트 기준 "/" 경로,
 *     `**`는 폴더를 건너고(0개도), `*`·`?`는 한 마디 안에서만, `{a,b}`는 고르기. 글롭 글자가 없는 경로는 그 파일과 그 아래 모든 파일에 맞는다.
 *   - paths(dna가 쓰거나 지우는 경로): dna가 커밋하는 파일 모두(통째로 만드는 파일과, 한 구간만 고치는 파일: CLAUDE.md·.gitignore·.npmrc 등), 지우는 옛 파일,
 *     판을 올리는 package.json·package-lock.json(Node 자리), 이 파일 자신.
 *     자리 폴더가 둘인 동안(이름 neuron 3층, 2026-12-31까지)은 자리 폴더 아래 길마다 다른 자리 폴더의 쌍둥이도(contracts/place placeTwinsOf): 새 판 받기가 폴더를 옮기며 쓰고 지우는 길이다.
 *   - untracked(dna가 git에서 빼기만 하는 경로): 세울 때 만드는 세션 자리(.gitignore에 둔 것). 예전 판이 커밋했던 것을 새 판 받기가 git에서 뺀다.
 *     이 자리에서 dna 몫은 지우기뿐이다: 더하거나 고친 파일은 dna 몫이 아니다(dna check는 세션 파일을 보지 않는다).
 *   - 빠진 것: 선언 derive의 명령이 만드는 파일(dna가 경로를 모른다). 그런 파일이 바뀐 PR은 목록 밖이다.
 *   - 늘 빠지는 것: 선언 파일(<제품>.config.ts·.mts, contracts/declaration.ts). 주인이 쓰는 원천이라 dna가 옛 꼴을 옮겨 고쳐도 dna 몫이 아니다:
 *     선언을 바꾼 새 판 PR은 목록 밖이라 주인이 본다. 옮기는 고치기는 옮길 것이 있을 때만 나와, 넣으면 apply 뒤 check에서 목록이 달라졌다(2026-11-16 한 소비 저장소 #829, 전화 대화 d18d40db0f8099e00ce3).
 *   - 이 목록은 경로만 가른다. 글이 그 판의 dna가 만들 것과 같다는 보증은 아니다: dna check가 막는 것은 어긋남이 오류인 커밋 파일의 dna 몫(통째 파일, 한 구간만 고치는 파일은 그 구간)뿐이고,
 *     알리기만 하는 사본(제품 표·꾸러미 의도 사본·.gitignore 줄), 옛 판 표시가 달린 파일, package.json·잠금 파일, 세션 자리는 막지 않는다(2026-11-12 물음에 확인).
 * 판(format): 칸을 더하기만 하면 판을 올리지 않고(읽는 쪽은 모르는 칸을 건너뛴다), 칸의 뜻을 바꾸거나 빼면 판을 올린다. 자리는 그대로 둔다.
 * @intent principle:meta.one-source@3 principle:meta.versioned@2 principle:code.decisive-checks@1
 */
import { DECLARATION_FILES } from "./declaration";
import { PLACE_DIR, placeTwinsOf } from "./place";

/** 목록 자리(저장소 루트 기준) */
export const MADE_FILE = `${PLACE_DIR}/made.json`;
export const MADE_FORMAT = 1;

export type MadeJson = { format: number; paths: string[]; untracked: string[] };
/** 목록이 보는 고치기의 칸(파일 고치기 FileEdit의 일부): 계약은 세우기 층을 모른다 */
export type MadeEdit = { path: string; at?: string; ignores?: readonly string[] };

/**
 * 고치기들 → 목록(순수). 세울 때만 만드는 파일(at: session)은 커밋하지 않아 PR에 오지 않는다: 그 자리는 git에서 빼는 것(ignores, untracked)으로만 든다.
 * 선언 파일을 고치는 고치기(옛 꼴 옮기기)는 넣지 않는다: 주인의 원천이고, 옮긴 뒤엔 나오지 않아 목록이 흔들린다.
 * extra: 쓰임새가 고치기 밖에서 쓰는 파일(apply의 다시 볼 것, 새 판 받기의 package.json 등)
 */
export function madeJsonOf(edits: readonly MadeEdit[], extra: readonly string[] = []): MadeJson {
  const declaration: readonly string[] = DECLARATION_FILES;
  const committed = edits.filter((e) => e.at !== "session" && !declaration.includes(e.path)).map((e) => e.path);
  const ignored = edits.flatMap((e) => e.ignores ?? []).map((p) => p.replace(/\/+$/, ""));
  const sorted = (xs: readonly string[]) => [...new Set(xs)].filter(Boolean).sort();
  const paths = [...committed, ...extra, MADE_FILE];
  return { format: MADE_FORMAT, paths: sorted([...paths, ...paths.flatMap(placeTwinsOf)]), untracked: sorted(ignored) };
}
