/**
 * 플랫폼 도구와 세우기가 만나는 유일한 곳(모양만). 도구는 자기 명령과 그 명령에 사람의 허락이 필요한지를 여기 모양으로 알리고,
 * 세우기는 이 값을 받아 에이전트 허락·지시 글을 만든다. 둘은 서로를 가져오지 않는다(조립 지점이 값을 넘긴다).
 * 도구는 세우기 없이도 혼자 쓴다(npx neuron tool, 또는 tools 꾸러미(dna-tools)의 tools/<id>)
 */
import { NEURON_CLI } from "./cli";

/** none: 에이전트가 묻지 않고 해도 된다. human: 사람이 이 일을 하라고 한 줄을 써야 한다(심사 제출·출시처럼 되돌리기 어려운 일) */
export type Approval = "none" | "human";

export type ToolArg = { name: string; say: string; required?: boolean };
export type ToolCommand = { name: string; say: string; approval: Approval; args?: readonly ToolArg[] };

export type ToolSpec = {
  /** 선언의 tools에 쓰는 이름 */
  id: string;
  /** 어느 플랫폼의 도구인가(App Store Connect, Vercel …) */
  platform: string;
  commands: readonly ToolCommand[];
  /** 선언의 tools.<id>에 둔 설정의 검사(순수). 틀린 곳마다 한 줄 */
  settingsProblems?(settings: unknown): string[];
};

/** 명령의 결과: ok가 아니면 문이 실패 코드로 끝낸다. lines는 사람이 읽는 글 */
export type ToolResult = { ok: boolean; lines: readonly string[] };
export type ToolArgs = Readonly<Record<string, string>>;
export type ToolRun = (command: string, args: ToolArgs) => Promise<ToolResult>;

/** 에이전트가 부르는 모양: npx neuron tool <id> <명령> … */
export const toolCommandLine = (t: ToolSpec, c: ToolCommand) => `${NEURON_CLI} tool ${t.id} ${c.name}`;

/** 명령과 인자 검사(순수): 모르는 명령, 빠진 인자, 모르는 인자 */
export function argProblems(t: ToolSpec, command: string, args: ToolArgs): string[] {
  const c = t.commands.find((x) => x.name === command);
  if (!c) return [`모르는 명령 ${command}(있는 것: ${t.commands.map((x) => x.name).join(", ")})`];
  const known = new Set((c.args ?? []).map((a) => a.name));
  return [
    ...(c.args ?? []).filter((a) => a.required && !args[a.name]).map((a) => `--${a.name}이 필요해요(${a.say})`),
    ...Object.keys(args).filter((k) => !known.has(k)).map((k) => `모르는 인자 --${k}`),
  ];
}

/** 명령 도움말(순수) */
export const toolHelp = (t: ToolSpec) => [
  `${t.platform} (${t.id})`,
  ...t.commands.map((c) => `  ${c.name} ${(c.args ?? []).map((a) => (a.required ? `--${a.name} <${a.say}>` : `[--${a.name} <${a.say}>]`)).join(" ")}\n      ${c.say}${c.approval === "human" ? " (사람의 허락 한 줄이 필요해요)" : ""}`),
];
