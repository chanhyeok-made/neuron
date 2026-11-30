/**
 * 가짜 조립으로 선 명령 입구(시험이 띄운다): 다른 조직이 자기 입구에서 하는 것과 같이 틀의 문(src/frame.ts runCli)만 부른다
 */
import { runCli } from "../frame";
import { FAKE_ASSEMBLY, FAKE_ORG } from "./fake-assembly";

await runCli({ org: FAKE_ORG, assembly: async () => FAKE_ASSEMBLY });
