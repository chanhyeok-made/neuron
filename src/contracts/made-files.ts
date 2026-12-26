/**
 * 예전 판이 만들던 파일 목록(made.json)의 자리. 새 판 받기 PR이 이 도구 몫만 바꿨나를 바깥이 경로로 가르던 것이라, 그 PR과 함께 2026-12-26에 만들기를 그쳤다.
 * 남은 쓰임은 둘이다: apply가 그 파일을 걷는 것(setup/ci/github), 옛 쓰임을 셀 때 이 목록의 파일을 빼는 것(setup/use-cases/update)
 */
import { PLACE_DIR } from "./place";

export const MADE_FILE = `${PLACE_DIR}/made.json`;
