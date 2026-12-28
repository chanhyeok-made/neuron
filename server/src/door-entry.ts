/**
 * 서버 그리기가 여는 입구 고르기(포트 하나): 명령 neuron과 같은 문 고르기(src/door.ts, 꾸러미 뿌리의 층 표)로 입구를 가져온다.
 * 꾸러미 src는 늦게(동적 import) 가져온다: 이미지 묶음(server/scripts/build.ts)은 그것을 묶지 않고 실행 때 tsx로 가져오는데, 정적 import는 tsx를 붙이기 전에 풀린다
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import type { CliEntry } from "../../src/frame";

export async function pickedEntry(root: string): Promise<CliEntry> {
  const { doorAt, doorUrl } = await import("../../src/door");
  const pick = doorAt(root);
  if (!pick.ok) throw new Error(pick.message);
  const entry = ((await import(doorUrl(pick.door.entry, root))) as { default?: CliEntry }).default;
  if (!entry || typeof entry.assembly !== "function") throw new Error(`${pick.door.entry}가 입구(org·assembly)를 기본 내보내기로 내지 않아요`);
  return entry;
}
