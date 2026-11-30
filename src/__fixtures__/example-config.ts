/**
 * 시험 받침: 칸을 고루 채운 보기 선언(중립 값). 선언의 칸을 가르는 시험과 기능이 바라는 것을 세는 시험이 "칸이 다 찬 선언"으로 쓴다.
 * 우리 저장소의 선언은 우리 층이라 공개 트리에 없다: 그 선언 자체를 보는 시험은 src/our에 둔다
 */
import type { DnaConfig } from "../frame";

const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

export const EXAMPLE_CONFIG: DnaConfig = {
  project: { name: "example-dna", about: "보기 프로젝트" },
  context: { split: true },
  intent: {
    source: { origin: "https://ikie.app", docPath: "/api/v1/agent/docs/{id}", rowsPath: "/api/v1/agent/docs/{id}/rows?body=true", header: "x-ikie-key", keyEnv: "IKIE_AGENT_KEY" },
    dir: ".dna/intents",
    home: id(1),
    space: id(2),
    changelog: id(3),
    docs: [
      { topic: "context", doc: id(4), layer: "context" },
      { topic: "spec", doc: id(5), layer: "spec" },
      { topic: "principles-data", doc: id(6) },
      { topic: "principles-code", doc: id(7) },
      { topic: "example", doc: id(8), layer: "rule" },
    ],
    code: { roots: ["src"], test: "\\.test\\.ts$" },
    owns: ["meta", "principles-data", "principles-code"],
  },
  worklog: { docs: { name: "example-dna 작업 기록", id: id(9) } },
  session: { memory: { doc: id(10), appendPath: "/api/v1/docs/{id}/append", readPath: "/api/v1/docs/{id}?children=false" } },
  feedback: { inbox: id(11) },
  routines: { retro: { conv: "0000000000000000a001", at: "10:47+09:00", method: id(12) } },
  metrics: {},
  ci: { provider: "github", update: false },
  products: { table: id(13) },
  contracts: { example: ["src/contracts/harness.ts"] },
  floor: { checks: { typecheck: { run: "npx --no-install tsc", needs: { node_modules: "npm ci" }, paths: ["src/**"] } } },
} as DnaConfig;
