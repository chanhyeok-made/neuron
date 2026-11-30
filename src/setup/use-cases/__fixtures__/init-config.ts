/** init 시험 받침(시험만 쓴다): init이 쓴 선언을 실제로 불러오는 길, 시험 조립의 꾸러미 사본, 옛 판이 읽는 메모리 길 칸 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { DnaConfig } from "../../domain/config";
import { DECLARATION_IMPORT } from "../../domain/pin";
import { CONFIG_FILE } from "../init";

/** 이 저장소 뿌리 */
export const here = new URL("../../../../", import.meta.url).pathname;
export const OLD_MEMORY = { appendPath: "/api/v1/docs/{id}/append", readPath: "/api/v1/docs/{id}?children=false" };

/** 시험 조립이 싣는 꾸러미 사본: 전역 사본(intents/)은 보기 조직의 문서 id로 쓴 받침(src/__fixtures__/bundled), 나머지(package.json)는 이 꾸러미 것 */
const BUNDLE = new URL("../../../__fixtures__/bundled/", import.meta.url).pathname;
export const EXAMPLE_BUNDLE = { read: (p: string) => { try { return readFileSync(join(p.startsWith("intents/") ? BUNDLE : here, p), "utf8"); } catch { return null; } } };

/** 선언의 dna 꾸러미 가져오기를 시험 조립의 선언 문(src/__fixtures__/example-assembly.ts defineConfig)으로: 틀의 시험은 꾸러미 본 문(조직마다 고른다)에 기대지 않는다 */
const EXAMPLE_DOOR = pathToFileURL(new URL("../../../__fixtures__/example-assembly.ts", import.meta.url).pathname).href;

/** init이 쓴 선언을 실제로 불러온다(꾸러미 가져오기만 시험 조립의 문으로 바꿔, 저장소 안 임시 폴더에) */
export async function load(text: string): Promise<DnaConfig> {
  const dir = mkdtempSync(join(here, ".tmp-init-"));
  const door = text.split(`from '${DECLARATION_IMPORT}'`).join(`from '${EXAMPLE_DOOR}'`);
  try { writeFileSync(join(dir, CONFIG_FILE), door); return (await import(pathToFileURL(join(dir, CONFIG_FILE)).href)).default; } finally { rmSync(dir, { recursive: true, force: true }); }
}
