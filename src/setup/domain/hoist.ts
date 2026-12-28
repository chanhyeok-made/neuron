/**
 * 훅을 사용자 설정으로 올리기의 하네스 공통 부분(순수): 훅 설정 모양, 옮긴 표시, 셸 감싸기. 하네스마다의 구현은 domain/harness/<하네스>.ts에 한 파일씩 둔다.
 * 왜 올리나: Claude는 세션을 연 폴더의 설정만 읽어서, 저장소 위 폴더에서 뜨는 세션(클라우드 프로젝트 스레드·예약 작업)엔 저장소 훅이 하나도 돌지 않는다(2026-11-05 한 소비 저장소).
 * 사용자 설정(~/.claude/settings.json)의 훅은 어느 폴더에서 떠도 돈다(2026-11-05 새 스레드에서 확인). 그래서 클라우드 환경의 설정 스크립트가 저장소마다 이 명령을 불러
 * 저장소 훅을 사용자 설정에 옮겨 적는다. 옮긴 훅은 늘 그 저장소 자리로 들어가 돌고, 저장소 훅이 옮긴 훅을 보면 건너뛴다(둘이 함께 돌지 않게).
 * 다시 불러도 같은 저장소의 옮긴 훅만 바꾼다(표시 주석으로 가른다). 사용자 설정의 다른 칸·다른 훅은 그대로 둔다
 * @intent rule:neuron.checks-guard@1 rule:neuron.fix-generator@1
 */

export type Hook = { type?: string; command?: string; [k: string]: unknown };
export type Group = { matcher?: string; hooks?: Hook[]; [k: string]: unknown };
export type Settings = { hooks?: Record<string, Group[]>; [k: string]: unknown };

/** 옮긴 훅 끝에 붙는 표시(이 저장소 자리의 것만 다시 쓸 때 가른다) */
export const HOIST_MARK = "# dna-hoist:";

