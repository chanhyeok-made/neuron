/** 예전 판이 저장소에 심은 워크플로를 알아보기(순수): 세우기가 걷을 것을 고른다(ci/github) */
export const CI_FILE = ".github/workflows/dna.yml";
export const UPDATE_FILE = ".github/workflows/dna-update.yml";

/** 이 도구가 만든 워크플로의 첫 줄(판 표시가 없던 옛 판과 옛 제품 이름의 것도): 이 줄이 없으면 저장소가 쓴 것이라 건드리지 않는다 */
const MADE_HEAD = /^# \S+[이가] 만든다(?: \(dna [^)]+\))?\. 고치지 말고 /;
/** 예전 판이 심은 워크플로 가운데 아직 있는 것의 길. read: 저장소 파일 읽기 */
export const plantedWorkflows = (read: (path: string) => string | null): string[] => [CI_FILE, UPDATE_FILE].filter((p) => MADE_HEAD.test(read(p) ?? ""));
