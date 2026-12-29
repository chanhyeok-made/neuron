/** 시험 설정: 시험 한 번의 임시 폴더(vitest.tmp.ts)·웹 묶기(vitest.web.ts)·형 지우기(vitest.plain.ts)와, 시험 파일마다 시험 조립을 두는 것(src/__fixtures__/test-setup.ts: 틀의 모듈은 조립을 문에서 받는다).
 * 선반 스킬(skills/)은 바깥 원본을 그대로 실은 것이라 그 안의 시험(node:test)은 neuron 시험이 아니다: 돌리지 않는다. 세울 때 하네스 폴더(.claude/skills·.agents/skills)에 깔리는 사본도 같다. 나머지는 vitest 기본값.
 * 시험 하나·훅의 상한은 멈춘 시험을 끊는 것일 뿐 빠르기의 기준이 아니라 60초다: 기본 5초는 프로세스를 여럿 띄우는 시험이 러너가 바쁠 때 넘어, 고장이 아닌데 빨강이 되고 PR을 처음부터 다시 돌렸다(2026-12-27 하루 다섯 번).
 * 빠르기를 보는 시험은 제 안에서 잰다.
 * CI에서는 일꾼을 코어 수만큼 띄운다: 기본(코어 − 1)은 사람이 쓰는 기계에 코어 하나를 남기는 값인데, 러너는 이 일 하나만 돈다. 사람 기계에서는 기본 그대로다 */
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({ test: { ...(process.env.CI ? { maxWorkers: "100%" } : {}), globalSetup: ["./vitest.tmp.ts", "./vitest.web.ts", "./vitest.plain.ts"], setupFiles: ["./src/__fixtures__/test-setup.ts"], testTimeout: 60_000, hookTimeout: 60_000, exclude: [...configDefaults.exclude, "skills/**", ".claude/skills/**", ".agents/skills/**"] } });
