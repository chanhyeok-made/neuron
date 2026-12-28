/**
 * 명령의 문 고르기(경계): 이 꾸러미 뿌리의 층 표(src/<층>/frame.json)를 읽어 고르기(contracts/door pickDoor)에 넘기고, 고른 문의 파일이 있는지 본다.
 * 명령 입구(src/door-cli.ts)와 선언의 입구(src/index.ts)가 같이 쓴다. 층 표 목록은 framework-names의 한 곳(layerTablePaths)에서 받는다
 * @intent principle:data.fail-loudly@1 principle:meta.one-source@3
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type DoorPick, pickDoor, type TableRead } from "./contracts/door";
import { layerTablePaths } from "./framework-names";
import { PRODUCT } from "./contracts/neuron-package";

/** 이 꾸러미의 뿌리(src의 위) */
export const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));

/** 이 뿌리에서 고른 문: 고른 문의 파일이 없으면 멈출 글 */
export function doorAt(root: string = PACKAGE_ROOT): DoorPick {
  const reads: TableRead[] = layerTablePaths(root).map((path) => {
    try { return { path, text: readFileSync(join(root, path), "utf8") }; } catch (e) { return { path, error: (e as { code?: string })?.code ?? String(e) }; }
  });
  const pick = pickDoor(reads);
  if (!pick.ok) return pick;
  const missing = [pick.door.entry, pick.door.config].filter((f) => !existsSync(join(root, f)));
  return missing.length ? { ok: false, message: `${PRODUCT} 문을 고르지 못했어요: ${pick.from ?? "보기 문"}의 문 파일이 없어요(${missing.join(", ")})` } : pick;
}

/** 고른 문의 모듈 주소 */
export const doorUrl = (file: string, root: string = PACKAGE_ROOT): string => pathToFileURL(join(root, file)).href;
