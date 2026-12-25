/**
 * 자리 폴더의 입구가 keepPlace를 시작 훅까지 지키나(읽기만): 기기 디스패처와 같은 차례(PLACE_ENTRIES)로 첫 입구를 고르고,
 * 그 글을 keepPlaceReadyOf로 판정한다. 입구가 없거나 못 읽으면 unknown(전화 대화 7005a23f83fbdd1f6637 차례 13).
 */
import { existsSync, readFileSync } from "node:fs";
import { PLACE_ENTRIES, placeFileOf } from "../../contracts/place";
import { keepPlaceReadyOf } from "../../contracts/session-config";

export function keepPlaceReadyAt(placeDir: string): "yes" | "unknown" {
  const entry = placeFileOf(placeDir, PLACE_ENTRIES, existsSync);
  if (entry === null) return "unknown";
  let text: string | null = null;
  try {
    text = readFileSync(entry, "utf8");
  } catch {
    text = null;
  }
  return keepPlaceReadyOf(text);
}
