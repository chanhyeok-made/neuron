/**
 * 계약: 조직 값(org). neuron을 세운 조직마다 다른 값(꾸러미 레지스트리, neuron 저장소, 새 판 받기 GitHub App, 전화망 받는 번호, 사람·역할 이름,
 * neuron 집의 전역 문서 id, 재기 주소)의 정본은 데이터 파일 org.json 한 곳이다. 코드는 이 값을 읽기만 하고 조직 이름·주소를 모른다.
 * 다른 조직(회사)은 꾸러미를 다시 굽지 않고 자기 조직 값을 준다: 환경 변수 NEURON_ORG(파일 경로나 JSON 글)나 저장소의 .dna/org.json(apply가 NEURON_ORG로 받은 값을 적는 사본).
 * 문(틀의 입구 runCli, src/frame.ts)이 그 값을 읽어 모양을 보고(domain/org-given) 전역 자리에 두면 여기가 그 값을 쓴다. 주지 않으면 입구가 준 기본값이다(우리 층은 org.json, docs/new-org.md).
 * 틀은 기본값 파일을 가져오지 않는다: 문이 입구가 준 기본값(entry.org)을 ORG_DEFAULT_SLOT에 둔다. 문이 고르기 전에 여기를 읽으면 멈춘다(값이 굳어 준 값을 버리지 않게).
 * 이식한 저장소의 선언에 적지 않는 까닭: 저장소마다 적으면 같은 값이 저장소 수만큼 퍼진다(principle:meta.one-source).
 * 빈 곳에 neuron 집을 처음 세우는 것은 `dna home new`이고, 그 답의 home 칸을 자기 조직 값에 옮긴다.
 * 허락: 조정 전화 대화 46bb7a577d098631af8f 차례 1(회사 구축 대비, "설정에 따라 다 가능한 구조로", 대화 bdb2daa4ed411845a1b4 차례 8)
 * @intent principle:meta.one-source@3 principle:code.checked-at-boundary@1 principle:data.fail-loudly@1
 */
import { waysOfGiven, type Org, ORG_DEFAULT_SLOT, ORG_SHOWN, ORG_SLOT, type OrgGiven, orgProblems } from "./org-shape";
import { PRODUCT } from "./neuron-package";

export { DOOR_SLOT, ORG_CHANGE_ENV, ORG_DEFAULT_SLOT, ORG_ENV, ORG_FILE, ORG_SHOWN, ORG_SLOT, orgProblems, type Org, type OrgDoc, type OrgGiven } from "./org-shape";


/** 들어오는 경계에서 한 번 본다: 모양이 틀리면 짐작하지 않고 멈춘다. from은 값이 온 곳(사람이 읽는 글) */
export function orgOf(x: unknown, from = "입구가 준 기본값"): Org {
  const bad = orgProblems(x);
  if (bad.length) throw new Error(`${PRODUCT} 조직 값(${from})이 틀렸어요: ${bad.join("; ")}`);
  return waysOfGiven(x as Record<string, unknown>) as Org;
}

const slots = globalThis as Record<symbol, unknown>;
const packaged = slots[Symbol.for(ORG_DEFAULT_SLOT)];
if (packaged === undefined) throw new Error(`${PRODUCT} 조직 값을 문이 고르기 전에 읽었어요: 틀은 입구(src/frame.ts의 runCli)가 조직 값을 고른 뒤에 구현을 읽어요. 입구보다 먼저 구현(조립 지점·명령)을 가져오는 곳을 고쳐요`);
/** 입구가 준 기본값(값을 주지 않은 설치의 조직). 입구가 null을 주면 기본 조직이 없다(조직 값을 아직 안 줌: 틀만 받은 설치) */
export const PACKAGE_ORG: Org | null = packaged === null ? null : orgOf(packaged);
/** 문이 고른 값: 설치하는 쪽이 준 값(NEURON_ORG·.dna/org.json). 문이 이미 모양을 봤다. 주지 않았으면 비어 있다 */
const given = slots[Symbol.for(ORG_SLOT)] as OrgGiven | undefined;
/**
 * 이 실행의 조직 값: 준 값이 있으면 그 값 통째로(꾸러미 값과 섞지 않는다: 섞으면 남의 조직의 전화 주인·레지스트리가 조용히 끼어든다), 없으면 꾸러미 값.
 * 둘 다 없으면(조직 값을 아직 안 줌) 짐작한 값으로 돌지 않고 멈춘다: 문(openDoor)이 그 상태에서는 home new만 열어 여기까지 오지 않는다
 */
export const ORG: Org = given ? orgOf(given.value, given.from) : PACKAGE_ORG ?? unsetStop();
function unsetStop(): never {
  throw new Error(`${PRODUCT} 조직 값을 아직 주지 않았어요: 조직 값 파일을 ${ORG_SHOWN}로 줘요(처음이면 home new로 ${PRODUCT} 집을 세우고 그 답의 home을 넣어요, docs/README.md의 조직 값 절)`);
}
/** 준 값이 온 곳. 꾸러미 값이면 null: apply가 이것으로 .dna/org.json 사본을 만들지 가른다 */
export const ORG_FROM: string | null = given ? given.from : null;

/** neuron 제안함: neuron 집의 제안 받는 곳. 이식한 저장소는 전역 문서를 고치지 않고 여기에 제안한다(neuron propose). neuron 세션 시작 글이 열린 제안 수를 싣는다 */
export const NEURON_INBOX = ORG.home.proposals;
/** neuron 프로젝트 목록의 자리(기본 원천 DNA 공간의 "프로젝트", 2026-11-09 설계 119070d6 판 7): 목록 어댑터가 읽고, 저장소 키 모양(key-shape)이 읽기 권한을 준다 */
export const NEURON_PROJECT_LIST = ORG.home.projects;
/** neuron 제보함: 이식한 저장소가 neuron 자체의 문제를 `neuron feedback --to neuron`으로 넣는 곳. 저장소 키는 이 데이터베이스에 넣기(append)만 받는다(2026-11-06 결정: neuron 자체의 문제는 neuron 쪽에 올린다). 제보 명세(contracts/feedback)는 조직을 몰라서 여기 둔다 */
export const NEURON_FEEDBACK_INBOX = ORG.home.feedback;
