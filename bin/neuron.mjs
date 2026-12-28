#!/usr/bin/env node
// 명령 neuron의 입구(틀): 로더(load.mjs)를 붙여 문 고르기(src/door-cli.ts)를 돌린다. 꾸러미 안의 층 표가 둔 문(우리 층이면 우리 입구, 층 표가 없으면 보기 문)으로 틀의 문(src/frame.ts runCli)을 연다.
// tsx 명령(CLI)은 늘 IPC 소켓을 /tmp에 열어서, 소켓을 막는 샌드박스(Codex 클라우드)에서 EPERM으로 죽었다(2026-11-06): 로더로만 쓴다
import { load } from "./load.mjs";

// 선언을 데이터로 받으면(--declared, 가두기 밖의 준비) 일터의 tsconfig.json을 읽지 않는다: 그 paths가 가져오기를 돌릴 수 있다(전화 대화 6b030d757eaf28ccc22b 차례 14)
load(process.argv.includes("--declared") ? { tsconfig: false } : {});
await import("../src/door-cli.ts");
