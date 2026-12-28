/**
 * 선언 파일 이름(순수, 한 곳): 저장소 주인이 쓰는 neuron의 원천(<제품>.config.ts의 default export). 이름은 제품 이름 값(contracts/dna-package의 product)에서 짓는다.
 * .ts는 package.json이 "type": "module"인 저장소에서만 ESM으로 읽힌다. package.json이 없거나 CJS인 자리는 .mts로 둔다(찾는 차례도 이 차례).
 * 세우기(init·모듈)와 만든 파일 목록(MADE_FILE)이 같은 이름을 본다: 선언은 neuron이 만드는 파일이 아니다
 * @intent principle:meta.one-source@3 principle:code.api-compat@3
 */
import { PRODUCT } from "./neuron-package";

const namesOf = (product: string) => [`${product}.config.ts`, `${product}.config.mts`] as const;

/** 선언(ESM 저장소) */
export const DECLARATION_FILE: string = namesOf(PRODUCT)[0];
/** 선언(package.json이 없거나 CJS인 자리) */
export const DECLARATION_FILE_MTS: string = namesOf(PRODUCT)[1];
/** 선언 파일이 될 수 있는 이름(찾는 차례): .ts, .mts */
export const DECLARATION_FILES: readonly string[] = namesOf(PRODUCT);

/** 이 자리의 선언 파일: 저장소 파일 사실(경로 → 글, 없으면 null)에서 찾는 차례로 처음 있는 것. 없으면 null */
export const declarationIn = (files: Readonly<Record<string, string | null | undefined>>): string | null => DECLARATION_FILES.find((f) => typeof files[f] === "string") ?? null;
/** 만든 파일 머리말이 가리키는 선언 */
export const DECLARATION_LABEL = `선언(${namesOf(PRODUCT).join("·")})`;
