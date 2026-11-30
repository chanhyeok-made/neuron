/**
 * 선언 파일 이름(순수, 한 곳): 저장소 주인이 쓰는 dna의 원천(<제품>.config.ts의 default export). 이름은 제품 이름 값(contracts/dna-package의 product)에서 짓는다.
 * .ts는 package.json이 "type": "module"인 저장소에서만 ESM으로 읽힌다. package.json이 없거나 CJS인 자리는 .mts로 둔다(찾는 차례도 이 차례).
 * 세우기(init·모듈)와 만든 파일 목록(.dna/made.json)이 같은 이름을 본다: 선언은 dna가 만드는 파일이 아니다
 * @intent principle:meta.one-source@3 principle:code.api-compat@3
 */
import { FORMER_PRODUCT, PRODUCT } from "./dna-package";

const namesOf = (product: string) => [`${product}.config.ts`, `${product}.config.mts`] as const;

/** 지금 이름의 선언(ESM 저장소) */
export const DECLARATION_FILE: string = namesOf(PRODUCT)[0];
/** 지금 이름의 선언(package.json이 없거나 CJS인 자리) */
export const DECLARATION_FILE_MTS: string = namesOf(PRODUCT)[1];
/**
 * 옛 제품 이름의 선언: 깔린 저장소가 옮기기 전에도 읽고(찾는 차례의 뒤), 새 판 받기(update)가 지금 이름으로 옮긴다(확장자는 그대로)
 */
// @until 2026-12-31 옛 이름 선언 읽기(FORMER_DECLARATION_FILES)를 걷는다: 깔린 저장소가 모두 새 이름으로 옮긴 것을 dna repos로 본 뒤(조정 대화 6cd37f173d0708d046e1 차례 45)
export const FORMER_DECLARATION_FILES: readonly string[] = FORMER_PRODUCT ? namesOf(FORMER_PRODUCT) : [];
/** 선언 파일이 될 수 있는 이름(찾는 차례): 새 .ts, 새 .mts, 옛 .ts, 옛 .mts */
export const DECLARATION_FILES: readonly string[] = [...namesOf(PRODUCT), ...FORMER_DECLARATION_FILES];

/** 이 자리의 선언 파일: 저장소 파일 사실(경로 → 글, 없으면 null)에서 찾는 차례로 처음 있는 것. 없으면 null */
export const declarationIn = (files: Readonly<Record<string, string | null | undefined>>): string | null => DECLARATION_FILES.find((f) => typeof files[f] === "string") ?? null;
/** 만든 파일 머리말이 가리키는 선언(지금 이름): 옛 이름 선언은 새 판 받기가 이 이름으로 옮긴다 */
export const DECLARATION_LABEL = `선언(${namesOf(PRODUCT).join("·")})`;
