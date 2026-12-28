/**
 * 주인 찾기 명령(<제품>-owner)의 입구: 꾸러미 <제품>-directory가 이 파일을 묶어 bin으로 낸다(src/packages.ts). 주인 지도의 기계 사본은 묶을 때 조직이 준 것을 함께 싣는다:
 * 묶은 파일 하나가 neuron·원천·키·전화망 없이 그 판의 표로 답한다. 할 일은 문(door.ts)에 있다
 * @intent principle:code.one-implementation@1 concept:product@2 principle:data.fail-loudly@1
 */
import { writeSync } from "node:fs";
import { ownerAnswer } from "./door";

/** 묶을 때(src/release.ts) 조직이 준 주인 지도의 기계 사본이 이 자리에 실린다(esbuild define). 이 파일은 어느 조직의 표인지 모른다 */
declare const NEURON_PRODUCTS_TABLE: unknown;
/** 묶을 때 실리는 제 명령 이름(<제품>-owner): 쓰는 법이 부른 이름으로 말한다. 묶지 않고 돌리면 꼬리만 */
declare const NEURON_COMMAND: string | undefined;
const command = typeof NEURON_COMMAND === "undefined" ? "owner" : NEURON_COMMAND;
// 묶지 않고 돌리면 표가 없다: 짐작하지 않고 "기계 사본이 없어요"로 실패한다(principle:data.fail-loudly)
const table = typeof NEURON_PRODUCTS_TABLE === "undefined" ? null : JSON.stringify(NEURON_PRODUCTS_TABLE);
const a = ownerAnswer(process.argv.slice(2), table, { none: `주인을 모르면 조정에게 물어요(\`${command} 조정\`). 표에 없는 제품이면 표에 더해 달라고 부탁해요`, cli: `${command} <말>` });
for (const l of a.err) writeSync(2, `${l}\n`);
if (a.out) writeSync(1, `${a.out}\n`);
process.exitCode = a.code;
