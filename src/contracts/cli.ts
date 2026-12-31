/**
 * 문(cli)이 받는 --이름을 명령마다 한 곳에 선언하고, 모르는 것은 조용히 넘기지 않고 멈춘다 @intent principle:data.fail-loudly@1
 * 2026-11-06: --to를 모르는 옛 판이 `feedback ... --to dna`를 받아 깃발을 버리고 이 저장소 제보함에 넣었다(neuron 제보함에 안 보여 권한 사고로 제보됐다).
 * 값을 받는 이름(options)과 값 없는 깃발(flags)을 나눈다: 깃발 뒤의 말은 명령의 말이다. tool은 도구마다 이름이 달라 무엇이든 받는다(도구가 스스로 본다)
 */

// neuron 명령을 부르는 글은 cli-name.ts 한 곳(사본이 명령 표 없이 그것만 가져가게), 여기서는 다시 내보내기만 한다
import { NEURON_CLI } from "./cli-name";
import { PRODUCT } from "./neuron-package";
export { NEURON_CLI };

/**
 * 선언 없는 자리(저장소 없이 세션 설정의 프로젝트 id로 세운 자리)에서도 도는 명령: 원천과 이 세션 자리만 읽고 쓴다.
 * 세우기(prepare·env·selftest)와, 지시 글이 부르는 원천 명령(의도 읽기·제안·샌 규칙·돌아보기·재기·프로젝트 읽기·사람 말 판정).
 * 선언·저장소를 읽거나 쓰는 것(apply·plan·check·update·secrets·ci·tool·<부분> init)은 선언이 있는 자리에서만
 * (2026-11-10: 지시 글이 intent check를 말하는데 prepare·env만 돌았다)
 * render(sync·diff)는 prepare가 짓는 것을 neuron 길과 견주니 prepare가 도는 자리에서 같이 돈다(2026-12-09: 저장소 없는 자리 13곳에서 막혔다, 대화 63f5be317c5ed412f6fe)
 * graph는 읽기만 한다(2026-12-27: 선언을 걷은 저장소의 온톨로지가 읽던 의도 층이 막혔다, 대화 0039b942a51d0871ce2f)
 * source rows는 원천을 읽기만 한다(2026-12-27: project relink가 먼저 보라고 한 명령이 막혔다, 대화 74130db9e12bca7221cd 차례 8)
 * copies는 꾸러미에 실어 내보내는 원천 사본만 쓴다(그 문서의 주인 자리에서만 쓸 것이 있다)
 * routine(옛 이름 retro)은 이 번호의 전화 깨움과 그 대화만 읽는다(2026-12-27: 선언을 걷은 뒤 루틴 깨움이 시키는 첫 명령이 막혔다, 대화 541f668c652b1c260997)
 * floor는 저장소 뿌리의 floor.json이 바닥이다(선언이 없으면 문은 그 파일만 읽는다)
 */
export const BARE_COMMANDS: readonly string[] = ["prepare", "env", "selftest", "intent", "propose", "leak", "review", "metrics", "mcp", "project", "requires", "owner", "skills", "products", "worklog", "setup-key", "project-key", "project-docs", "rules", "install-hooks", "said", "render", "learn", "floor", "graph", "source", "copies", "routine", "retro", "shelf", "receive", "pack"];

/** 명령(첫 두 말)이 선언 없는 자리에서 도는가: <부분> init은 선언에 쓰니 아니다 */
export const runsBare = (words: readonly string[]): boolean => BARE_COMMANDS.includes(words[0] ?? "") && words[1] !== "init";

export type CliOptions = { options: readonly string[]; flags: readonly string[] };

/** 어느 명령에서나 받는 것 */
/** declared: 선언 파일을 실행하지 않고 읽을 선언 JSON(neuron declared --json이 낸 것). 가두기 밖에서 도는 준비가 일터 코드를 돌리지 않게 */
export const CLI_COMMON = { options: ["root", "config", "declared"], flags: [] } as const satisfies CliOptions;

/**
 * 명령(첫 말)마다 받는 것. 여기 없는 명령은 공통만 받는다.
 * 이름은 글자 그대로 두어 문이 읽는 --이름(CliOptionName)을 여기서 만든다: 표에 없는 이름은 문에서 읽을 수 없다
 * (2026-11-10 #308: 문은 --at을 읽는데 표에 없어 `neuron leak --at`이 멈췄다. 두 곳에 적은 이름이 어긋났다)
 */
export const CLI_COMMANDS = {
  secrets: { options: ["repo"], flags: ["force"] },
  graph: { options: [], flags: ["json"] },
  until: { options: [], flags: [] }, // 지울 날(@until) 지난 표시만 막기: 선언·프로젝트 없이도 돈다(BARE_COMMANDS보다 먼저 답한다)
  update: { options: ["out"], flags: ["major"] },
  leak: { options: ["cause", "at", "ref", "fixed", "fixed-at"], flags: [] },
  review: { options: ["session"], flags: [] },
  metrics: { options: ["days", "rule"], flags: [] },
  propose: { options: ["link", "notes", "repo", "said", "said-via"], flags: [] }, // propose list | propose show <id> | propose close <id> --notes · --said <대화>#<차례>: 이 제안을 낳은 사람 글(contracts/said)
  // 걷은 명령(아무것도 하지 않고 제보 내는 법을 알리며 실패한다): 옛 부름의 깃발을 모르는 깃발로 막으면 그 안내가 보이지 않아 옛 깃발을 남긴다
  feedback: { options: ["kind", "link", "notes", "from", "to", "rule", "cause", "fixed-at"], flags: ["all"] },
  prepare: { options: [], flags: ["hook", "fresh", "loads", "json"] },
  ci: { options: ["outcome", "woke"], flags: ["merged"] },
  selftest: { options: [], flags: ["json", "no-launch"] },
  requires: { options: [], flags: ["json", "tools", "fresh"] },
  // tests [--runner vitest|node|go|swift|xcodebuild [--scheme <이름>] [--destination <글>]] [--over <ms>] [--seeds 1,2|none] [--no-recheck] [--mutation <보고서>] [--all] [--json]: 시험 정리(느린 시험·홀로 못 서는 시험·덮는데 못 잡는 시험)
  tests: { options: ["runner", "scheme", "destination", "over", "seeds", "mutation"], flags: ["json", "all", "no-recheck"] },
  // eval <묶음 파일> [--before <글 파일|git:<ref>:<경로>>] [--after <…>] [--runs N] [--model <모델 id>] [--only id,id] [--concurrency N] [--max-usd <달러>] [--out <JSON 파일>] [--json]: 지시 글 재기(재는 글의 전·뒤 판을 진짜 모델 시나리오로, evals/)
  eval: { options: ["before", "after", "runs", "model", "only", "concurrency", "max-usd", "out"], flags: ["json"] },
  // floor [--all] [--again] [--ci [--changed]] [--report <파일>]: 검사 바닥 한 문(바뀐 경로로 검사를 고르고 같은 입력으로 통과한 검사는 다시 돌지 않고, 같은 입력으로 막힌 검사는 지난 실패를 보인다: --again이면 다시 돈다). --all은 모든 검사를 고르고, --ci는 모든 검사를 통과 기록 없이 돌린다(--changed면 바뀐 경로로 고른다). --only·--except는 검사를 여러 일에 나눌 때 이 판이 맡을 검사. --report는 검사별 결과 JSON, --plan은 돌리지 않고 고를 검사 JSON(src/floor)
  floor: { options: ["report", "only", "except"], flags: ["all", "again", "ci", "changed", "plan"] },
  // publish <꺼낸 폴더> --to <대상 git 주소> --as "<이름> <메일>" --source <원본 커밋 sha> [--source-name <원본> [--own <길,…>]] [--branch main] [--title <커밋 제목>]: 꺼낸 공개 트리를 대상 저장소의 새 커밋으로 넣기(src/publish, docs/publish.md)
  publish: { options: ["to", "as", "branch", "source", "title", "source-name", "own"], flags: [] },
  // home new <이름> [--source '<원천 선언 JSON>'] [--json]: 빈 곳에 neuron 집을 세우고 조직 값 home 칸을 낸다(원천 키, 키 없이 도는 원천은 키 없이, use-cases/neuron-home)
  home: { options: ["source"], flags: ["json"] },
  // start <이름> [--notion <쪽 주소>] [--at <폴더>] [--json]: 처음 쓰는 사람의 한 명령(집·조직 값 파일·프로젝트를 잇는다, src/start.ts)
  start: { options: ["notion", "at"], flags: ["json"] },
  // project [--json]: 이 자리의 프로젝트 읽기 · project new <이름> --number <번호> [--json]: 새 에이전트의 프로젝트를 대화 없이(설정 키, contracts/project NewProjectJson)
  places: { options: ["input"], flags: ["json"] },
  // project new … --group <묶음 이름>: 세우면서 주제 묶음을 받게 한다
  project: { options: ["number", "group"], flags: ["json", "clear"] },
  "setup-key": { options: ["work", "name"], flags: [] },
  // project-key [--read <프로젝트>:<부분>=<id>]…: 이미 선 프로젝트 키를 키 요청으로 다시 받을 몸(남의 규칙 읽기 포함). project-key check: 이 자리 키가 모양과 맞나
  "project-key": { options: ["name", "read"], flags: ["json"] },
  // project-docs <프로젝트> [<문서 id>:<동작>… | --clear] --why <까닭> [--approval <대화>#<차례>] [--link <근거>]: 목록 칸 "받는 문서"(그 프로젝트의 키 몸에 더할 남의 문서·자리) 보기·바꾸기, 바꾸면 바뀐 기록에 행 하나
  "project-docs": { options: ["why", "approval", "link"], flags: ["clear"] },
  // memory <start|context|end|mcp> [--book <책 id>]: 기억 책과 짝 맥락 책(책 id는 --book이나 NEURON_MEMORY_BOOK, 프로젝트 세션은 훅이 원천 메모리 문서 id를 넘긴다)
  memory: { options: ["book"], flags: [] },
  // source rows <문서 id>…: 원천 데이터베이스 문서의 칸과 행을 JSON으로(neuron 나란히 보기, 걸음 1b)
  source: { options: [], flags: [] },
  // render diff [--key-env <열쇠 환경 변수>] [--json]: 같은 선언·같은 compose를 지금 원천과 neuron 원천으로 돌려 그린 파일마다 견준다(걸음 2 새 그리기 나란히)
  // render compare [--key-env <열쇠 환경 변수>] [--json]: sync 뒤 diff를 돌려 수만 재기 render.compared로 남긴다
  // render diff --server: neuron 길을 자리에서 그리지 않고 neuron 서버 그리기(POST /v1/renders)로 받아 견준다(걸음 2 ②)
  render: { options: ["key-env", "approval"], flags: ["json", "server"] },
  // receive [--bundle] <프로젝트|묶음> ["<선반 행 id>:<깊이>[; 번호=…][; 태그=…][; 왜=…]"… ["빼기:<조직 규칙 id>[; 번호=…]; 왜=…"]… ["묶음:<묶음 행 id>[; 번호=…]"]… | --clear]: 목록 칸 "받는 선반"(받는 선반과 깊이, 뺀 조직 규칙, 받는 묶음, domain/receives) 보기·바꾸기. --bundle은 묶음 행(없으면 만든다)
  // receive --bundle: 고를 수 있는 묶음 목록 · receive --ask "<줄>"… --why "<까닭>" --link <근거>: 이 자리가 받고 싶은 줄을 신청 · receive --grant <신청 id>: 목록 주인이 허락(use-cases/receive-ask)
  receive: { options: ["why", "link", "grant"], flags: ["clear", "bundle", "ask"] },
  // shelf | shelf new <이름> | shelf remember <선반> "<줄>" [--when "<적용 조건>, …"] [--open "<열 때>"] | shelf show <선반> [<행 id 앞자리> | --when "<태그>, …"]: 선반 보기·세우기·메모리 한 줄·메모리 보기(use-cases/shelves)
  shelf: { options: ["when", "open"], flags: [] },
  // pack | pack show <묶음 id|이름> [<항목 id 앞자리>]: 이 에이전트가 켠 묶음과 쓰는 버전, 그 버전의 전문(docs/packs.md)
  pack: { options: [], flags: [] },
  // learn add "<무엇>" --open "<열 때>" --tags <낱말,…> --basis <근거> [--guess] | learn find <낱말,…> | learn missed <행 id 앞자리> --why <적지 않음|태그 안 맞음|실렸는데 안 엶> [--note <글>] | learn drop <행 id 앞자리> --why <까닭> [--by <고친 행>]
  // | learn words | learn word add <낱말> --axis <영역|관심> [--parent <위 낱말>] [--means <뜻>] [--same <같은 말,…>]: 선반 배움과 분류 표(use-cases/learn). 선반이 여럿이면 --shelf <선반>
  // | learn find --mine <낱말,…>: 이 프로젝트 메모리에서 찾기 | learn tag <메모리 행 id> <낱말,…>: 이 프로젝트 메모리에 태그 | learn up <메모리 행 id> --open "<열 때>" [--tags …] [--basis …] [--by <선반 배움 id>]: 메모리를 선반 배움으로 올리고 원래 행은 가리킴으로(use-cases/own-memory)
  learn: { options: ["open", "tags", "basis", "shelf", "why", "note", "axis", "parent", "means", "same", "by"], flags: ["guess", "mine"] },
  rules: { options: [], flags: ["json", "shared"] },
  // declared --json: 선언 파일을 풀어 JSON 한 줄로(가둔 채 돌려 밖의 명령에 --declared로 준다)
  declared: { options: [], flags: ["json"] },
  // install-hooks [--json]: 꾸러미 코드로 훅 놓기(일터의 .dna/agent.mjs를 실행하지 않는다). --json이면 끝에 세션이 쓰면 안 되는 파일(sealed)을 JSON 한 줄로
  "install-hooks": { options: [], flags: ["json"] },
  owner: { options: [], flags: ["json"] },
  // repos [--json]: 저장소마다 검사 바닥이 있나(프로젝트 목록의 저장소 칸을 따라 읽기만)
  repos: { options: [], flags: ["json"] },
  // copies: 꾸러미에 싣는 원천 사본(전역 문서·제품 표)만 다시 만든다
  copies: { options: [], flags: [] },
  // skills: 스킬 선반 목록(이름·판·주인·라이선스·출처·언제 쓰나), 꾸러미만 읽는다
  skills: { options: [], flags: [] },
  // intent add <주제> <id> | edit <id> | retire <id> | record <id> | log [<id>|init|seed]: 원천 의도 바꾸기와 바뀐 기록(--attr·--rel은 여러 번, --shelf <선반>이면 그 선반의 규칙·맥락에)
  intent: { options: ["title", "text", "why", "link", "approval", "attr", "rel", "moved-to", "said", "said-via", "shelf"], flags: [] },
  // said [<대화>#<차례> --not-rule --why <까닭> | --handed <넘긴 대화> | --intent <의도 id> | --proposal <제안 id>] [--conv <대화>] [--all]: 사람 말 판정(contracts/said)
  said: { options: ["why", "handed", "intent", "proposal", "conv", "said-via"], flags: ["not-rule", "all"] },
  // worklog tasks <on|off> | worklog waive --why <까닭> --approval <대화>#<차례> | worklog waive --off: 할 일 줄 켜고 끄기, 작업 기록 부분 빼기·되살리기(프로젝트 DB의 작업 기록 행)
  // worklog new "<부탁>" [--why <까닭>] | worklog note <id> "<글>" [--link <결과>]… [--done] | worklog find [<말>] | worklog show <id>: 작업 기록 묶음 아래 작업 문서(원천 포트로, 작업 기록 도구가 없는 원천의 길)
  worklog: { options: ["why", "approval", "link"], flags: ["off", "done"] },
  tool: "any",
} as const satisfies Record<string, CliOptions | "any">;

type Declared = Exclude<(typeof CLI_COMMANDS)[keyof typeof CLI_COMMANDS], "any">;
/** 문이 값을 읽을 수 있는 --이름: 공통과 명령 표에 적은 것만 */
export type CliOptionName = (typeof CLI_COMMON)["options"][number] | Declared["options"][number];

/** 문이 읽을 수 있는 값 없는 --이름: 명령 표에 적은 것만(2026-11-16 0.322.0: 문은 --no-recheck를 읽는데 표에 없어 `dna tests --no-recheck`가 멈췄다) */
export type CliFlagName = Declared["flags"][number];

/** 값 없는 깃발 모두(말을 가를 때: 깃발 뒤의 말은 그 깃발의 값이 아니다) */
export const CLI_FLAGS: ReadonlySet<string> = new Set(Object.values(CLI_COMMANDS).flatMap((c) => (c === "any" ? [] : c.flags)).map((f) => `--${f}`));

/** 이 명령이 모르는 --이름마다 한 줄(없으면 빈 목록) */
export function unknownOptions(command: string | undefined, argv: readonly string[]): string[] {
  const own: CliOptions | "any" | undefined = command ? (CLI_COMMANDS as Record<string, CliOptions | "any">)[command] : undefined;
  if (own === "any") return [];
  const known = new Set([...CLI_COMMON.options, ...CLI_COMMON.flags, ...(own?.options ?? []), ...(own?.flags ?? [])]);
  const names = argv.filter((a) => a.startsWith("--") && a.length > 2).map((a) => a.slice(2).split("=")[0]!);
  return [...new Set(names.filter((n) => !known.has(n)))].map((n) => {
    const can = [...known].map((k) => `--${k}`).join(" ");
    return `${PRODUCT} ${command ?? ""}에 없는 깃발이에요: --${n}(받는 것: ${can || "없음"}). 새 판의 깃발이면 \`${NEURON_CLI} update\`로 판을 올려요`;
  });
}
