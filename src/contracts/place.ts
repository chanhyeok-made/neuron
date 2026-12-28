/**
 * 자리 표시(6층 세우기가 지키는 계약): 저장소에 커밋되는 neuron 파일은 실행기 하나뿐이라(정적 0) 그 파일이 곧 "여기는 neuron 자리"라는 표시다.
 * 6층이 만들고(실행기), 4층 판정 어댑터가 읽는다(남의 자리 알아보기). 주인 이름은 표시에 없다: 세운 자리만 기기 자리 목록으로 안다
 * @intent rule:neuron.session-project@1 rule:neuron.seven-layers@1
 */
import { PRODUCT } from "./neuron-package";

/** 자리 폴더로 알아보는 이름: 제품 이름 값에서 `.<제품>` */
export const PLACE_DIRS: readonly string[] = [`.${PRODUCT}`];
/** 쓰는 자리 폴더: neuron이 만드는 자리 파일은 모두 이 아래에 둔다 */
export const PLACE_DIR: string = PLACE_DIRS[0]!;
/** 실행기(자리 표시): `<자리 폴더>/<제품>.mjs` */
export const PLACE_MARKER = `${PLACE_DIR}/${PLACE_DIR.slice(1)}.mjs`;
/** 자리 표시로 알아보는 실행기: 자리 폴더마다 `<폴더>/<제품>.mjs` */
export const PLACE_MARKERS: readonly string[] = PLACE_DIRS.map((d) => `${d}/${d.slice(1)}.mjs`);
/** 자리 입구로 알아보는 파일: 자리 폴더마다 `<폴더>/agent.mjs` */
export const PLACE_ENTRIES: readonly string[] = PLACE_DIRS.map((d) => `${d}/agent.mjs`);

/**
 * 자리 root에 있는 첫 파일(순수, 스스로 완결: 훅 스크립트에 옮겨 싣는다): 후보(앞이 먼저) 가운데 있는 첫 것의 경로, 없으면 null
 */
export function placeFileOf(root: string, candidates: readonly string[], exists: (p: string) => boolean): string | null {
  const at = (f: string) => (root ? root.replace(/\/+$/, "") + "/" : "") + f;
  for (const f of candidates) if (exists(at(f))) return at(f);
  return null;
}
