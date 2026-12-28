/**
 * 명령 neuron의 입구(틀): 꾸러미 안의 층 표가 둔 문을 골라(src/door.ts) 그 입구(CliEntry)로 틀의 문(src/frame.ts runCli)을 연다. bin/neuron.mjs가 이 파일을 부른다.
 * 우리 층이 있는 꾸러미는 우리 층 표의 문, 틀만 받은 트리는 보기 문(src/example)으로 돈다. 고르지 못하면 짐작하지 않고 멈춘다
 * @intent principle:data.fail-loudly@1 rule:neuron.abstract-first@1 principle:meta.layers@4
 */
import { DOOR_PICKED_SLOT, doorLine } from "./contracts/door";
import { doorAt, doorUrl } from "./door";
import { type CliEntry, runCli } from "./frame";
import { PRODUCT } from "./contracts/neuron-package";

const pick = doorAt();
if (!pick.ok) {
  process.stderr.write(`${pick.message}\n`);
  process.exit(1);
}
const entry = ((await import(doorUrl(pick.door.entry))) as { default?: CliEntry }).default;
if (!entry || typeof entry.assembly !== "function") {
  process.stderr.write(`${PRODUCT} 문을 열지 못했어요: ${pick.door.entry}가 기본 내보내기(export default)로 입구(org·assembly)를 내지 않아요\n`);
  process.exit(1);
}
(globalThis as Record<symbol, unknown>)[Symbol.for(DOOR_PICKED_SLOT)] = doorLine(pick);
await runCli(entry);
