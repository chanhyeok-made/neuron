/**
 * 작업 기록: 훅 묶음은 작업 기록 구현이 내는 것을 그대로 깔고(규칙의 원천은 그 구현이다, 여기서 다시 쓰지 않는다), 작업 캘린더·문서 묶음을 지시에 알린다.
 * 훅은 Claude Code의 훅 입력을 읽어 Claude에만 단다. 다른 에이전트는 같은 규칙을 작업 기록 도구 read_guide와 지시 글로 받는다.
 * 어느 구현인지는 원천 종류의 줄이 정하고(조립의 원천 표, 그 종류의 worklog 칸), 이 모듈은 그 자리의 모양(setup/domain/worklog-tool WorklogTool)만 안다.
 * 열린 일 도구와 그 절의 글은 조립의 openWork가 고른다
 * @intent rule:neuron.worklog-bundle@2 rule:neuron.abstract-first@1
 */
import { guideOf } from "../domain/origins";
import { assembly, sources } from "../../assembly";
import { ignoreSessionFiles } from "../domain/session-files";
import { type NeuronConfig, worklogTasks } from "../domain/config";
import { productSpaceOf, type Facts } from "../domain/facts";
import type { Contribution, NeuronModule, Need } from "../domain/module";
import type { Hook, HookEvent } from "../domain/setup";
import { ownOf } from "../../contracts/own";
import { NEURON_CLI } from "../../contracts/cli";
import type { WorklogTool } from "../domain/worklog-tool";
import { PRODUCT } from "../../contracts/neuron-package";

/**
 * 작업 기록 부분이 없는 원천 프로젝트(저장소 없이 세운 자리 등): 할 일·문서 규칙은 없고 작업 문서 신호(docs·docs-stop)만 단다.
 * 신호는 열쇠와 대화(전화기의 대화 환경 변수)만 보는 세션 신호라 작업 기록 부분과 따로 돈다(묶음의 훅 스크립트: 키가 없으면 바로 끝난다). 예전엔 부분이 없으면 묶음을 통째로 안 깔아
 * 조정·인프라 주인 자리에서 문서를 고쳐도 신호가 0이었다(2026-11-16 전화 대화 88808df18635680b1219)
 */
export const signalsOnly = (c: NeuronConfig): boolean => !c.worklog && !!c.intent?.home && !!workToolOf(c);
/**
 * 작업 기록 도구의 역할 이름(원천 종류가 정한다, SourceKind.workTool): 없으면 그 원천에 작업 문서를 쓸 도구가 없어 훅 묶음·키·도구·지시 절을 달지 않는다.
 * 예전엔 원천 종류와 상관없이 작업 기록 훅 묶음과 원천 키 할 일을 내, 파일 원천 조직이 그 구현의 계정 없이 끝낼 수 없었다(대화 76bf7680a066959c2b71 차례 19)
 */
export const workToolOf = (c: NeuronConfig): string | null => sources().workToolOfKind(c.intent?.source.kind);
/** 원천 종류가 단 작업 기록 구현(작업 기록 도구가 없으면 null) */
const toolOf = (c: NeuronConfig): WorklogTool | null => sources().worklogToolOf(c.intent?.source.kind);
/** 세션을 열 때 작업 기록 묶음이 글을 넣는 훅 표의 자리(세션 통로 검사가 읽는다): 작업 기록을 쓰지 않으면 null */
export const worklogStartHook = (c: NeuronConfig): string | null => { const t = c.worklog ? toolOf(c) : null; return t ? `${t.packDir}/${t.startFile}` : null; };
const packFiles = (c: NeuronConfig, t: WorklogTool): readonly string[] => (worklogTasks(c) || signalsOnly(c) ? t.packFiles : [...t.packFiles, ...t.docsPackFiles]);
/** 작업 기록 묶음의 자리와 파일(걸음 6c 나란히: 도구가 neuron에 낸 훅 항목 가운데 이 묶음의 것을 고른다) */
export const worklogPackOf = (c: NeuronConfig): { by: "worklog"; dir: string; files: readonly string[] } | null => { const t = toolOf(c); return t ? { by: "worklog", dir: t.packDir, files: packFiles(c, t) } : null; };
/** 구현이 스스로 다는 훅(WorklogTool.own): 판정 묶음이 아니라 알림이라 judge가 없다. 훅 명령은 자리 뿌리를 앞에 붙이므로(hook-settings command) run은 파일 길만이고, 파일은 첫 줄(#!)과 실행 권한으로 스스로 돈다 */
const ownHooksOf = (t: WorklogTool): Hook[] => (t.own?.afterTool ?? []).map((h) => ({ by: "worklog", event: "after-tool" as const, run: `${t.packDir}/${h.run}`, tools: h.tools, timeoutSec: 10 }));
const originOf = (c: NeuronConfig, t: WorklogTool) => c.worklog?.origin ?? t.origin;
const packUrl = (c: NeuronConfig, t: WorklogTool, f: string) => `${originOf(c, t)}/agent/${f}`;

/** 받은 묶음(모두 받았을 때만) */
function packOf(c: NeuronConfig, t: WorklogTool, f: Facts): Record<string, string> | null {
  const got = packFiles(c, t).map((n) => [n, f.remote[packUrl(c, t, n)] ?? null] as const);
  return got.every(([, t]) => t !== null) ? (Object.fromEntries(got) as Record<string, string>) : null;
}

/**
 * 작업 문서 밖의 내 문서를 둘 곳(순수): 제품 공간을 알면 그 공간에 만들라고 한 줄. 원천 키는 제품 공간에만 문서 쓰기가 있어(domain/key-shape repoKeyOrder),
 * 부모·공간 없이 만든 문서(개인 문서)는 key_scope로 막힌다. 2026-11-16 한 소비 저장소가 주간 재기 문서를 그렇게 만들다 막혔다(전화 대화 64336b31ba21a6f5ed2b)
 * @intent rule:neuron.one-click@1
 */
export function ownDocsLine(c: NeuronConfig, f: Pick<Facts, "keySpaces">, t?: WorklogTool): string | null {
  const space = productSpaceOf(c.intent, f);
  if (t?.say.ownDocs) return t.say.ownDocs(space ?? null);
  return space ? `- 작업 문서 밖의 내 문서(재기·설계 글 등)는 제품 공간(${space})에 만들어요: create_doc에 spaceId(맨 위)나 그 공간 문서의 parentId를 줘요. 둘 다 없이 만들면 개인 문서라 원천 키가 막아요(key_scope).` : null;
}

/** 묶음의 hooks.json은 Claude Code 훅 모양이다: 그 때 이름 → 가운데 때 */
const PACK_EVENTS: Readonly<Record<string, HookEvent>> = { SessionStart: "session-start", UserPromptSubmit: "user-prompt", PreToolUse: "before-tool", PostToolUse: "after-tool", Stop: "stop" };
type PackEntry = { matcher?: string; hooks?: { type?: string; command?: string; async?: boolean; timeout?: number }[] };

/**
 * 묶음의 hooks.json을 가운데 훅으로(순수). 때·도구 이름·시간 한도·async는 작업 기록 구현이 정하고 neuron은 옮기기만 한다(다시 적지 않는다).
 * 모르는 때나 묶음 밖을 부르는 명령은 지어내지 않고 까닭으로 돌려준다
 * @intent principle:code.one-implementation@1 rule:neuron.fix-generator@1
 */
export function packHooks(t: WorklogTool, hooksJson: string, env?: Hook["env"]): { hooks: Hook[]; problems: string[] } {
  let j: Record<string, PackEntry[]>;
  try { j = JSON.parse(hooksJson) as Record<string, PackEntry[]>; } catch { return { hooks: [], problems: [`${t.say.pack}의 hooks.json을 읽지 못했어요(JSON이 아니에요)`] }; }
  const hooks: Hook[] = [];
  const problems: string[] = [];
  for (const [name, entries] of Object.entries(j)) {
    const event = ownOf(PACK_EVENTS, name);
    if (!event) { problems.push(`${t.say.pack}의 때 ${name}를 ${PRODUCT}이 몰라요: 이 훅은 달지 않아요`); continue; }
    for (const e of entries ?? []) {
      for (const h of e.hooks ?? []) {
        const cmd = h.command ?? "";
        if (h.type !== "command" || !t.packHome.test(cmd)) { problems.push(`${t.say.pack}의 ${name} 훅이 묶음 밖을 불러요(${cmd || h.type}): 이 훅은 달지 않아요`); continue; }
        // env를 주는 것은 할 일 줄을 끌 때뿐이다(tasksOffEnv): 그때 할 일만 다루는 훅은 헛일이라 달지 않는다
        if (env && t.tasksRun?.test(cmd)) continue;
        const tools = event === "before-tool" || event === "after-tool" ? { tools: e.matcher ?? ".*" } : {};
        // 세션을 열 때 싣는 작업 기록 안내는 세션 프로젝트 자리의 것: 저장소 둘이 붙은 스레드에서 자리마다 실리지 않게(도식 8e)
        const scope = event === "session-start" ? { scope: "project" as const } : {};
        // 작업 문서 신호는 따로 켜지는 판정(doc-signals): 작업 기록 부분이 없어도 단다
        const judge = t.signalRun.test(cmd) ? ("doc-signals" as const) : ("worklog" as const);
        hooks.push({ by: "worklog", judge, event, run: cmd.replace(t.packHome, `${t.packDir}/`), ...(h.async ? { async: true } : {}), ...(h.timeout ? { timeoutSec: h.timeout } : {}), ...tools, ...scope, ...(env ? { env } : {}) });
      }
    }
  }
  return { hooks, problems };
}

export const worklogModule: NeuronModule = {
  id: "worklog",
  enabled: (c) => !!c.worklog || signalsOnly(c),
  // 작업 기록 도구는 세션마다 꽂혀 있어야 한다. 여기엔 바라는 도구 이름만 선언하고, 서버·신원으로 꽂는 것은 세션 생성기가 한다(2026-11-10 제보 10e998dc; 2026-11-07 Mac 자리에 없어 작업 기록을 못 남김)
  // 할 일 줄을 쓰지 않으면 그 도구 연결에 할 일 줄을 끄는 머리글을 붙이라고 말한다(정본은 worklog.tasks 하나, 세션 생성기는 옮기기만)
  requires: (c) => { const role = workToolOf(c); const t = toolOf(c); return signalsOnly(c) || !role || !t ? [] : [{ feature: "작업 기록", kind: "tool", role, say: `작업 할 일·문서·결과 링크를 남기는 도구(${role})`, ...(worklogTasks(c) ? {} : { headers: t.tasksOffHeaders, ...(t.docsWithoutTool ? { optional: true } : {}) }), places: ["device"] }]; },
  // 할 일 줄을 쓰지 않아도 작업 기록 훅 묶음은 받아 단다: 할 일 규칙만 끄는 신호(tasksOffEnv)를 주어 문서 규칙은 남긴다. 작업 문서 묶음이 프로젝트 공간에 있나 보려고 그 문서의 공간을 읽는다
  wants: (c) => { const t = toolOf(c); return !t ? {} : signalsOnly(c) ? { remote: packFiles(c, t).map((n) => packUrl(c, t, n)), files: [`${t.packDir}/${t.hooksFile}`] } : ({
    remote: packFiles(c, t).map((n) => packUrl(c, t, n)), files: [`${t.packDir}/${t.hooksFile}`], secrets: [t.keyEnv],
    ...(c.worklog?.docs && c.intent?.source && c.intent.space ? { docs: [{ source: c.intent.source, ids: [c.worklog.docs.id], owns: [c.worklog.docs.id], shallow: [c.worklog.docs.id] }] } : {}),
  }); },
  contribute(c: NeuronConfig, f: Facts): Contribution {
    const t = toolOf(c);
    if (!t) return noTool(c);
    if (signalsOnly(c)) return signals(c, t, f);
    const w = c.worklog!;
    // 작업 문서 묶음은 프로젝트(제품) 공간에 있어야 한다: 남의 공간(옛 작업 공간)에 있으면 옮길 것으로 알린다(걸음 5의 재료, 설계 문서 87d7d9c4)
    const docSpace = w.docs ? f.spaces?.[w.docs.id] : undefined;
    const away: Need[] = w.docs && docSpace && c.intent?.space && docSpace !== c.intent.space ? [{ by: "worklog", who: "agent", say: `작업 문서 묶음 ${w.docs.name}(${w.docs.id})이 프로젝트 공간(${c.intent.space}) 밖(${docSpace})에 있어요: 프로젝트 공간으로 옮기고 worklog.docs를 맞춰요` }] : [];
    const tasks = worklogTasks(c);
    const needs: Need[] = [...away];
    const pack = packOf(c, t, f);
    if (!pack) needs.push({ by: "worklog", who: "agent", say: `${t.say.pack}(${originOf(c, t)}/agent/)을 받지 못했어요: 있는 파일을 그대로 둬요` });
    if (!f.secrets[t.keyEnv]) needs.push({ by: "worklog", who: "human", say: t.say.keyHowTo(t.keyEnv, tasks) });
    // 묶음은 세울 때 받는다(커밋하지 않는다, 정적 0)
    const edits = packEdits(c, t, pack, t.say.pack);
    // 훅은 묶음의 hooks.json에서: 방금 받은 것, 못 받았으면 저장소에 깔린 것. 할 일 줄을 쓰지 않으면 할 일 규칙을 끄는 신호를 준다
    const hooksJson = pack?.[t.hooksFile] ?? f.files[`${t.packDir}/${t.hooksFile}`] ?? null;
    const parsed = hooksJson === null ? { hooks: [], problems: [`${t.say.pack}의 hooks.json이 받은 것에도 저장소에도 없어 훅을 달지 않아요`] } : packHooks(t, hooksJson, tasks ? undefined : t.tasksOffEnv);
    for (const say of parsed.problems) needs.push({ by: "worklog", who: "agent", say });
    const hooks = [...parsed.hooks, ...ownHooksOf(t)];
    if (!tasks) return docsOnly(c, t, needs, edits, hooks, ownDocsLine(c, f, t));
    // 저장소 없는 자리는 작업 캘린더를 고르는 사람 자리가 없다: 작업 문서(프로젝트 DB의 부분)만으로 쓴다
    if (!w.calendar && !c.bare) needs.push({ by: "worklog", who: "human", say: t.say.calendarHowTo });
    if (!w.docs && !c.bare) needs.push({ by: "worklog", who: "agent", say: t.say.docsHowTo });
    const where = [w.calendar && `작업 캘린더는 ${w.calendar.name}(${w.calendar.id})`, w.docs && `작업 문서는 ${w.docs.name}(${w.docs.id}) 아래`].filter(Boolean).join(", ");
    const body = [
      ...t.say.tasksBody,
      t.say.findPast,
      where && `- ${where}예요.`,
      ownDocsLine(c, f, t),
    ].filter(Boolean).join("\n");
    return { edits, needs, setup: { hooks, sections: [{ id: "worklog", title: t.say.tasksTitle, from: guideOf("worklog", t.say.tasksTitle), body }] } };
  },
};

/**
 * 할 일 줄을 쓰지 않는 선언(worklog.tasks false): 작업 문서만 쓰는 절, 그리고 열린 일을 부르는 절(글은 열린 일 도구 것, 조립의 openWork).
 * 작업 기록 훅 묶음은 할 일 규칙을 끈 채(tasksOffEnv) 달고, 작업 캘린더 알림은 없다
 */
function docsOnly(c: NeuronConfig, t: WorklogTool, needs: Need[], edits: Contribution["edits"], hooks: Hook[], ownDocs: string | null): Contribution {
  const w = c.worklog!;
  const body = [
    t.say.docsFirst(w.docs ? `${w.docs.name}(${w.docs.id})` : null),
    t.say.findPast,
    `- 작업 캘린더의 할 일 줄(start_work·finish_work)은 쓰지 않아요. 열린 일(목표·기다림·인계)은 ${assembly().openWork.tool}에 둬요.`,
    ownDocs,
  ].filter(Boolean).join("\n");
  const { guide, tool } = assembly().openWork;
  const sections = [{ id: "worklog", title: t.say.docsTitle, from: guideOf("worklog", t.say.docsTitle), body }, ...(guide ? [{ id: "open-work", title: guide.title, from: guideOf("open-work", guide.title), body: guide.body }] : [])];
  if (!guide) needs.push({ by: "worklog", who: "agent", say: `열린 일을 부르는 절(${tool})의 글을 아직 받지 않았어요: 조립을 짓는 쪽이 ${tool}에게 받아 조립의 openWork에 싣고 새 판을 내요` });
  return { edits, needs, setup: { hooks, sections } };
}

/**
 * 작업 문서를 쓰는 도구가 없는 원천(workTool 없음, 파일·SQL 원천): 훅 묶음·키·도구 없이, neuron 명령(worklog new·note·find·show, 원천 포트로 쓴다)으로 작업 기록 묶음 아래에 남기라고 알린다.
 * 묶음(worklog.docs)을 모르는 선언이면 남길 자리가 없어 PR 본문에 남기라고 한다
 * @intent rule:neuron.worklog-bundle@2
 */
export function noTool(c: NeuronConfig): Contribution {
  const label = sources().sourceKindOf(c.intent?.source.kind).label;
  const docs = c.worklog?.docs;
  const body = docs
    ? [
      `부탁 하나마다 작업 기록 묶음 ${docs.name}(${docs.id}) 아래에 작업 문서 하나를 두고, 무엇을 왜 했고 어떻게 끝났는지와 결과(PR·배포) 링크를 그 문서에 남겨요. 이 원천(${label})에는 따로 된 도구가 없어 ${PRODUCT} 명령으로 써요.`,
      `- 일을 시작하기 전에 \`${NEURON_CLI} worklog find [<말>]\`로 비슷한 일을 전에 한 기록이 있나 보고, \`${NEURON_CLI} worklog show <id>\`로 읽어요.`,
      `- 시작: \`${NEURON_CLI} worklog new "<부탁>" --why "<까닭>"\`(만든 문서 id가 나와요).`,
      `- 한 일·결과: \`${NEURON_CLI} worklog note <id> "<한 일>" --link <PR·배포 주소>\`, 끝낼 때 \`--done\`을 붙여 어떻게 끝났는지 적어요.`,
    ].join("\n")
    : `이 원천(${label})에는 작업 기록 묶음(worklog.docs)이 없어요. 부탁 하나마다 무엇을 왜 했고 어떻게 끝났는지를 PR 본문(PR이 없으면 커밋 글)에 남겨요.`;
  return { edits: [], needs: [], setup: { sections: [{ id: "worklog", title: "작업 기록", from: guideOf("worklog", "작업 기록"), body }] } };
}

/** 작업 기록 부분이 없는 원천 프로젝트(signalsOnly): 묶음을 받아 작업 문서 신호 훅만 단다. 절·열쇠 알림은 없다(작업 기록을 쓰라고 하지 않는다) */
function signals(c: NeuronConfig, t: WorklogTool, f: Facts): Contribution {
  const pack = packOf(c, t, f);
  const needs: Need[] = pack ? [] : [{ by: "worklog", who: "agent", say: `${t.say.pack}(${t.origin}/agent/)을 받지 못했어요: 작업 문서 신호는 있는 파일로 돌아요` }];
  const edits = packEdits(c, t, pack, `${t.say.pack}(작업 문서 신호)`);
  const hooksJson = pack?.[t.hooksFile] ?? f.files[`${t.packDir}/${t.hooksFile}`] ?? null;
  const parsed = hooksJson === null ? { hooks: [], problems: [`${t.say.pack}의 hooks.json이 받은 것에도 자리에도 없어 작업 문서 신호를 달지 않아요`] } : packHooks(t, hooksJson, t.tasksOffEnv);
  for (const say of parsed.problems) needs.push({ by: "worklog", who: "agent", say });
  return { edits, needs, setup: { hooks: [...parsed.hooks.filter((h) => h.judge === "doc-signals"), ...ownHooksOf(t)] } };
}

/** 받은 묶음을 neuron 자리에 까는 고침(세울 때 받는다, 커밋하지 않는다: 정적 0) */
function packEdits(c: NeuronConfig, t: WorklogTool, pack: Record<string, string> | null, what: string): Contribution["edits"] {
  return [...(pack ? packFiles(c, t).map((name) => ({ path: `${t.packDir}/${name}`, by: "worklog", what, drift: "warn" as const, executable: name.endsWith(".sh"), at: "session" as const, serves: "guard" as const, next: () => ownOf(t.ownFiles ?? {}, name) ?? pack[name] ?? "" })) : []), ...Object.entries(t.own?.files ?? {}).map(([name, text]) => ({ path: `${t.packDir}/${name}`, by: "worklog", what: "작업 기록 구현의 훅", drift: "warn" as const, executable: true, at: "session" as const, serves: "guard" as const, next: () => text })), ignoreSessionFiles("worklog", [`${t.packDir}/`])];
}
