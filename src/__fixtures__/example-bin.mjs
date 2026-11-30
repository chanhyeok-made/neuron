#!/usr/bin/env node
// 시험이 띄우는 명령 입구: 꾸러미의 명령 입구(bin/neuron.mjs)와 같이 tsx를 로더로만 붙여 시험 조립의 입구(example-entry.ts)를 돌린다
import { register as registerHooks } from "node:module";
import { register } from "tsx/esm/api";

register(process.argv.includes("--declared") ? { tsconfig: false } : {});
registerHooks("../../bin/alias.mjs", import.meta.url);
await import("./example-entry.ts");
