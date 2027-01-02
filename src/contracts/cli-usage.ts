/** 문(cli)의 쓰는 법 글. cli.ts와 나눈 까닭: 도구만 옮기는 사본이 cli.ts를 가져가서, 거기 두면 메모리·분류 표 계약까지 따라간다(setup/domain/copy.test.ts) */
import { NEURON_CLI } from "./cli-name";
import { REMEMBER_MAX } from "./memory";
import { MISSED_WHY } from "./vocab";

/** 아래 명령마다 깃발이 다른 명령의 쓰는 법: 틀렸을 때의 글과 --help가 같은 글을 쓴다 */
export const CLI_USAGE = {
  shelf: `쓰는 법: ${NEURON_CLI} shelf [new <이름> | remember <선반> "<줄>" [--when …] [--open …] | show <선반> [<행 id 앞자리> | --when "<태그>, …"]]`,
  learn: `쓰는 법: ${NEURON_CLI} learn [add "<무엇>" --open "<열 때>" --tags <낱말,…> --basis <근거> [--guess] (무엇과 열 때는 ${REMEMBER_MAX}자까지, 태그는 learn words에 있는 낱말만) | find <낱말,…> | missed <행 id 앞자리> --why "<${Object.values(MISSED_WHY).join("|")}>" [--note <글>] | drop <행 id 앞자리> --why <까닭> [--by <고친 행 id 앞자리>] | find --mine <낱말,…> | tag <메모리 행 id> <낱말,…> | up <메모리 행 id> --open "<열 때>" [--tags <낱말,…>] [--basis <근거>] [--by <선반 배움 id>] (메모리를 선반으로: 모든 프로젝트가 읽어도 되는 것만) | words | word add <낱말> --axis <영역|관심> [--parent <위>] [--means <뜻>] [--same <같은 말,…>]] [--shelf <선반>]`,
} as const;

/**
 * --help의 답: 명령을 주면 그 명령의 쓰는 법만(CLI_USAGE, 없으면 전체 글에서 그 명령의 조각), 명령이 없거나 전체 글에도 없으면 전체 글.
 * 전체 글의 조각은 괄호 밖의 " | "로 나뉜다
 */
export function usageOf(command: string | undefined, all: string): string {
  if (!command) return all;
  if (Object.hasOwn(CLI_USAGE, command)) return CLI_USAGE[command as keyof typeof CLI_USAGE];
  const parts: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < all.length; i++) {
    if ("[<(".includes(all[i]!)) depth++;
    else if ("]>)".includes(all[i]!)) depth--;
    else if (depth === 0 && all.startsWith(" | ", i)) { parts.push(all.slice(from, i)); from = i + 3; }
  }
  parts.push(all.slice(from));
  const own = parts.map((p) => p.replace(/^명령: /, "").trim()).filter((p) => p.split(/[\s(|]/)[0] === command);
  return own.length ? `쓰는 법: ${own.map((p) => `${NEURON_CLI} ${p}`).join("\n        ")}` : all;
}
