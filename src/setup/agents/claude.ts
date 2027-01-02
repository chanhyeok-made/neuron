/**
 * Claude Code: 지시는 세울 때 원천에서 만드는 CLAUDE.local.md(커밋하지 않는다, Claude가 CLAUDE.md와 함께 늘 싣는다), 훅·권한도 세울 때 만드는 .claude/settings.local.json(커밋하지 않는다),
 * 경로 규칙은 세울 때 만드는 .claude/rules/dna.local/<이름>.md(paths 머리말: 그 경로의 파일을 만질 때 Claude가 저절로 싣는다).
 * 커밋한 CLAUDE.md는 사람이 쓴 것만 남긴다(예전 판의 neuron 구간은 걷는다).
 * 커밋한 .claude/settings.json은 사람 것만 남긴다: 예전 판이 단 neuron 훅(명령으로 알아본다, MANAGED)과 neuron 허락을 걷고, 남은 것이 없으면 지운다(정적 0, ikie 9c9ab32c)
 */
import { blockParts, FRAME, guideOf, joinPieces, sectionPieces, type AgentAdapter, type AgentId, type AgentSetup, alwaysLoaded, NEURON_CLI, dropBlock, editJson, type FileEdit, handWritten, type HookShape, ignoreSessionFiles, INSTRUCTIONS_BLOCK, loadedFrom, type PathRule, renderSections, retireInstructions, type Section, setBlock, settingsHooks, sharedSectionsOf, skillPlacement } from "../../frame";
import { PRODUCT } from "../../frame";
export { MANAGED, settingsHooks } from "../../frame";
import { CLAUDE_LOCAL, CLAUDE_SETTINGS_LOCAL } from "../domain/harness/claude-code";

export { CLAUDE_LOCAL } from "../domain/harness/claude-code";


/**
 * 에이전트가 매 턴 목록으로 보는 이름과 설명: 스킬(SKILL.md)·하위 에이전트·명령 파일의 머리말 name·description.
 * 본문은 부를 때만 실리지만 이 목록은 세션마다 실려서 지시 글과 같은 예산에 센다(2026-11-05, 큰 스킬 묶음에서 늘 실리는 글의 절반을 넘었다)
 * 0.391.0에 틀 context에서 이 구현으로 옮김(Claude의 폴더 이름이라)
 */
export const LISTED_DIRS = [".claude/skills", ".claude/agents", ".claude/commands"] as const;
export function listingOf(path: string, text: string): string {
  if (path.startsWith(".claude/skills/") && !path.endsWith("/SKILL.md")) return "";
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1];
  if (!head) return "";
  const lines = head.split(/\r?\n/);
  const field = (key: string) => {
    const at = lines.findIndex((l) => l.startsWith(`${key}:`));
    if (at < 0) return "";
    const first = lines[at]!.slice(key.length + 1).trim();
    // 여러 줄 값(> | 또는 빈 값 뒤 들여쓴 줄)
    const rest = lines.slice(at + 1);
    const end = rest.findIndex((l) => !/^\s+\S/.test(l));
    const more = (end < 0 ? rest : rest.slice(0, end)).map((l) => l.trim());
    return [first.replace(/^[>|][-+]?$/, ""), ...more].filter(Boolean).join(" ").replace(/^["']|["']$/g, "");
  };
  const desc = field("description");
  return desc ? `${field("name")}: ${desc}` : "";
}

/** Claude Code가 훅 모양에 넘기는 것: 파일을 고치는 도구 이름 */
export const CLAUDE_HOOKS: HookShape = { provides: ["edits", "shell", "prompt", "loaded", "memory"], editTools: "Edit|MultiEdit|Write|NotebookEdit", shellTools: "Bash" };

/** Claude Code가 경로로 싣는 규칙 파일 폴더(세울 때 만들고 커밋하지 않는다): neuron이 만든 파일만 두고, 가운데 설정에서 사라진 경로 규칙의 파일은 지운다 */
export const RULES_DIR = ".claude/rules/dna.local";
export const ruleFileOf = (name: string) => `${RULES_DIR}/${name}.md`;
/** Claude Code가 저장소에서 읽는 스킬 폴더(스킬마다 <이름>/SKILL.md): 선반 스킬을 세울 때 여기 둔다(domain/skill-files.ts) */
export const SKILLS_DIR = ".claude/skills";
const skillsOf = (setup: AgentSetup, listed: Readonly<Record<string, readonly string[]>>) => skillPlacement("claude", SKILLS_DIR, setup.skills ?? [], listed[SKILLS_DIR] ?? []);
/** 예전 판이 커밋하던 경로 규칙 폴더: 남은 파일을 지운다 */
export const OLD_RULES_DIR = ".claude/rules/dna";

/** 경로 규칙 하나의 Claude 규칙 파일(paths 머리말 + 전문) */
export function ruleFile(r: PathRule): string {
  const paths = r.paths.map((p) => `  - ${JSON.stringify(p)}`).join("\n");
  return `---\npaths:\n${paths}\n---\n<!-- ${PRODUCT}이 원천 문서 ${r.doc} · 판 ${r.rev}에서 만들어요. 손으로 고치지 않아요: 원천에서 고치고 \`${NEURON_CLI} apply\` -->\n\n${r.body}\n`;
}

/** 경로 규칙 파일들과, 폴더에 남은(가운데 설정에서 사라진) 파일 지우기 */
function ruleEdits(rules: readonly PathRule[], listed: readonly string[]): FileEdit[] {
  const wanted = new Set(rules.map((r) => ruleFileOf(r.name)));
  return [
    ...rules.map((r) => ({ path: ruleFileOf(r.name), by: "claude", what: r.what, at: "session" as const, serves: "context" as const, next: () => ruleFile(r) })),
    ...listed.filter((p) => p.endsWith(".md") && !wanted.has(p)).map((path) => ({ path, by: "claude", what: "원천에서 사라진 경로 의도", at: "session" as const, serves: "context" as const, remove: true, next: () => "" })),
  ];
}

/**
 * Claude만 하는 일을 지시 글에 한 칸으로(이 어댑터가 실은 것에서 읽는다): 경로 규칙을 저절로 싣는 것, 제 메모리에 쓴 사실을 옮기는 훅.
 * 가운데 지시 글은 하네스를 모르므로 이 말은 CLAUDE.md에만 둔다
 */
function claudeNotes(setup: AgentSetup): Section[] {
  const lines = [
    setup.pathRules.length ? "- 그때 읽는 것 가운데 경로가 있는 것은 경로가 맞으면 .claude/rules에서 저절로 실려요." : "",
    setup.hooks.some((h) => h.needs?.includes("memory")) ? "- Claude 자기 메모리에 쓴 사실은 훅이 원천 메모리로 한 줄씩 옮겨요." : "",
  ].filter(Boolean);
  return lines.length ? [{ id: "claude", title: "Claude Code", from: guideOf("claude", "Claude Code"), body: lines.join("\n") }] : [];
}

const allowRules = (s: AgentSetup) => s.allow.map((c) => `Bash(${c}:*)`);

/** 차례를 지키며 이어진 같은 층(전역 scope global·프로젝트 몫)끼리 묶는다(순수) */
export function runsOf(sections: readonly Section[]): Section[][] {
  const runs: Section[][] = [];
  for (const x of sections) {
    const last = runs.at(-1);
    if (last && (last[0]!.scope === "global") === (x.scope === "global")) last.push(x);
    else runs.push([x]);
  }
  return runs;
}

/**
 * 사람이 쓴 AGENTS.md를 불러오는 줄(순수): Claude Code는 작업 폴더나 그 위에 CLAUDE.md·.claude/CLAUDE.md·CLAUDE.local.md가 하나라도 있으면 AGENTS.md를 스스로 읽지 않는다
 * (기본 claude-md-or-agents-md, 바꾸는 설정은 사용자·관리 설정에만 있다. code.claude.com/docs/en/memory#agents-md, 2026-11-24).
 * 그래서 세울 때 만드는 CLAUDE.local.md가 사람이 쓴 AGENTS.md만 있던 저장소에서 그 글을 가렸다(2026-11-24 대화 71db982e276d931e2da0, 여정 시험으로 잼).
 * 세우기 전에 Claude가 읽던 것을 그대로 두려고, 사람이 쓴 CLAUDE.md가 없고 AGENTS.md에 사람 글이 있을 때만 @AGENTS.md를 둔다(이미 실린 AGENTS.md는 Claude가 두 번 싣지 않는다)
 * @intent principle:meta.one-source@3
 */
export function agentsImportOf(files: Readonly<Record<string, string | null | undefined>>, head: string): string | null {
  const human = (path: string) => { const t = files[path]; return !!t && handWritten(dropBlock(t, INSTRUCTIONS_BLOCK), head); };
  return !human("CLAUDE.md") && !human(".claude/CLAUDE.md") && human("AGENTS.md") ? "@AGENTS.md" : null;
}

/** 커밋한 Claude 설정(사람 것): 예전 판은 neuron 훅·허락을 여기 두었다 */
export const CLAUDE_SETTINGS = ".claude/settings.json";

/**
 * 커밋한 설정에서 neuron 몫 걷기(순수): neuron 훅(MANAGED)과, 지금 세울 허락(neuron 명령·원천 허락)에 든 줄을 뺀다. 사람 것이 남지 않으면 파일째 지운다.
 * 원천 허락을 쓰던 저장소의 허락은 원천 행이 정본이라 세울 때 다시 생긴다
 */
export function retireSettings(now: string | null, setup: AgentSetup): FileEdit[] {
  if (now === null) return [];
  let j: Record<string, unknown>;
  try { j = JSON.parse(now) as Record<string, unknown>; } catch { return []; }
  const ours = permissionsOf({}, setup);
  const mine = new Set([...(ours.allow ?? []), ...allowRules(setup), ...(setup.permissions ? [...setup.permissions.deny, ...setup.permissions.ask] : [])]);
  const hooks = settingsHooks(j.hooks as Record<string, unknown> | undefined, [], CLAUDE_HOOKS);
  const perms = (j.permissions ?? {}) as Record<string, unknown>;
  const keptPerms = Object.fromEntries(Object.entries(perms).flatMap(([k, v]) => {
    if (!Array.isArray(v)) return [[k, v]];
    const rest = v.filter((x) => !(typeof x === "string" && mine.has(x)));
    return rest.length ? [[k, rest]] : [];
  }));
  const { hooks: _h, permissions: _p, ...others } = j;
  const next = { ...others, ...(Object.keys(keptPerms).length ? { permissions: keptPerms } : {}), ...(Object.keys(hooks).length ? { hooks } : {}) };
  const text = `${JSON.stringify(next, null, 2)}\n`;
  if (!Object.keys(next).length) return [{ path: CLAUDE_SETTINGS, by: "claude", what: `${PRODUCT}만 쓴 설정 지우기(훅·권한은 세울 때 원천에서)`, remove: true, next: () => "" }];
  return JSON.stringify(next) === JSON.stringify(j) ? [] : [{ path: CLAUDE_SETTINGS, by: "claude", what: `${PRODUCT} 훅·허락 걷기(세울 때 원천에서)`, next: () => text }];
}

/** 권한 목록: 원천(setup.permissions)이 있으면 그것 + neuron 명령으로 다시 쓰고(다른 칸은 그대로), 없으면 있는 허락에 neuron 명령만 더한다 */
export function permissionsOf(perms: { allow?: string[]; deny?: string[]; ask?: string[] }, setup: AgentSetup) {
  const p = setup.permissions;
  if (!p) return { ...perms, allow: [...new Set([...(perms.allow ?? []), ...allowRules(setup)])] };
  const { allow: _a, deny: _d, ask: _q, ...rest } = perms;
  return { ...rest, allow: [...new Set([...p.allow, ...allowRules(setup)])], ...(p.deny.length ? { deny: p.deny } : {}), ...(p.ask.length ? { ask: p.ask } : {}) };
}

export const claude: AgentAdapter = {
  id: "claude",
  // 지시 글은 커밋한 CLAUDE.md와 세울 때 만드는 CLAUDE.local.md를 함께 싣는다
  instructions: ["CLAUDE.md", CLAUDE_LOCAL],
  // .claude/rules 아래 paths 머리말이 없는 파일(세션마다 실린다. paths가 있는 것은 그 파일을 만질 때만이라 세지 않는다),
  // 스킬·하위 에이전트·명령의 이름과 설명(매 턴 목록으로 실린다, 본문은 부를 때만), 시작 훅이 넣는 글
  channels: (read, list, hookText) => {
    const rules = list(".claude/rules").filter((path) => path.endsWith(".md")).flatMap((path) => { const t = read(path); return t !== null && alwaysLoaded(t) ? [{ path, text: t }] : []; });
    const listed = LISTED_DIRS.flatMap((dir) => list(dir).filter((path) => path.endsWith(".md")).flatMap((path) => { const t = read(path); const l = t === null ? "" : listingOf(path, t); return l ? [{ path: `${path}(이름·설명)`, text: l }] : []; }));
    return [...loadedFrom("CLAUDE.md", read), ...loadedFrom(CLAUDE_LOCAL, read), ...rules, ...listed, ...hookText];
  },
  serves: ["claude-code"],
  permissions: true,
  hookShape: CLAUDE_HOOKS,
  wants: { dirs: [RULES_DIR, OLD_RULES_DIR, SKILLS_DIR], files: ["CLAUDE.md", ".claude/CLAUDE.md", "AGENTS.md", CLAUDE_SETTINGS] },
  needs: (setup, listed = {}) => skillsOf(setup, listed).needs,
  edits: (setup, project, _others: readonly AgentId[], listed = {}, files = {}, above) => {
    // 지시 글: 세울 때 원천에서(커밋하지 않는다). 하네스마다 제 파일에 전문을 둔다(다른 하네스 파일을 불러오지 않는다).
    // 세션 폴더가 자리 위면(저장소 여럿을 붙인 세션) 칸마다 세션 폴더의 지문 파일로 두고 부른다: Claude Code는 저장소 지시 파일을 그 저장소를 만질 때 싣고,
    // 부르는 파일은 경로마다 한 세션에 한 번만 싣는다(2026-11-13 2.1.322 가짜 모델 서버로 잼, 2.1.42도 같은 코드). 그래서 같은 메타 규칙·원칙은 한 번, 저장소마다 다른 칸은 그대로 실린다.
    // 파일마다 하네스가 머리글을 붙이므로 칸마다가 아니라 이어진 같은 층(전역·프로젝트)끼리 한 파일로 둔다(칸마다 두면 다른 프로젝트 둘에서 줄어든 것의 70%를 머리글이 먹었다)
    const sections = [...setup.sections, ...claudeNotes(setup)];
    const skills = skillsOf(setup, listed);
    const shared = sharedSectionsOf(runsOf(sections).map((run) => ({ id: run[0]!.scope === "global" ? "global" : project.name, pieces: sectionPieces(run) })), above, "claude");
    // 사람이 쓴 AGENTS.md를 맨 앞에(Codex의 AGENTS.override.md처럼 사람 글이 먼저)
    const human = agentsImportOf(files, `# ${project.name}`);
    const pieces = [...(human ? [{ text: human, from: FRAME }] : []), ...(shared ? [{ text: shared.body, from: FRAME }] : sectionPieces(sections))];
    const head = `# ${project.name}`;
    return [
    { path: CLAUDE_LOCAL, by: "claude", what: "지시 글(세울 때 원천에서)", at: "session" as const, serves: "context" as const, parts: blockParts(INSTRUCTIONS_BLOCK, pieces, [{ text: head, from: FRAME }]), next: (cur: string | null) => setBlock(cur, INSTRUCTIONS_BLOCK, joinPieces(pieces), head) },
    ...(shared?.edits ?? []),
    ...ruleEdits(setup.pathRules, listed[RULES_DIR] ?? []),
    ...retireInstructions("CLAUDE.md", "claude", files["CLAUDE.md"], `# ${project.name}`),
    ...(listed[OLD_RULES_DIR] ?? []).filter((p) => p.endsWith(".md")).map((path) => ({ path, by: "claude", what: "예전에 커밋한 경로 규칙(이제 세울 때 만든다)", remove: true, next: () => "" })),
    ...skills.edits,
    ignoreSessionFiles("claude", [CLAUDE_LOCAL, `${RULES_DIR}/`, CLAUDE_SETTINGS_LOCAL, ...skills.ignores]),
    {
      // 훅·권한: 세울 때 원천에서(커밋하지 않는다). 기기 디스패처도 이 파일의 훅 표를 그 자리에서 돌린다
      path: CLAUDE_SETTINGS_LOCAL, by: "claude", what: "훅·권한(세울 때 원천에서)", at: "session" as const, serves: "guard" as const,
      next: (cur) => editJson(cur, (j) => {
        const perms = (j.permissions ?? {}) as { allow?: string[]; deny?: string[]; ask?: string[] };
        const hooks = settingsHooks(j.hooks, setup.hooks, CLAUDE_HOOKS);
        const { hooks: _drop, ...rest } = j;
        return { ...rest, permissions: permissionsOf(perms, setup), ...(Object.keys(hooks).length ? { hooks } : {}) };
      }),
    },
    ...retireSettings(files[CLAUDE_SETTINGS] ?? null, setup),
    ];
  },
};
