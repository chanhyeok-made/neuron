/**
 * 조직 값을 주지 않는 입구(시험이 띄운다): 틀만 받은 설치처럼 기본 조직이 없다(org: null). 원천 종류는 키 없이 도는 파일 원천 하나
 * (조직 값 없이 home new가 집을 세울 곳). 나머지 조립은 가짜 조립 그대로다
 */
import { FILE_SOURCE, runCli } from "../frame";
import { FAKE_ASSEMBLY } from "./fake-assembly";

await runCli({ org: null, assembly: async () => ({ ...FAKE_ASSEMBLY, sources: { default: "file", trusted: [], kinds: { file: FILE_SOURCE } } }) });
