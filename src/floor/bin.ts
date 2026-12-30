/**
 * neuron-floor 명령의 입구: 꾸러미 neuron-floor가 이 파일을 묶어 bin으로 낸다(src/packages.ts). 할 일은 문(door.ts)에 있다
 * @intent principle:code.one-implementation@1
 */
import { writeSync } from "node:fs";
import { floorDoor } from "./door";

process.exitCode = await floorDoor(process.argv.slice(2), process.cwd(), process.env, { out: (t) => writeSync(1, `${t}\n`), err: (l) => process.stderr.write(`${l}\n`) });
