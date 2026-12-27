#!/usr/bin/env node
// 시험이 띄우는 명령 입구: 꾸러미의 명령 입구(bin/neuron.mjs)와 같은 로더로 시험 조립의 입구(example-entry.ts)를 돌린다
import { load } from "../../bin/load.mjs";

load(process.argv.includes("--declared") ? { tsconfig: false } : {});
await import("./example-entry.ts");
