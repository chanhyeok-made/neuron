/**
 * App Store Connect 도구: 판 상태 보기, 제출 전 검사, 빌드 붙이기, 심사 제출·거두기, 출시. 판·빌드는 인자로만 받고 쓸 때마다 되읽어 확인한다.
 * 세우기 없이 혼자 쓴다(dna-tools 꾸러미의 tools/asc): spec과 run(포트, 설정)을 내고, HTTP 어댑터는 adapters/http.ts
 */
import { argProblems, type ToolArgs, type ToolResult, type ToolSpec } from "../../contracts/tool";
import { type AscSettings, settingsProblems } from "./domain/model";
import type { AscPort } from "./ports";
import { ascCommands } from "./use-cases";

export type { AscSettings } from "./domain/model";
export type { AscPort } from "./ports";

const target = [{ name: "platform", say: "ios|mac", required: true }, { name: "version", say: "판, 예: 1.1.1", required: true }] as const;
const build = { name: "build", say: "빌드 번호", required: true } as const;

export const ascSpec: ToolSpec = {
  id: "asc",
  platform: "App Store Connect",
  settingsProblems,
  commands: [
    { name: "status", say: "판 상태·붙은 빌드·제출·언어별 스크린샷 수를 읽어요", approval: "none", args: target },
    { name: "check", say: "제출 전 검사(붙은 빌드가 --build이고 처리됨, 언어마다 문구, 스크린샷, App Clip, 열린 제출)", approval: "none", args: [...target, build] },
    { name: "attach", say: "판에 빌드를 붙이고 되읽어 확인해요", approval: "human", args: [...target, build] },
    { name: "submit", say: "검사를 모두 지나면 심사에 내고 되읽어 확인해요(하나라도 틀리면 내지 않아요)", approval: "human", args: [...target, build] },
    { name: "withdraw", say: "심사로 간 제출을 거둬요", approval: "human", args: target },
    { name: "release", say: "승인되어 출시를 기다리는 판을 출시해요(--build를 주면 붙은 빌드와 견줘요)", approval: "human", args: [...target, { name: "build", say: "빌드 번호" }] },
  ],
};

export function ascRun(port: AscPort, settings: AscSettings) {
  const cmds = ascCommands(port, settings);
  return async (command: string, args: ToolArgs): Promise<ToolResult> => {
    const ps = argProblems(ascSpec, command, args);
    if (ps.length) return { ok: false, lines: ps };
    return cmds[command as keyof typeof cmds](args);
  };
}
