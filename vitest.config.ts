/** 시험 설정: 시험 한 번의 임시 폴더(vitest.tmp.ts)·웹 묶기(vitest.web.ts)·형 지우기(vitest.plain.ts)와, 시험 파일마다 시험 조립을 두는 것(src/__fixtures__/test-setup.ts: 틀의 모듈은 조립을 문에서 받는다).
 * 선반 스킬(skills/)은 바깥 원본을 그대로 실은 것이라 그 안의 시험(node:test)은 dna 시험이 아니다: 돌리지 않는다. 나머지는 vitest 기본값 */
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({ test: { globalSetup: ["./vitest.tmp.ts", "./vitest.web.ts", "./vitest.plain.ts"], setupFiles: ["./src/__fixtures__/test-setup.ts"], exclude: [...configDefaults.exclude, "skills/**"] } });
