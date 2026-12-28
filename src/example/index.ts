/**
 * 보기 문의 선언 파일의 문(contracts/door.ts EXAMPLE_DOOR의 config): 선언의 원천을 보기 조립의 원천 표(기본 종류 file)로 푼다
 * @intent rule:neuron.abstract-first@1
 */
import { defineConfigWith } from "../frame";
import { PUBLIC_SOURCES } from "./assembly";

export const defineConfig = defineConfigWith({ sources: PUBLIC_SOURCES });
