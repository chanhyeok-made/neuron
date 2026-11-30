/**
 * 자리 표시(6층 세우기가 지키는 계약): 저장소에 커밋되는 dna 파일은 실행기 하나뿐이라(정적 0) 그 파일이 곧 "여기는 dna 자리"라는 표시다.
 * 6층이 만들고(실행기), 4층 판정 어댑터가 읽는다(남의 자리 알아보기). 주인 이름은 표시에 없다: 세운 자리만 기기 자리 목록으로 안다
 * @intent rule:dna.session-project@1 rule:dna.seven-layers@2
 */
import { FORMER_PRODUCT, PRODUCT } from "./dna-package";

/**
 * 자리 폴더로 알아보는 이름(새 것 먼저): 제품 이름 값에서 `.<제품>`, 옛 제품 이름이 있으면 `.<옛 제품>`도.
 * 읽는 쪽이 먼저 둘 다 알아본다: 한 기기에 판이 다른 자리와 기기 디스패처가 같이 돌아, 자리 폴더를 옮기기(이름 neuron 3층 3b) 전에 퍼져야 옮겨도 안 깨진다
 * (조정 대화 6cd37f173d0708d046e1 차례 63)
 */
// @until 2026-12-31 옛 자리 폴더(.<옛 제품>) 알아보기를 걷는다: 3b가 옛 길에 둔 넘기기(.dna/dna.mjs·.dna/agent.mjs)와 함께
export const PLACE_DIRS: readonly string[] = [...new Set([`.${PRODUCT}`, ...(FORMER_PRODUCT ? [`.${FORMER_PRODUCT}`] : [])])];
/** 쓰는 자리 폴더(새 것): dna가 만드는 자리 파일은 모두 이 아래에 둔다. 옛 폴더의 것은 apply가 지운다(compose placeMoves, 이름 neuron 3층 3b-2) */
export const PLACE_DIR: string = PLACE_DIRS[0]!;
/** 실행기(자리 표시): `<자리 폴더>/<제품>.mjs` */
export const PLACE_MARKER = `${PLACE_DIR}/${PLACE_DIR.slice(1)}.mjs`;
/** 자리 표시로 알아보는 실행기(새 것 먼저): 자리 폴더마다 `<폴더>/<제품>.mjs` */
export const PLACE_MARKERS: readonly string[] = PLACE_DIRS.map((d) => `${d}/${d.slice(1)}.mjs`);
/** 자리 입구로 알아보는 파일(새 것 먼저): 자리 폴더마다 `<폴더>/agent.mjs` */
export const PLACE_ENTRIES: readonly string[] = PLACE_DIRS.map((d) => `${d}/agent.mjs`);

/**
 * 자리 root에 있는 첫 파일(순수, 스스로 완결: 훅 스크립트에 옮겨 싣는다): 후보(새 것 먼저) 가운데 있는 첫 것의 경로, 없으면 null.
 * 둘 다 있으면 새 것이다(3b가 옛 길에 둔 것은 새 길로 넘기는 한 줄이다)
 */
export function placeFileOf(root: string, candidates: readonly string[], exists: (p: string) => boolean): string | null {
  const at = (f: string) => (root ? root.replace(/\/+$/, "") + "/" : "") + f;
  for (const f of candidates) if (exists(at(f))) return at(f);
  return null;
}

/**
 * 자리 폴더 안 길의 다른 자리 폴더 쌍둥이(순수): 자리 폴더만 바꾸고 그 아래 길은 그대로, 자리 표시(`<폴더>/<제품>.mjs`)만 그 폴더의 이름으로.
 * 자리 폴더 밖의 길은 쌍둥이가 없다. 새 판 받기가 자리 폴더를 옮길 때(이름 neuron 3층 3b) 옮기는 PR이 바꾸는 길이 옮기기 앞 판의 손의 줄에 이미 들게,
 * dna가 만드는 파일 목록(made-files)에 쌍둥이를 함께 싣는다: 문지기는 선언을 PR의 base 것으로 판정한다(대화 fa5e90938bb76b06e043 차례 2)
 */
// @until 2026-12-31 옛 자리 폴더가 PLACE_DIRS에서 빠지면 쌍둥이가 저절로 없어진다: 그때 이 함수와 부르는 곳(made-files, product-contracts)을 걷는다
export function placeTwinsOf(path: string): string[] {
  const from = PLACE_DIRS.find((d) => path.startsWith(`${d}/`));
  if (!from) return [];
  const rest = path.slice(from.length + 1);
  return PLACE_DIRS.filter((d) => d !== from).map((d) => (rest === `${from.slice(1)}.mjs` ? `${d}/${d.slice(1)}.mjs` : `${d}/${rest}`));
}

/**
 * 자리 파일 읽기(순수, 읽기는 받는다): 그 길에 없으면 다른 자리 폴더의 쌍둥이(옛 판이 쓴 것)를 읽는다. 새 길에 쓴 적이 없는 자리(옮기기 전 첫 apply)도 지난 글을 잃지 않게
 * (조정 대화 6cd37f173d0708d046e1 차례 63: 새 길 먼저, 없으면 옛 길, 둘 다 있으면 새 것)
 */
export function readPlaced(path: string, read: (path: string) => string | null): string | null {
  const t = read(path);
  if (t !== null) return t;
  for (const o of placeTwinsOf(path)) { const x = read(o); if (x !== null) return x; }
  return null;
}
