/**
 * 시험 조립으로 선 명령 입구(시험이 띄운다, example-bin.mjs가 부른다): 다른 조직이 자기 입구에서 하는 것과 같이 틀의 문(src/frame.ts runCli)만 부른다
 */
import { runCli } from "../frame";
import org from "./example-org.json" with { type: "json" };

// 시험이 EXAMPLE_ORG_PLAIN=1을 주면 neuron 없는 조직으로 선다: 선언의 원천 길(neuron이 없는 조직만 쓰는 길)을 시험한다
const { neuron: _neuron, ...plain } = org;
// 사본 뿌리는 시험 조직의 사본(bundled/: 시험 조직 id의 전역 사본과 주인 지도 기계 사본)
await runCli({ org: process.env.EXAMPLE_ORG_PLAIN ? plain : org, assembly: async () => (await import("./example-assembly")).EXAMPLE_ASSEMBLY, copies: new URL("./bundled/", import.meta.url) });
