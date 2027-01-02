/**
 * 의도 온톨로지: 원천 문서(원칙·영역 의도)의 사본을 저장소에 두고, 원칙 전문을 에이전트 지시에 싣고, 코드 표시를 쓰는 법을 알린다.
 * 사본은 원천을 읽었을 때만 쓴다(읽지 못하면 있는 사본이 원천 대신이다). 다른 모듈을 모르고, 에이전트가 없어도 사본은 세운다.
 * neuron이 주인인 전역 문서(메타 규칙·전역 원칙, GLOBAL_DOCS)는 neuron 꾸러미가 그 판의 사본을 함께 싣는다(BUNDLED_DIR): 원천 키가 없는 새 저장소도 처음부터 같은 규칙을 받고,
 * neuron 판을 올리면 새 판이 따라온다. 원천을 읽으면 원천이 앞선다(2026-11-01 원클릭)
 * @intent rule:neuron.one-click@1
 */
import { guideOf, type Origin, type OriginKind } from "../domain/origins";
import { sources } from "../../assembly";
import { DECLARATION_FILES } from "../../contracts/declaration";
import { ORG, type Org } from "../../contracts/org";
import { NEURON_KEY_ENV, sourceSecretOf } from "../domain/neuron-draw";
import { deviceKeyFile } from "../domain/script";
import { agentLoads, agentText, conditionsOf, parseIntents, readSnapshot, snapshotOf, withoutIntents } from "../../intent/format";
import { DECLARED_LAYERS, declaredLayer, type Layer, legacyRoleMoves } from "../../intent/layers";
import { intentsOfRows, renderIntents, type RowIntent, type RowLike } from "../../intent/rows";
import { changeDrift, driftLines, entriesOfRows } from "../../intent/changes";
import { type QualityDoc, qualityFindings } from "../../intent/quality";
import { type NeuronConfig, worklogTasks } from "../domain/config";
import { productSpaceOf, type Facts, type SourceDoc } from "../domain/facts";
import { declarationEdit, type FileEdit } from "../domain/edit";
import type { Contribution, NeuronModule, Need } from "../domain/module";
import type { PathRule, Section } from "../domain/setup";
import { notDatabase, shapeNeeds } from "../domain/source-shape";
import { NEURON_PROJECT_LIST } from "../../contracts/org";
import { FOREIGN_INTENT_SCHEMA, PART_SCHEMAS, type KeyView, type KeyWant } from "../domain/source-schema";
import { AGENT_FILE, SHOW_COMMAND } from "../domain/agent-cli";
import { contextItems, contextSection, contextsOf, pathRuleOf } from "../domain/context-load";
import { type ContextBundle, mergeBundles, type ShelfMemory, type ShelfOrigin } from "../domain/context-bundle";
import { shelfSection } from "../domain/shelf";
import { vocabOf } from "../domain/vocab";
import { type NeuronPlaces, keyShapeGaps, keyWants, overreadSay, REKEY_WAY } from "../domain/key-shape";
import { declaredWants } from "../domain/doc-grants";
import { NEURON_INBOX } from "../../contracts/org";
import { NEURON_CLI } from "../../contracts/cli";
import { ignoreSessionFiles } from "../domain/session-files";
import { PRODUCT } from "../../contracts/neuron-package";

/** 원칙 문서의 글에서 지시에 실을 부분: 문서 끝의 함께 보기·차례 링크(--- 아래), 속성 줄, "안 씀" 의도는 뺀다(format.ts agentText) */
export const principleText = agentText;

/** 지시의 한 칸(##) 안에 실을 때 문서의 소제목을 한 겹 내린다(## → ###): 칸의 경계가 흐려지지 않게 */
export const nested = (body: string) => body.replace(/^(#{2,5}) /gm, "#$1 ");

/**
 * 사람 말 판정(contracts/said)의 늘 실리는 한 줄: 말한 그때 넣는 길만 적고, 남의 층·규칙 아님의 길은 명령이 알린다(principle:meta.lean-context). 빠뜨린 것은 끝 훅이 찾는다
 * @intent principle:meta.lean-context@2 principle:meta.check-over-memory@2
 */
export const SAID_HOW = "- 사람이 원칙·역할·규칙으로 읽히는 말을 하면 그 자리에서 넣거나 제안하고 `--said <대화>#<차례>`를 달아요(남의 층·규칙 아님은 `" + NEURON_CLI + " said <대화>#<차례>`가 길을 알려요).";
/** 의도 절의 머리 줄들. 사람 말을 가리키는 길(--said <대화>#<차례>)은 전화망의 대화를 가리켜서, 전화망이 없는 조직엔 싣지 않는다(조정 대화 6480ba3499862d705631 차례 8의 48) */
export const howOf = (org: Pick<Org, "phone"> = ORG) => [
  "원칙·개념·명령·규칙은 원천 문서(사본은 아래 폴더)에 id와 판으로 있어요. 뜻이 바뀌면 원천에서 판을 올리고 id는 바꾸지 않아요.",
  "- 코드·시험이 의도를 구현하면 주석에 `@intent <id>@<판>`을 달아요(여럿은 띄어 써요).",
  "- 고치기 전에 `" + NEURON_CLI + " intent impact <id>`로 그 의도에 기대는 의도와 구현한 곳을 봐요. 판이 어긋난 표시는 `" + NEURON_CLI + " intent check`가 \"다시 볼 것\"으로 알려요.",
  ...(org.phone ? [SAID_HOW] : []),
].join("\n");

/** 전역 문서(메타·전역 원칙)의 주인이 아닌 저장소: 고칠 것은 제안함으로(rule:neuron.propose-inbox의 명령은 원칙 글이 아니라 여기에 둔다, meta.no-lower-names) */
export const PROPOSE_HOW = "- 메타 규칙·전역 원칙에서 고칠 것은 이 저장소에서 고치지 않고 `" + NEURON_CLI + " propose \"<제목>\" --link <근거 주소> --notes \"<무엇을 왜>\"`로 제안해요.";

/** 원칙을 색인으로 실을 때(context.split) 전문을 읽는 때와 길 */

/** 원천 의도를 바꾸는 길(주인인 원천이 있는 저장소): 손으로 고치지 않고 명령으로 바꿔 바뀐 기록을 남긴다. 전역 문서는 허락 글까지 */
// 전역 문서의 허락은 전화망의 허락 글로만 확인한다(intent-change.ts approvalFor): 전화망이 없는 조직엔 부탁할 전화도 줄 대화 id도 없어, 그 길을 쓰라고 하지 않고 사람에게 넘기라고 한다(조정 대화 6480ba3499862d705631 차례 7)
export const CHANGE_HOW = (global: boolean, org: Pick<Org, "phone" | "people"> = ORG) => "- 원천 의도는 `" + NEURON_CLI + " intent add <주제> <id> | edit <id> | retire <id>`로 바꿔요(`--why`에 까닭·맥락, `--link`에 근거). 무엇이(전·뒤)·왜·누가 허락했나가 바뀐 기록에 남아요. 지우기는 행을 남기고 안 씀으로 둬요. 앱에서 바뀐 것은 `intent record <id>`로 뒤에 적어요" + (!global ? "." : org.phone ? ". 메타·전역 원칙은 먼저 전화 ask_approval로 " + org.people.approver + "에게 허락을 부탁하고(무엇을에 의도 id), 받은 허락 글을 `--approval <대화 id>#<차례>`로 줘요." : ". 메타·전역 원칙은 " + org.people.approver + "의 허락이 있어야 바꾸는데, 이 조직엔 허락을 받아 확인하는 길이 없어요: 바꿀 것은 " + org.people.approver + "에게 넘겨요.");
export const INDEX_HOW = `- 아래 원칙은 굵은 문장과 id만(메타 규칙은 한 줄까지) 실려요. 고치는 코드가 그 원칙에 닿으면(괄호는 적용 조건) 먼저 \`${SHOW_COMMAND}\`로 전문을 읽어요(${PRODUCT}이 깔리지 않은 세션에서도 돌아요).`;

type I = NonNullable<NeuronConfig["intent"]>;
const snapshotPath = (i: I, topic: string) => `${i.dir}/${topic}.md`;

/**
 * 메타 규칙: 규칙을 어떻게 두고·고치고·지키나. 주인은 neuron이고 원천은 원천 문서 하나라, 의도를 켠 모든 저장소에 선언 없이 싣는다.
 * 문서 id는 neuron 판과 함께 움직인다(다른 문서로 옮기면 neuron 판을 올린다)
 */
/** 원천 키가 끝나기 이만큼 전부터 check·plan이 사람 할 일로 알린다(원천이 7일 전에 알림을 보내는 것보다 먼저, 금고·사본을 바꿀 틈) */
export const KEY_WARN_DAYS = 14;
export { NEURON_INBOX };
/** neuron 자신의 제품 공간(DNA): 이 공간의 키는 neuron 몫 자리를 따로 갖지 않는다(keyShapeGaps owner). 이식한 저장소의 키는 제안함 자리나 이 공간에 넣기가 있어야 `npx neuron propose`가 된다(init이 본다) */
export const NEURON_SPACE = ORG.home.space;
/**
 * neuron 몫의 자리(순수, 원천 종류마다): 키가 제안함 권한을 받는 자리(종류의 제안함 모습 keyRef), 프로젝트 목록.
 * 프로젝트 키·설정 키 주문과 check의 키 모양이 같이 본다. 종류는 이 저장소 원천 선언의 종류(neuron 집과 같은 원천이다)
 * @intent principle:code.same-check@1 rule:neuron.abstract-first@1
 */
export function neuronPlacesOf(kind: string | undefined): NeuronPlaces {
  return neuronPlacesAt(kind, ORG.home);
}
/**
 * 이 자리 키와 프로젝트 키 모양의 어긋남(check의 키 모양 검사와 `project-key check`가 같이 쓴다): 제품 공간이 neuron 공간이면 neuron 자신(owner),
 * 아니면 neuron 공간 읽기가 닫힌 자리다(그 공간의 선반은 받는 선반 줄의 문서 권한으로만 읽는다, docs/shelves.md 키)
 * @intent principle:code.same-check@1 principle:meta.one-source@3
 */
export function repoKeyGaps(space: string, work: string | undefined, kind: string | undefined, k: KeyView, declared: readonly KeyWant[] = []): ReturnType<typeof keyShapeGaps> {
  const owner = space === NEURON_SPACE;
  // 선언한 권한(목록 칸 "받는 문서"의 자리 줄, domain doc-grants declaredWants): 모양 밖이지만 까닭·허락과 함께 남긴 것이라 넘침으로 알리지 않고, 키에 없으면 빠진 것으로 본다
  return keyShapeGaps([...keyWants({ space, work, places: neuronPlacesOf(kind), owner }), ...declared], k, owner ? [] : [{ ref: NEURON_SPACE, name: `${PRODUCT} 공간` }]);
}
/** neuron 몫의 자리(순수): 집 하나(이 꾸러미의 집이 아니어도, 예: `dna home new`가 세운 집)에서 */
export function neuronPlacesAt(kind: string | undefined, home: Pick<Org["home"], "proposals" | "projects"> & Partial<Pick<Org["home"], "meta" | "principles" | "rules" | "space" | "addsInStore">>): NeuronPlaces {
  const box = sources().proposalBoxOf(kind, home);
  // 전역 문서(메타·전역 원칙): 모든 프로젝트의 지시 글에 실려 문서 하나씩 읽는다. neuron 공간 읽기를 닫은 뒤(0.424.0) 좁힌 키가 이 문서들을 못 읽었다(전화 대화 ac7cf63f7ce93a3a9aab 차례 16)
  const globals = [...(home.meta ? [home.meta.doc] : []), ...(home.principles ?? []).map((p) => p.doc)];
  const orgRules = (home.rules ?? []).map((r) => r.doc);
  return { proposals: box.keyRef, proposalsPart: box.part, ...(home.addsInStore ? { addsOffKey: true as const } : {}), projects: home.projects, ...(globals.length ? { globals } : {}), ...(orgRules.length ? { orgRules } : {}), ...(home.space ? { space: home.space } : {}) };
}
export const META_DOC = { topic: "meta", doc: ORG.home.meta.doc } as const;
/**
 * 전역 문서(메타·전역 원칙) 고침을 허락하는 사람 번호: 지금은 조직 값의 전화망 주인(phone.owner) 한 사람이다.
 * 사람 표(설계 bade2e13 걸음 3)가 생기면 그 표의 층 허락 역할이 이 목록을 낸다(이 이름은 그대로 둔다).
 * 전화망을 비운 조직(phone 없는 칸)은 허락 글을 읽을 길이 없어 목록이 비고, 허락 판정은 "허락하는 사람 없음"으로 분명히 실패한다(조용히 허락하지 않는다)
 */
export const GLOBAL_APPROVERS: readonly string[] = ORG.phone ? [ORG.phone.owner] : [];
/** 같은 조직의 모든 프로젝트가 읽는 원천. 조직 운영 규칙은 원칙과 다른 층이며, 두 목록 모두 기존 사본 경로를 쓴다. */
export const ORG_RULE_DOCS = ORG.home.rules ?? [];
export const GLOBAL_DOCS: readonly { topic: string; doc: string }[] = [META_DOC, ...ORG.home.principles, ...ORG_RULE_DOCS];
/**
 * 프로젝트 선언에 싣는 전역 원칙(메타는 docsOf가 늘 앞에 붙여 선언에 적지 않는다). 새 프로젝트의 선언을 짓는 길(init이 쓰는 파일, 저장소 없는 자리의 선언)은 이것 하나를 쓴다:
 * 두 길이 따로 고르면 한쪽만 원칙 없이 선다(2026-11-12 저장소 없는 자리, #346)
 */
export const PRINCIPLE_DOCS = ORG.home.principles.map((g) => ({ topic: g.topic, doc: g.doc }));
/** 꾸러미 안 전역 사본 폴더(neuron 저장소 자신의 intent.dir) */
export const BUNDLED_DIR = "intents";
const bundledPath = (topic: string) => `${BUNDLED_DIR}/${topic}.md`;
/** 전역 문서(메타·전역 원칙)인가 */
export const isGlobal = (doc: string) => GLOBAL_DOCS.some((g) => g.doc === doc);
/** 전역 원칙 변경의 사람 허락과 조직 원천 소유권은 별개다. 조직 규칙도 editableOf의 주인 제한은 그대로 따른다. */
export const isGlobalPrinciple = (doc: string) => doc === META_DOC.doc || ORG.home.principles.some((g) => g.doc === doc);
/** 꾸러미에 실린 그 문서의 사본(문서 id로 찾는다: 저장소의 topic 이름은 달라도 된다) */
function bundledOf(f: Facts, doc: string) {
  const g = GLOBAL_DOCS.find((x) => x.doc === doc);
  const text = g ? f.bundled?.[bundledPath(g.topic)] : null;
  const s = text ? readSnapshot(text) : null;
  return s && s.doc === doc ? { ...s, text: text! } : null;
}
/**
 * 꾸러미가 그 전역 문서의 사본을 싣나(문서 id까지 같을 때만): 실으면 주인 아닌 자리는 그 사본으로 그리고, 안 실으면 원천에서 읽어 그린다.
 * start로 세운 조직처럼 꾸러미에 사본이 없는 조직의 전역 문서는 자리가 원천에서 읽으니, 들이기(render sync)도 그 자리가 한다(2026-12-12 걸음 5e)
 */
export const bundledCovers = (read: (path: string) => string | null) => (doc: string): boolean => {
  const g = GLOBAL_DOCS.find((x) => x.doc === doc);
  return !!g && bundledOf({ bundled: { [bundledPath(g.topic)]: read(bundledPath(g.topic)) } } as unknown as Facts, doc) !== null;
};
/** 이 저장소가 읽는 원천 문서: 메타·조직 규칙 + 프로젝트가 선언한 것 */
export const docsOf = (i: I): { topic: string; doc: string }[] => [META_DOC, ...ORG_RULE_DOCS, ...i.docs.filter((d) => !ORG_RULE_DOCS.some((r) => r.doc === d.doc))].map(({ topic, doc }) => ({ topic, doc }));
/**
 * 이 프로젝트가 주인인 전역 문서의 주제(순수, 조직 값에서): 메타·원칙은 home.owner, 조직 규칙은 그 규칙의 owner
 * @intent principle:meta.one-source@3
 */
export const ownedTopics = (home: Pick<Org["home"], "owner" | "principles" | "rules"> | undefined, project: string): string[] => [
  ...(home?.owner === project ? [META_DOC.topic, ...home.principles.map((p) => p.topic)] : []),
  ...(home?.rules ?? []).filter((r) => r.owner === project).map((r) => r.topic),
];
/** 이 저장소가 주인인 원천(owns): 이 키로 고칠 수 있어야 한다 */
const ownedOf = (i: I) => docsOf(i).filter((d) => i.owns?.includes(d.topic));
/** 받은 선반의 의도 문서(규칙·맥락): 이 프로젝트의 것이 아니라 docsOf에 넣지 않는다(주인·키·품질 판정에 들지 않고, 사본과 지시 글의 선반 절에만) */
const shelfDocsOf = (i: I) => (i.shelves ?? []).flatMap((s) => s.docs);
/** 받은 선반에서 읽을 원천 자리: 의도 문서와 메모리, 분류 표 */
const shelfRefsOf = (i: I) => (i.shelves ?? []).flatMap((s) => [...s.docs.map((d) => d.doc), ...(s.memory ? [s.memory] : []), ...(s.vocab ? [s.vocab] : [])]);
/** 이 저장소가 고치는 의도 원천: 전역 문서가 아닌 선언한 원천(늘 이 저장소 것)과 주인인 전역 문서. 바뀐 기록은 이것들을 본다 */
export const editableOf = (i: I) => docsOf(i).filter((d) => !isGlobal(d.doc) || i.owns?.includes(d.topic));
/**
 * 이 저장소가 주인인 전역 문서(메타·전역 원칙)의 주제: 있으면 neuron 자신이다(제안 대신 원천을 직접 고친다).
 * 조직 규칙의 주인은 넣지 않는다: 조직 규칙만 가진 주인이 메타·전역 원칙 주인으로 읽혀 제안을 못 내고 제안함을 열었다(검토 대화 efaf4f63d028aebc423a 차례 12)
 */
export const ownedGlobalOf = (i: I): string[] => ownedOf(i).filter((d) => isGlobalPrinciple(d.doc)).map((d) => d.topic);
/** 원천 키가 있어야 하나: 전역 문서만 읽고 주인도 아니면 키가 없어도 된다(꾸러미 사본이 원천 대신이다) */
const needsSourceKey = (i: I) => docsOf(i).some((d) => !isGlobal(d.doc)) || ownedOf(i).length > 0;

/**
 * 문서의 층(meta.layers): 메타·전역 원칙은 neuron이 정하고, 나머지는 선언한 layer(옛 역할 목록은 layer가 없을 때만, intent/layers.ts declaredLayer). 모르면 undefined
 */
export function layerOfTopic(i: I, topic: string): Layer | undefined {
  const d = docsOf(i).find((x) => x.topic === topic);
  if (!d) return undefined;
  if (d.doc === META_DOC.doc) return "meta";
  if (ORG_RULE_DOCS.some((r) => r.doc === d.doc)) return "org-rule";
  if (isGlobal(d.doc)) return "principle";
  return declaredLayer(i, topic);
}
/** 옛 역할 목록(agentRules·principles·contexts)을 docs의 layer로 옮기는 법 */
export const legacyRoles = (i: I): string[] => legacyRoleMoves(i, (topic) => { const d = docsOf(i).find((x) => x.topic === topic); return !!d && isGlobal(d.doc); });

/**
 * 층마다 지시 글에 싣는 법(3층 주입 기본값 표, 구성도 14df4ee6 9절). 표에 없는 층(안내 등)은 싣지 않는다: 안내는 사용자 에이전트에게 주는 글이다.
 * 메타는 늘 굵은 문장·한 줄, 전역 원칙은 굵은 문장과 id만(모든 저장소의 모든 세션에 실리는 글이라 한 줄 칸도 싣지 않는다), 제품 원칙은 색인(한 줄 칸이 있으면 함께), 전문은 부를 때, 규칙은 전문(실리는 때를 적은 행은 색인·경로), 스펙은 실리는 때를 적은 행만, 맥락은 실리는 때대로
 */
export const INJECT = { meta: "line", principle: "title", "org-rule": "full", "product-principle": "index", rule: "full", spec: "explicit", context: "by-load" } as const satisfies Partial<Record<Layer, string>>;

/**
 * 조직 규칙 문서의 머리말(첫 ## 앞: 이 문서가 무엇이고 누가 어떻게 고치나)은 지시 글에 싣지 않는다. 모든 저장소의 모든 세션에 실리는데 규칙이 아니다.
 * 사본에는 남는다. 고치는 길 한 줄은 대신 싣는다(주인이면 명령, 아니면 부탁할 주인): 통째로 빼니 재기에서 그 판단이 떨어졌다(2026-12-27, 대화 a232ada4c118fa8b6360)
 * @intent principle:meta.lean-context@2
 */
const orgRulesText = (body: string, topic: string, i: I) => {
  const at = body.search(/^##\s/m);
  const rules = at > 0 ? body.slice(at) : body;
  const owner = ORG_RULE_DOCS.find((x) => x.topic === topic)?.owner;
  const how = i.owns?.includes(topic) ? `조직 규칙은 이 저장소가 주인이에요. \`${NEURON_CLI} intent edit <id>\`로만 바꿔요.` : owner && `조직 규칙은 이 저장소에서 바꾸지 않고 주인(${owner})에게 부탁해요.`;
  return how ? `${how}\n\n${rules}` : rules;
};

const DRAFT = "초안";
/** 글 문서 원천: 읽기는 되지만 칸(층·실리는 때·상태)과 관계를 적을 자리가 없다. 데이터베이스로 옮길 때까지 알린다(2026-11-03 글 문서 열한 개가 아무 검사 없이 남은 일) */
export const TEXT_SOURCE = "글 문서예요: 의도 하나가 행 하나인 데이터베이스로 옮겨요(rule:neuron.source-copy, 원천에서 그 문서에 칸을 두고 의도마다 하위 페이지)";
/** 지난 사본의 의도를 행 의도 모양으로(초안인 행 대신 둘 때) */
const asRow = (x: ReturnType<typeof parseIntents>["intents"][number]): RowIntent => ({ id: x.id, kind: x.kind, title: x.title, rev: x.rev, text: x.text, links: x.links.map((l) => ({ relation: l.relation, to: l.to })), ...(x.attrs ? { attrs: x.attrs } : {}) });

/**
 * 원천 문서의 글: 데이터베이스(의도마다 행)면 행을 사본과 같은 Markdown으로 그리고(문서 글은 머리말), 아니면 글 그대로.
 * 그 뒤(사본·지시·검사·impact)는 두 원천이 같은 길 하나로 간다. problems는 모양이 틀린 행(칸 모양은 부분 스키마로 따로 본다: shapeProblems).
 * 상태가 초안인 행은 싣지 않는다: 지난 사본(previous)에 그 의도가 있으면 지난 것을 그대로 두고, 없으면 뺀다(다듬는 기획이 저장소로 새지 않게)
 */
export function sourceText(d: SourceDoc, previous?: string | null): { body: string; problems: string[] } {
  if (!d.rows || !d.fields) return { body: d.body, problems: [TEXT_SOURCE] };
  const r = intentsOfRows(d.rows);
  const before = previous ? parseIntents(previous).intents : [];
  // 관계가 가리킨 행을 읽지 못하면 그 관계를 지우지 않고 사본의 관계를 둔다(모르는 것을 없는 것으로 쓰지 않는다, principle:data.fail-loudly)
  const keepLinks = (x: RowIntent): RowIntent => { const b = r.unread.has(x.id) ? before.find((y) => y.id === x.id) : undefined; return b ? { ...x, links: asRow(b).links } : x; };
  const intents = r.intents.flatMap((x) => (x.attrs?.["상태"] !== DRAFT ? [keepLinks(x)] : before.filter((b) => b.id === x.id).map(asRow)));
  return { body: renderIntents(d.body, intents), problems: r.problems };
}

/**
 * 바뀐 기록과 원천을 맞대 본다(rule:neuron.intent-changes): 주인인 원천의 의도마다 마지막 기록의 지문이 지금 행과 같아야 하고, 기록에 있는 의도가 원천에서 사라지면 안 된다.
 * 어긋나면 막는다(기억에 기대지 않는다): 앱에서 손으로 고친 것도 `intent record`로 까닭을 뒤에 적어야 지나간다. 기록을 선언하지 않은 저장소는 만들라고 알리기만 한다
 */
export function changelogNeeds(i: I, f: Facts): Need[] {
  if (!i.changelog) return editableOf(i).length ? [{ by: "intent", who: "agent", say: `이 저장소가 고치는 원천(${editableOf(i).map((d) => d.topic).join(", ")})의 바뀐 기록이 없어요: \`${NEURON_CLI} intent log init\`으로 .dna 아래에 기록 데이터베이스를 만들고, 그 뒤로 의도는 \`${NEURON_CLI} intent add|edit|retire\`로 바꿔요(무엇이·왜·누가 허락했나가 남아요)` }] : [];
  const log = f.docs[i.changelog];
  if (!log?.rows) return f.docErrors[i.changelog] ? [{ by: "intent", who: "agent", say: `바뀐 기록 ${i.changelog}를 읽지 못했어요(${f.docErrors[i.changelog]}): 원천과 맞대 보지 못했어요` }] : [];
  const { entries, problems } = entriesOfRows(log.rows as unknown as RowLike[]);
  const docs = editableOf(i).flatMap(({ topic, doc }) => { const d = f.docs[doc]; return d?.rows ? [{ doc, topic, intents: intentsOfRows(d.rows).intents }] : []; });
  return [
    ...problems.map((p) => ({ by: "intent", who: "agent" as const, say: `바뀐 기록 ${i.changelog}: ${p}` })),
    ...driftLines(changeDrift(docs, entries), NEURON_CLI).map((say) => ({ by: "intent", who: "agent" as const, say: `바뀐 기록: ${say} (rule:neuron.intent-changes)`, blocks: true as const })),
  ];
}

/** 저장소 사본의 글(그 문서의 사본일 때만): 초안인 행 대신 둘 지난 의도 */
const previousOf = (i: I, f: Facts, topic: string, doc: string) => { const s = readSnapshot(f.files[snapshotPath(i, topic)] ?? ""); return s && s.doc === doc ? s.body : null; };

/** 문서 하나의 가장 새 글: 원천에서 읽었으면 그것, 아니면 저장소 사본과 꾸러미 사본 중 판이 높은 것 */
function latest(i: I, f: Facts, topic: string, doc: string) {
  const d = f.docs[doc];
  if (d) return { revision: d.revision, body: sourceText(d, previousOf(i, f, topic, doc)).body, from: "source" as const };
  const read = readSnapshot(f.files[snapshotPath(i, topic)] ?? "");
  const s = read && read.doc === doc ? read : null;
  const b = bundledOf(f, doc);
  if (b && (!s || b.revision > s.revision)) return { revision: b.revision, body: b.body, from: "bundled" as const };
  return s ? { revision: s.revision, body: s.body, from: "snapshot" as const } : null;
}

/**
 * 판을 올리지 않고 바뀐 의도: 지난번 세운 사본(세션 자리)과 원천에서 id·판이 같은데 제목·글이 다른 것(rule:neuron.versions).
 * 사본은 커밋하지 않아 CI에는 없다: 세울 때·자리의 check가 지난 사본과 대조해 알린다
 */
export function silentEdits(copy: string, source: string): string[] {
  const was = new Map(parseIntents(copy).intents.map((x) => [x.id, x]));
  return parseIntents(source).intents.filter((x) => { const w = was.get(x.id); return !!w && w.rev === x.rev && (w.title !== x.title || w.text.trim() !== x.text.trim()); }).map((x) => x.id);
}

/**
 * 이 저장소가 고치는 neuron 데이터베이스(공통 칸을 둘 곳): 선언한 원천 가운데 전역 문서가 아니거나 주인인 것, 메모리.
 * 허락 문서는 사람이 만든 것이라 넣지 않는다. `dna fields`와 check가 같은 목록을 본다
 */
export function neuronDatabasesOf(c: NeuronConfig): string[] {
  const i = c.intent;
  const intents = i ? docsOf(i).filter((d) => !isGlobal(d.doc) || i.owns?.includes(d.topic)).map((d) => d.doc) : [];
  return [...new Set([...intents, ...(c.session?.memory ? [c.session.memory.doc] : [])])];
}

/** .dna 자리를 적으라는 알림: 원천에서 neuron 몫(원천·메모리)과 그냥 문서를 사람이 한눈에 가르게 */
export const HOME_MISSING = `intent.home이 없어요: 원천에 .dna 문서를 두고 이 저장소의 원천(규칙·스펙·맥락·메모리)을 그 아래로 옮긴 뒤 그 id를 적어요. 저장소의 .claude/처럼 ${PRODUCT} 몫과 그냥 문서가 갈려요`;
/**
 * .dna 자리 검사: 이 저장소가 원천에서 읽고 쓰는 문서(전역 문서 말고 선언한 원천·메모리)는 모두 .dna 바로 아래에 있다.
 * .dna는 프로젝트 DB여도 되고(행이 곧 부분, v0.215.0) 옛 문서여도 된다. 그 안의 모르는 자리는 프로젝트 DB 대조가 본다. 행 글이 바깥 문서를 링크로 가리키는 것은 막지 않는다(자리만 본다). 2026-11-03 공간마다 neuron 몫과 그냥 문서가 섞여 헷갈린 일
 */
export function homeProblems(c: NeuronConfig, f: Facts): string[] {
  const i = c.intent!;
  const own = [...docsOf(i).map((d) => d.doc).filter((d) => !isGlobal(d)), ...(c.session?.memory ? [c.session.memory.doc] : []), ...(c.permissions ? [c.permissions.doc] : [])];
  if (!own.length) return [];
  if (!i.home) return [HOME_MISSING];
  const h = f.docs[i.home];
  if (!h) return f.docErrors[i.home] ? [`.dna(${i.home})를 잠깐 읽지 못했어요(네트워크, ${f.docErrors[i.home]})`] : [];
  // .dna는 제품 공간 맨 위에(저장소의 .claude/처럼): 다른 문서 아래로 들어가면 공간에서 neuron 몫이 안 보인다(2026-11-05 손으로 공간을 바로잡다 문서 아래로 들어간 일)
  const top = h.parent ? [`.dna(${i.home})가 문서(${h.parent}) 아래에 있어요: 공간 맨 위로 빼요(id는 그대로)`] : [];
  const kids = new Set(h.children ?? []);
  const name = (id: string) => docsOf(i).find((d) => d.doc === id)?.topic ?? "메모리";
  return [
    ...top,
    ...own.filter((id) => !kids.has(id)).map((id) => `원천 ${name(id)}(${id})가 .dna 밖에 있어요: .dna(${i.home}) 바로 아래로 옮겨요(id는 그대로)`),
    // .dna 안의 선언이 모르는 자리는 프로젝트 DB 대조(parts:loose·parts:found)가 알린다(같은 일을 두 곳에서 말하지 않는다)
  ];
}

/**
 * 제품 공간 검사: 주인인 원천(.dna 아래 원천·메모리)은 선언한 제품 공간(intent.space)에 있어야 한다.
 * 2026-11-04 v0.31.0 전에 만든 원천이 개인 공간에 남아 있었고 아무 검사도 몰랐다(제보 41ff315a). 원천이 공간을 알려 주지 않으면 보지 않는다.
 * 선언이 없으면 키가 묶인 공간을 쓴다: 2026-11-06 이식한 저장소 일곱 곳 모두에 "intent.space가 없어요" 에이전트 할 일이 떠 있었고 새 판 PR은 혼자 합쳐져 받을 에이전트가 없었다
 */
export function spaceNeeds(c: NeuronConfig, f: Facts): Need[] {
  const i = c.intent!;
  // 키 없이 도는 원천(keyEnv 없음)은 키가 묶인 공간이 없다: 선언과 원천이 놓인 곳만 본다
  const keyEnv = i.source.keyEnv;
  const keySpace = keyEnv ? f.keySpaces?.[keyEnv] : undefined;
  // 프로젝트는 원천 공간 하나다(README "단위"): 선언이 가리키는 공간과 키가 가리키는 공간이 다르면 둘 중 하나가 틀렸다. 세션 설정이 키로 고른 프로젝트와 이 자리가 어긋나므로 막는다
  if (i.space && keySpace && keySpace !== i.space) {
    const name = f.keyViews?.[keyEnv!]?.name;
    return [{ by: "intent", who: "human", blocks: true, say: `선언의 제품 공간(intent.space ${i.space})과 원천 키 ${i.source.keyEnv}${name ? `(${name})` : ""}가 가리키는 공간(${keySpace})이 달라요: 한 프로젝트는 원천 공간 하나예요. 다른 프로젝트의 키가 붙었으면 환경·비밀의 키를 이 저장소 키로 바꾸고, 선언이 틀렸으면 intent.space를 고쳐요(check가 막아요)` }];
  }
  // 선언이 공간을 가리키지 않으면 세션 설정이 원천 키만으로 이 자리를 고를 수 없다(자리의 공간을 모른다): 키의 공간을 적으라고 알린다
  // 선언 없는 자리(c.bare)는 적을 선언 파일이 없다: 제품 공간은 프로젝트 목록 행으로 이미 정해져 있어 알리지 않는다(2026-11-16 한 소비 저장소, 전화 대화 f7054d469727ffdc74ca 차례 2)
  const unnamed: Need[] = !i.space && keySpace && !c.bare ? [{ by: "intent", who: "agent", say: `선언의 intent에 제품 공간을 적어요: space: ${JSON.stringify(keySpace)}(원천 키 ${i.source.keyEnv}가 가리키는 공간). 프로젝트는 원천 공간이라, 선언이 가리켜야 세션 설정이 원천 키(keys.source)만으로 이 자리를 골라요` }] : [];
  const seen = Object.entries(f.spaces ?? {});
  if (!seen.length) return unnamed;
  // 선언이 없으면 키가 묶인 공간을 쓴다: 원천이 놓인 곳에서 짐작하면 .dna째 개인 공간에 있는 경우를 맞다고 보게 된다
  const space = i.space ?? keySpace;
  if (!space) {
    const found = [...new Set(seen.map(([, s]) => s))];
    return [{ by: "intent", who: "agent", say: `intent.space(제품 공간 id)가 없고 ${keyEnv ? `키 ${keyEnv}도 공간 하나에 묶여 있지 않아요` : "원천이 키 없이 돌아 키가 묶인 공간도 없어요"}: 주인인 원천이 지금 공간 ${found.join("·")}에 있어요. 제품 공간이 맞으면 그 id를 적고, 아니면 원천을 제품 공간으로 옮긴 뒤 적어요` }];
  }
  // 선언 없이 키의 공간을 쓰는데 원천이 하나도 거기 없으면 원천보다 키를 먼저 의심한다: 다른 저장소의 키가 붙은 세션이 원천 탓을 했다(2026-11-06 한 소비 저장소 세션의 neuron 저장소 키)
  if (!i.space && seen.every(([, s]) => s !== space)) {
    const name = f.keyViews?.[keyEnv!]?.name;
    return [{ by: "intent", who: "human", say: `키 ${keyEnv}${name ? `(${name})` : ""}가 묶인 공간 ${space}에 이 저장소 원천이 하나도 없어요(원천은 공간 ${[...new Set(seen.map(([, s]) => s))].join("·")}): 다른 저장소의 키면 환경·비밀의 키를 이 저장소 키로 바꾸고, 원천이 잘못 놓였으면 앱에서 .dna째 옮겨요. intent.space에 제품 공간을 적으면 어느 쪽인지 갈려요` }];
  }
  return [...unnamed, ...seen.filter(([, s]) => s !== space).map(([doc, s]): Need => ({ by: "intent", who: "human", say: `원천 ${doc}: 제품 공간(${space}${i.space ? "" : ", 키가 묶인 공간"}) 밖, 공간 ${s}에 있어요. 앱에서 .dna째 제품 공간으로 옮겨요(id는 그대로)` }))];
}

/**
 * 저장소 키 모양 검사: 원천 키가 이 저장소 몫의 모양(domain/key-shape.ts)과 맞나. 빠진 권한과 남의 것에 쓰는 권한을 알린다.
 * 제품 공간을 모르면(선언도, 키가 쓰는 공간 하나도 없으면) 보지 않는다. 제품 공간이 DNA면 neuron 자신이다.
 * 빠진 권한은 check가 막는다(2026-11-08: 쓸 때가 돼서야 알게 되지 않게). 넘치는 권한은 알리기만 한다
 * 막을 때는 다시 받는 길(project-key 몸 → 키 요청 → 사본 바꾸기)을 말한다: "키 권한에서 맞춰요"만 적어 받는 저장소가 누가 어떻게 맞추나를 다시 물었다(2026-11-22 한 소비 저장소, 전화 대화 62248189c9ccb64abb9a 차례 1)
 * @intent rule:neuron.one-click@1 principle:code.same-check@1
 */
export function keyNeeds(c: NeuronConfig, f: Facts): Need[] {
  const i = c.intent!;
  // 키 없이 도는 원천은 잴 키 모양이 없다
  if (!i.source.keyEnv) return [];
  const k = f.keyViews?.[i.source.keyEnv];
  const bad = f.keyErrors?.[i.source.keyEnv];
  if (bad) return [{ by: "intent", who: "agent", blocks: true, say: `원천 키 ${i.source.keyEnv} 자신의 권한을 읽지 못해 키 모양을 재지 못했어요: ${bad}` }];
  const space = productSpaceOf(i, f);
  if (!k || !space) return [];
  // 짐작한 공간(키의 공간)에 원천이 하나도 없으면 spaceNeeds가 키를 의심한다: 그 공간을 제품 공간으로 보고 모양을 재지 않는다
  const seen = Object.values(f.spaces ?? {});
  if (!i.space && seen.length && !seen.includes(space)) return [];
  // 선언한 권한(목록 칸 "받는 문서", 선언 없는 자리만 싣는다)은 project-key check와 같이 넘침으로 세지 않는다
  const { missing, missingAt, extra, overread } = repoKeyGaps(space, worklogTasks(c) ? c.worklog?.calendar?.id : undefined, i.source.kind, k, declaredWants(c.project.grants ?? []));
  if (!missing.length && !extra.length && !overread) return [];
  const who = `원천 키 ${i.source.keyEnv}${k.name ? `(${k.name})` : ""}`;
  const stranger = !k.grants.some((g) => g.ref === space) ? ` 이 키는 제품 공간(${space})에 아무 권한이 없어요: 다른 저장소의 키가 붙었으면 환경·비밀의 키를 이 저장소 키로 바꿔요.` : "";
  return [{ by: "intent", who: "human", say: `${who}가 저장소 키 모양과 달라요.${missing.length ? ` 빠진 것: ${missing.join(", ")}.` : ""}${extra.length ? ` 넘치는 것: ${extra.join(", ")}.` : ""}${overreadSay(overread).map((l) => ` ${l}`).join("")}${stranger} ${missing.length ? `빠진 것이 있어 check가 막아요: 이 저장소 키면 이 자리에서 다시 받고(${REKEY_WAY}), 금고 원본과 사본(Actions 비밀 등)을 바꿔요. 받은 뒤 \`${NEURON_CLI} project-key check\`로 재요` : `이 저장소 키면 ${sources().sourceKindOf(i.source.kind).label}의 키 권한에서 맞춰요`}`, ...(missing.length ? { blocks: true as const } : {}), ...(missingAt?.length === 1 ? { key: keyGapKey(missingAt[0]!) } : {}) }];
}
/**
 * 키 모양 빠짐의 지적 자리(순수): 빠진 바람(이름)이 하나일 때만 단다. 새 판이 neuron 몫 자리를 옮기면(제안함, 0.627.0) 모든 이식한 저장소 키에 그 자리가 빠져
 * 바꿈 없는 PR까지 막혔다(2026-12-19 20:37Z부터 한 소비 저장소, 전화 대화 a40dbf3f9371b723bc03). 그 바람의 이름을 검사 문의 STRICTER에 key:<이름>:로 적으면 유예 동안 알리기만 한다.
 * 빠진 자리가 둘 이상이면 달지 않는다: 유예하지 않은 다른 빠짐이 함께 있으면 막아야 한다
 * @intent rule:neuron.checks-guard@1
 */
export const keyGapKey = (name: string) => `key:${name}:`;

export const intentModule: NeuronModule = {
  id: "intent",
  enabled: (c) => !!c.intent,
  problems(c) {
    const i = c.intent!;
    const out: string[] = [];
    const topics = new Set<string>();
    for (const d of i.docs) {
      if (d.topic === META_DOC.topic || d.doc === META_DOC.doc) out.push(`intent.docs ${d.topic}: 메타 규칙(${META_DOC.topic})은 ${PRODUCT}이 늘 싣는 층이라 선언에 적지 않아요`);
      if (ORG_RULE_DOCS.some((r) => r.topic === d.topic || r.doc === d.doc)) out.push(`intent.docs ${d.topic}: 조직 규칙은 조직 값 home.rules에서 한 번 선언해요`);
      if (!/^[a-z0-9-]+$/.test(d.topic)) out.push(`intent.docs topic ${d.topic}: 소문자·숫자·-만 써요(사본 파일 이름)`);
      if (topics.has(d.topic)) out.push(`intent.docs topic ${d.topic}가 두 번 있어요`);
      topics.add(d.topic);
    }
    for (const p of i.principles ?? []) if (!topics.has(p)) out.push(`intent.principles ${p}가 intent.docs에 없어요`);
    for (const [k, v] of Object.entries(i.whenPaths ?? {})) if (!Array.isArray(v) || !v.length || v.some((g) => typeof g !== "string" || !g.trim())) out.push(`intent.whenPaths.${k}는 글롭 목록이에요(예: ["db/**"])`);
    for (const r of i.agentRules ?? []) {
      if (!topics.has(r)) out.push(`intent.agentRules ${r}가 intent.docs에 없어요`);
      if (i.principles?.includes(r)) out.push(`intent.agentRules ${r}는 principles와 겹쳐요(전역 원칙과 프로젝트 규칙은 다른 층)`);
    }
    for (const t of i.contexts ?? []) {
      if (!topics.has(t)) out.push(`intent.contexts ${t}가 intent.docs에 없어요`);
      if (i.principles?.includes(t) || i.agentRules?.includes(t)) out.push(`intent.contexts ${t}는 principles·agentRules와 겹쳐요(맥락은 규칙과 다른 층)`);
    }
    for (const d of i.docs) {
      if (d.layer === undefined) continue;
      if (!(DECLARED_LAYERS as readonly string[]).includes(d.layer)) out.push(`intent.docs ${d.topic}: layer는 ${DECLARED_LAYERS.join("·")} 가운데 하나예요(메타·전역 원칙은 ${PRODUCT}이 정해요)`);
      const role = i.principles?.includes(d.topic) ? "product-principle" : i.agentRules?.includes(d.topic) ? "rule" : i.contexts?.includes(d.topic) ? "context" : null;
      if (role && d.layer !== role) out.push(`intent.docs ${d.topic}: layer ${d.layer}가 역할(${role === "product-principle" ? "principles에는 product-principle만" : role})과 달라요`);
    }
    // 조직 규칙의 주인은 조직 값(home.rules owner) 한 곳이 정한다: 소비 저장소가 owns에 적기만 하면 쓰기가 열렸다(검토 대화 337a3633651b0a9cb994 차례 4)
    for (const o of i.owns ?? []) { const r = ORG_RULE_DOCS.find((x) => x.topic === o); if (r && r.owner !== c.project.name) out.push(`intent.owns ${o}: 조직 규칙의 주인은 ${r.owner}예요(조직 값 home.rules). 다른 프로젝트는 읽기만 하고 바꿀 일은 주인에게 부탁해요`); }
    for (const o of i.owns ?? []) if (o !== META_DOC.topic && !ORG_RULE_DOCS.some((r) => r.topic === o) && !topics.has(o)) out.push(`intent.owns ${o}가 intent.docs에 없어요(메타는 meta)`);
    if (/(^\/|\.\.)/.test(i.dir)) out.push("intent.dir은 저장소 안의 상대 경로여야 해요");
    if (!i.source?.origin) out.push("intent.source가 없어요(원천 문서를 읽는 곳)");
    return out;
  },
  wants: (c) => {
    const i = c.intent!;
    return { docs: [{ source: i.source, ids: [...docsOf(i).map((d) => d.doc), ...(i.home ? [i.home] : []), ...(i.changelog ? [i.changelog] : []), ...shelfRefsOf(i)], owns: ownedOf(i).map((d) => d.doc), ...(i.home ? { shallow: [i.home] } : {}), ...(i.home && !i.space ? { placed: [i.home] } : {}), spare: docsOf(i).map((d) => d.doc).filter((doc) => isGlobal(doc) && !ownedOf(i).some((o) => o.doc === doc)) }], files: [...docsOf(i).map((d) => snapshotPath(i, d.topic)), ...shelfDocsOf(i).map((d) => snapshotPath(i, d.topic)), ...DECLARATION_FILES], bundled: GLOBAL_DOCS.map((g) => bundledPath(g.topic)), secrets: ((k) => (k ? [k] : []))(sourceSecretOf(ORG.neuron, i.source.keyEnv)) };
  },
  // 원천 키: 클라우드 환경은 프록시가 Bearer 머리 하나로 넣고(세션은 키 없이 보내고 원천은 Bearer를 받는다), 기기는 키 파일, CI는 원천을 읽을 때만(전역 문서만 읽으면 꾸러미 사본으로 돈다)
  // 키 없이 도는 원천(keyEnv 없음)은 비밀이 들지 않는다
  requires: (c) => {
    const s = c.intent!.source;
    const vault = sources().keyNameOf(s.kind, c.project.name);
    if (!s.keyEnv || vault === null) return [];
    const host = new URL(s.origin).host;
    // CI(확인표 없는 문)는 조직에 neuron이 있으면 원천을 neuron에서 NEURON_KEY로 읽는다: 선언의 원천 키를 CI에 바라지 않는다
    const ci = needsSourceKey(c.intent!), neuron = ORG.neuron;
    return [
      { feature: "원천(의도·메모리·작업 기록)", kind: "secret", env: s.keyEnv, vault, host, header: { name: "Authorization", value: `Bearer {{vault:${vault}}}` }, device: `키 파일 ~/${deviceKeyFile(vault)}(node ${AGENT_FILE} key에 표준 입력으로)`, places: ["cloud", "device", ...(ci && !neuron ? (["ci"] as const) : [])] },
      ...(ci && neuron ? [{ feature: "원천(CI가 neuron에서 읽기)", kind: "secret" as const, env: NEURON_KEY_ENV, host: new URL(neuron.url).host, places: ["ci" as const] }] : []),
    ];
  },
  contribute(c: NeuronConfig, f: Facts): Contribution {
    const i = c.intent!;
    const needs: Need[] = [];
    const needsKey = needsSourceKey(i);
    const keyEnv = i.source.keyEnv;
    const readEnv = sourceSecretOf(ORG.neuron, keyEnv);
    if (needsKey && readEnv && !f.secrets[readEnv]) needs.push({ by: "intent", who: "human", say: `원천 문서를 읽을 비밀 ${readEnv}가 없어요: 있는 사본을 그대로 써요` });
    const left = keyEnv ? f.keys?.[keyEnv] : undefined;
    if (typeof left === "number" && left <= KEY_WARN_DAYS) needs.push({ by: "intent", who: "human", say: left <= 0 ? `원천 키 ${i.source.keyEnv}가 끝났어요: ${sources().sourceKindOf(i.source.kind).label}에서 다시 만들고 금고 원본과 사본(Actions 비밀 등)을 바꿔요` : `원천 키 ${i.source.keyEnv}가 ${left}일 뒤 끝나요: ${sources().sourceKindOf(i.source.kind).label}에서 다시 만들고 금고 원본과 사본(Actions 비밀 등)을 바꿔요` });
    for (const { topic, doc } of ownedOf(i)) if (f.writable?.[doc] === false) needs.push({ by: "intent", who: "human", say: `주인인 원천 ${topic}(${doc})을 ${keyEnv ?? "이 원천"}로 고칠 수 없어요: 그 문서나 위 문서가 이 키가 쓰지 못하는 캘린더의 항목에 붙어 있어요. 그 연결을 떼요(보호된 문서면 앱에서 잠깐 풀고)` });
    // 주인이 아닌 전역 문서는 꾸러미 사본이 원천 대신이라, 키가 그 캘린더를 못 봐도(404) 알리지 않는다
    const covered = (doc: string) => isGlobal(doc) && !!bundledOf(f, doc) && !ownedOf(i).some((d) => d.doc === doc);
    for (const [doc, why] of Object.entries(f.docErrors)) if (docsOf(i).some((d) => d.doc === doc) && !covered(doc)) needs.push({ by: "intent", who: "agent", say: `원천 문서 ${doc}를 읽지 못했어요(${why})` });
    // 원천 모양 하나: 의도 원천도 데이터베이스(의도 하나 = 행 하나)여야 한다. 글 원천이 남으면 판·관계를 행으로 보지 못한다
    for (const { topic, doc } of docsOf(i)) { const d = f.docs[doc]; const shape = d && notDatabase(`의도 원천 ${topic}`, doc, d); if (shape) needs.push({ by: "intent", who: "agent", say: `${shape}: 의도 하나를 행 하나로 옮겨요` }); }
    // 층을 모르는 문서: 관계 방향을 볼 수 없다(meta.layers). 선언에 layer를 적으면 사라진다
    for (const d of i.docs) if (!isGlobal(d.doc) && !layerOfTopic(i, d.topic)) needs.push({ by: "intent", who: "agent", say: `intent.docs ${d.topic}의 층을 적어요(layer: ${DECLARED_LAYERS.join("·")}): 층을 알아야 관계 방향을 봐요(rule:neuron.seven-layers)` });
    // .dna를 못 읽은 것도 키 실패면 막는다(읽지 못하면 homeProblems는 그 한 줄만 낸다)
    for (const say of homeProblems(c, f)) needs.push({ by: "intent", who: "agent", say });
    needs.push(...spaceNeeds(c, f), ...keyNeeds(c, f));
    // 어느 원천 행에도 없는 적용 조건(오타 등, 선언이든 세션 설정이든): 조용히 모든 조건 행을 접지 않게 할 것과 지시 글 한 줄로 알린다(2026-11-14, 대화 9a6adcc1)
    let unknownWhen: string[] = [];
    if (i.when?.length) {
      const known = new Set(docsOf(i).flatMap(({ topic, doc }) => [...(latest(i, f, topic, doc)?.body ?? "").matchAll(/^\s*-\s*적용 조건\s*:\s*(.+)$/gm)].flatMap((m) => conditionsOf(m[1]!))));
      unknownWhen = i.when.filter((x) => !known.has(x));
      for (const w of unknownWhen) needs.push({ by: "intent", who: "agent", say: `적용 조건(선언 intent.when·세션 설정 when) "${w}"는 어느 원천의 적용 조건에도 없어요(있는 것: ${[...known].sort().join(", ")}): 원천의 이름대로 적어요` });
    }
    // 사본은 세션 몫 맥락이다: 세울 때 원천에서 만들고 커밋하지 않는다(정적 0)
    const scope = { at: "session" as const, serves: "context" as const };
    const edits: FileEdit[] = docsOf(i).flatMap(({ topic, doc }) => {
      const d = f.docs[doc];
      if (!d) {
        const b = latest(i, f, topic, doc);
        return b?.from === "bundled" ? [{ path: snapshotPath(i, topic), by: "intent", ...scope, what: `사본 ← ${PRODUCT} 꾸러미 판 ${b.revision}`, next: () => bundledOf(f, doc)!.text }] : [];
      }
      const t = sourceText(d, previousOf(i, f, topic, doc));
      const where = `원천 문서 ${topic}(${doc})`;
      // 칸 모양: neuron이 만든 데이터베이스는 부분 스키마(공통 칸까지), 남의 문서(전역 원칙 등)는 의도 칸만
      for (const p of t.problems) needs.push({ by: "intent", who: "agent", say: `${where}: ${p}` });
      const ours = neuronDatabasesOf(c).includes(doc);
      if (d.fields) needs.push(...shapeNeeds("intent", where, ours ? PART_SCHEMAS.rules : FOREIGN_INTENT_SCHEMA, d.fields, ours));
      const before = previousOf(i, f, topic, doc);
      const silent = before ? silentEdits(before, t.body) : [];
      if (silent.length) needs.push({ by: "intent", who: "agent", say: `${where}: 판을 올리지 않고 바뀐 의도 ${silent.join(", ")}: 원천에서 그 행의 판을 올려요(rule:neuron.versions)` });
      return [{ path: snapshotPath(i, topic), by: "intent", ...scope, what: `사본 ← 판 ${d.revision}`, next: () => snapshotOf(doc, d.revision, t.body) }];
    });
    // 받은 선반의 의도 사본: show가 이 프로젝트 사본과 같이 읽는다(전문은 부를 때). 못 읽으면 있는 사본을 그대로 쓴다
    for (const { topic, doc } of shelfDocsOf(i)) {
      const d = f.docs[doc];
      if (!d) { if (f.docErrors[doc]) needs.push({ by: "intent", who: "agent", say: `받은 선반의 문서 ${doc}를 읽지 못했어요(${f.docErrors[doc]}): 있는 사본으로 실어요` }); continue; }
      const t = sourceText(d, previousOf(i, f, topic, doc));
      edits.push({ path: snapshotPath(i, topic), by: "intent", ...scope, what: `선반 사본 ← 판 ${d.revision}`, next: () => snapshotOf(doc, d.revision, t.body) });
    }
    needs.push(...changelogNeeds(i, f));
    // 코드의 @intent 판 대조는 CI check가 원천을 키로 읽어 한다. 제품 코드가 의도를 읽어야 하면 `dna graph`나 원천을 읽는다(사본을 빌드 입력으로 삼지 않는다)
    // 사본 자리는 사본을 맡는 한 늘 밝힌다(이번에 고칠 사본이 없어도): 밝힌 세션 자리가 판마다 달라지면 만든 파일 목록(.dna/made.json)이 다시 돌릴 때마다 흔들렸다(2026-11-12)
    if (docsOf(i).length) edits.push(ignoreSessionFiles("intent", [`${i.dir}/`]));
    // 전역 문서의 주인 저장소(neuron 꾸러미)는 그 판의 사본을 꾸러미 자리에 커밋해 싣는다: 원천 키가 없는 새 저장소도 같은 규칙을 받는다.
    // 원천이 앞서도 막지 않는다(warn): 주인의 다음 apply가 들여온다
    // 두 사본은 폴더로 갈린다: 같은 폴더면 사본마다가 아니라 한 번 막는다
    // 조직 규칙은 주인이 neuron이 아니어도 꾸러미(메타의 주인 저장소)가 원천을 읽어 싣는다: 주인 저장소에 쓰면 원천 키 없는 소비자가 받을 곳이 없었다(검토 대화 efaf4f63d028aebc423a 차례 12)
    const isPackage = !!i.owns?.includes(META_DOC.topic);
    const owned = GLOBAL_DOCS.filter((x) => f.docs[x.doc] && (ORG_RULE_DOCS.some((r) => r.doc === x.doc) ? isPackage : i.owns?.includes(x.topic)));
    const clash = owned.length > 0 && i.dir === BUNDLED_DIR;
    if (clash) needs.push({ by: "intent", who: "agent", say: `intent.dir(${i.dir})가 꾸러미 사본 자리(${BUNDLED_DIR})와 같아요: 세울 때 만드는 사본은 다른 폴더(예: .dna/intents)에 둬요`, blocks: true, packaged: true });
    for (const g of clash ? [] : owned) {
      const d = f.docs[g.doc]!;
      const body = sourceText(d, null).body;
      edits.push({ path: bundledPath(g.topic), by: "intent", packaged: true, what: `꾸러미 사본 ← 판 ${d.revision}`, drift: "warn", next: () => snapshotOf(g.doc, d.revision, body) });
    }
    // 원천 데이터베이스의 내용 품질(세 겹 넘는 마디·옮긴 곳 없는 안 씀): 모양 검사로는 보이지 않는 것 중 정확히 가를 수 있는 것만
    const quality: QualityDoc[] = i.docs.flatMap(({ topic, doc }) => {
      const d = f.docs[doc];
      return d?.rows && !isGlobal(doc) ? [{ topic, rows: d.rows }] : [];
    });
    for (const say of qualityFindings(quality)) needs.push({ by: "intent", who: "agent", say });
    // 원천이 한 번에 읽는 길을 냈으면 선언에 더한다(행마다 읽던 요청이 데이터베이스마다 한 번이 된다): 새 판 받기 PR의 apply만으로 따라온다
    // 길과 고침은 그 원천 종류가 안다(SourceKind.upgrade): 틀은 원천의 길 이름을 모른다
    const upgrade = sources().sourceKindOf(i.source.kind).upgrade?.(i.source);
    if (upgrade) edits.push(...declarationEdit(f.files, "intent", upgrade.what, upgrade.edit));
    // 지시에 전문을 싣는 두 층: 전역 원칙(모든 저장소)과 이 프로젝트의 에이전트 규칙
    // 전역 원칙은 기본으로 색인(전문은 intent show, context.split: false면 전문), 메타 규칙은 한 줄 칸을 채운 행만 색인(굵은 문장 + 한 줄),
    // 프로젝트 규칙은 전문이되 실리는 때를 경로·부를 때로 적은 행은 스펙과 같은 길(색인 한 줄, 경로면 규칙 파일)
    const split = c.context?.split ?? true;
    /**
     * 주입 기본값(3층): 무엇을 싣나는 부분의 층 하나로 정한다(INJECT). 층은 docs의 layer 한 곳에서 온다(옛 역할 목록은 layer가 없을 때만 읽는다)
     * @intent principle:code.one-implementation@1 rule:neuron.seven-layers@1
     */
    const topicsAt = (layer: keyof typeof INJECT) => docsOf(i).filter((d) => layerOfTopic(i, d.topic) === layer).map((d) => d.topic);
    // 경로로 싣는 의도는 경로 규칙으로 늘 낸다: 파일로 풀지는 하네스 어댑터가 정한다(이 모듈은 하네스를 모른다)
    const pathRules: PathRule[] = [];
    // 적용 조건(선언 intent.when + 세션 when): 원칙·규칙(agentLoads)과 맥락·스펙·나중에 싣는 규칙(contextsOf)이 같은 조건을 본다
    const whenOpt = i.when ? { when: new Set(i.when) } : {};
    // 지시 글에 실은 의도의 묶음(3층): 칸을 그리는 같은 판단에서 모은다
    const parts: Partial<ContextBundle>[] = [];
    const laterRules = (topic: string, d: { body: string; revision: number }) => {
      const r = contextsOf(d.body, { explicit: true, ...whenOpt });
      for (const p of r.problems) needs.push({ by: "intent", who: "agent", say: `프로젝트 규칙 ${topic}: ${p}` });
      const later = r.contexts.filter((x) => x.load !== "늘");
      const doc = docsOf(i).find((x) => x.topic === topic)!.doc;
      for (const x of later.filter((y) => y.load === "경로")) pathRules.push(pathRuleOf(x, doc, d.revision, `경로 규칙 ← ${topic} 판 ${d.revision}`));
      return later;
    };
    // 적용 조건이 있는 원칙: 이 저장소가 그 조건의 자리(whenPaths 글롭)를 적었으면 경로 규칙으로 낸다(경로로 싣는 하네스는 그 파일을 만질 때 전문이 저절로 실린다: show로 읽게 하는 것보다 센 통로).
    // 원칙은 전역이라 경로를 모른다: 조건 → 자리는 저장소 선언에 둔다(meta.no-lower-names)
    const conditionalRules = (topic: string, d: { body: string; revision: number }) => {
      const doc = docsOf(i).find((x) => x.topic === topic)!.doc;
      for (const x of parseIntents(d.body).intents) {
        const cond = x.attrs?.["적용 조건"];
        const paths = cond && x.attrs?.["상태"] !== "안 씀" ? [...new Set(conditionsOf(cond).flatMap((k) => i.whenPaths![k] ?? []))] : [];
        if (paths.length) pathRules.push(pathRuleOf({ ...x, load: "경로", paths }, doc, d.revision, `조건 원칙 경로 규칙 ← ${topic} 판 ${d.revision}`));
      }
    };
    // 빼기 줄: 조직 규칙 글에 있는 것만 뺀다. 어느 조직 규칙 글에도 없는 id는 아래에서 알린다(조용히 넘기지 않는다)
    const excludes = i.excludes ?? [];
    const excludedFound = new Set<string>();
    const excludedIn = (body: string) => {
      const ids = new Set(parseIntents(body).intents.map((x) => x.id));
      const hit = excludes.filter((x) => ids.has(x.id));
      for (const x of hit) excludedFound.add(x.id);
      return hit;
    };
    const docOrigin = (topic: string, kind: OriginKind, label: string): Origin => ({ id: `doc:${docsOf(i).find((x) => x.topic === topic)!.doc}`, kind, name: `${label}: ${topic}` });
    const inline = (topics: readonly string[] | undefined, kind: "meta" | "principles" | "org-rules" | "rules", base: string): Section[] => (topics ?? []).flatMap((topic) => {
      const label = kind === "principles" && layerOfTopic(i, topic) === "product-principle" ? "제품 원칙" : base;
      const d = latest(i, f, topic, docsOf(i).find((x) => x.topic === topic)!.doc);
      if (!d) { needs.push({ by: "intent", who: "agent", say: `${label} ${topic}의 원천도 사본도 없어 지시에 싣지 못했어요` }); return []; }
      const how = INJECT[layerOfTopic(i, topic) as "meta" | "principle" | "org-rule" | "product-principle" | "rule"];
      // 뺀 조직 규칙(빼기 줄): 조직 규칙 절에서만 뺀다(메타·원칙·프로젝트 규칙은 빼기 줄이 닿지 않는다)
      const out = kind === "org-rules" ? excludedIn(d.body) : [];
      const gone = new Set(out.map((x) => x.id));
      const later = (how === "full" ? laterRules(topic, d) : []).filter((x) => !gone.has(x.id));
      if ((how === "index" || how === "title") && i.whenPaths) conditionalRules(topic, d);
      const loaded = agentLoads(kind === "org-rules" ? orgRulesText(d.body, topic, i) : d.body, { index: split && (how === "index" || (how !== "full" && how)), drop: new Set([...later.map((x) => x.id), ...gone]), ...(i.when && kind !== "meta" ? { when: new Set(i.when) } : {}) });
      parts.push({ always: loaded.loads.filter((x) => x.how === "full" || x.how === "guarded").map((x) => ({ ...x, from: topic })), onCall: loaded.loads.filter((x) => x.how === "index" || x.how === "skipped").map((x) => ({ ...x, from: topic })) }, contextItems(later, topic));
      const body = out.length ? `${nested(loaded.text)}\n\n${out.map((x) => `- 이 자리에서 뺀 조직 규칙: \`${x.id}\` (${x.why})`).join("\n")}` : nested(loaded.text);
      // 메타 규칙과 전역 원칙은 어느 프로젝트에나 같은 글이다(제품 원칙·프로젝트 규칙은 아니다)
      const global = kind === "meta" || kind === "org-rules" || (kind === "principles" && layerOfTopic(i, topic) !== "product-principle");
      const whose: OriginKind = kind === "meta" ? "everyone" : kind === "org-rules" ? "org" : kind === "principles" && global ? "everyone" : "project";
      return [{ id: `${kind}-${topic}`, title: `${label}: ${topic} (판 ${d.revision})`, from: docOrigin(topic, whose, label), body: later.length ? `${body}\n\n${contextSection(later, "규칙")}` : body, ...(global ? { scope: "global" as const } : {}) }];
    });
    // 네 층: 메타 규칙(neuron, 늘) → 전역 원칙 → 프로젝트 규칙 → (코드 의도는 사본·검사로만)
    // 맥락: 늘은 전문, 경로·부를 때는 색인. 경로 맥락마다 경로 규칙을 낸다
    const contextSections: Section[] = topicsAt("context").flatMap((topic) => {
      const doc = docsOf(i).find((x) => x.topic === topic)!.doc;
      const d = latest(i, f, topic, doc);
      if (!d) { needs.push({ by: "intent", who: "agent", say: `맥락 ${topic}의 원천도 사본도 없어 지시에 싣지 못했어요` }); return []; }
      const r = contextsOf(d.body, whenOpt);
      for (const p of r.problems) needs.push({ by: "intent", who: "agent", say: `맥락 ${topic}: ${p}` });
      for (const x of r.contexts.filter((y) => y.load === "경로")) pathRules.push(pathRuleOf(x, doc, d.revision, `경로 맥락 ← ${topic} 판 ${d.revision}`));
      const body = contextSection(r.contexts);
      parts.push(contextItems(r.contexts, topic));
      return body ? [{ id: `context-${topic}`, title: `맥락: ${topic} (판 ${d.revision})`, from: docOrigin(topic, "project", "맥락"), body }] : [];
    });
    // 스펙: 실리는 때를 적은 의도만 맥락과 같은 길로(경로면 규칙 파일, 지시 글에는 색인). 적지 않은 의도는 사본·검사로만.
    // 안내는 싣지 않는다: 사용자 에이전트에게 주는 글이라(제품이 MCP 안내 등으로 낸다) 이 저장소에서 일하는 에이전트의 지시 글이 아니다(구성도 14df4ee6 9절)
    const LOADED_LAYERS = { spec: "스펙" } as const;
    const specSections: Section[] = topicsAt("spec").flatMap((topic) => {
      const layer = "spec" as const;
      const doc = docsOf(i).find((x) => x.topic === topic)!.doc;
      const d = latest(i, f, topic, doc);
      if (!d) return [];
      const r = contextsOf(d.body, { explicit: true, ...whenOpt });
      if (!r.contexts.length) return [];
      for (const p of r.problems) needs.push({ by: "intent", who: "agent", say: `${LOADED_LAYERS[layer]} ${topic}: ${p}` });
      for (const x of r.contexts.filter((y) => y.load === "경로")) pathRules.push(pathRuleOf(x, doc, d.revision, `경로 ${LOADED_LAYERS[layer]} ← ${topic} 판 ${d.revision}`));
      parts.push(contextItems(r.contexts, topic));
      return [{ id: `${layer}-${topic}`, title: `${LOADED_LAYERS[layer]}: ${topic} (판 ${d.revision})`, from: docOrigin(topic, "project", LOADED_LAYERS[layer]), body: contextSection(r.contexts, LOADED_LAYERS[layer]) }];
    });
    // 경로 규칙을 모두 모은 뒤에 이름이 겹치는지 본다(프로젝트 규칙의 경로 행도 경로 규칙이 된다)
    const inlined = [...inline([META_DOC.topic], "meta", "메타 규칙"), ...inline([...topicsAt("principle"), ...topicsAt("product-principle")], "principles", "원칙"), ...inline(topicsAt("org-rule"), "org-rules", "조직 규칙"), ...inline(topicsAt("rule"), "rules", "프로젝트 규칙")];
    for (const x of excludes.filter((y) => !excludedFound.has(y.id))) needs.push({ by: "intent", who: "agent", say: `빼기 줄의 ${x.id}는 이 자리의 조직 규칙에 없어요: 조직 규칙 id인지 보고 그 줄을 고치거나 지워요(${NEURON_CLI} receive)` });
    const names = pathRules.map((r) => r.name);
    for (const n of new Set(names.filter((x, k) => names.indexOf(x) !== k))) needs.push({ by: "intent", who: "agent", say: `경로로 싣는 의도 둘이 같은 이름 ${n}이 돼요(종류를 뺀 id): 한쪽 id의 이름을 바꿔요` });
    // 받은 선반: 줄의 깊이대로 선반마다 제 절에 싣는다(메타·원칙 절은 받는 줄을 읽지 않는다). 실은 의도는 묶음에 들어 상한·--loads가 센다
    const shelfMemory: ShelfMemory[] = [];
    const shelfSections: Section[] = (i.shelves ?? []).flatMap((sh) => {
      const docs = sh.docs.flatMap((d) => { const x = latest(i, f, d.topic, d.doc); return x ? [{ topic: d.topic, body: x.body }] : []; });
      const m = sh.memory ? f.docs[sh.memory] : undefined;
      if (sh.memory && !m) needs.push({ by: "intent", who: "agent", say: `받은 선반 ${sh.name}의 메모리(${sh.memory})를 읽지 못해 싣지 않았어요${f.docErrors[sh.memory] ? `(${f.docErrors[sh.memory]})` : ""}` });
      // 분류 표: 못 읽으면 태그를 글자 그대로 맞대고 알린다(배움은 그대로 싣는다)
      const vd = sh.vocab ? f.docs[sh.vocab] : undefined;
      if (sh.vocab && !vd?.rows) needs.push({ by: "intent", who: "agent", say: `받은 선반 ${sh.name}의 분류 표(${sh.vocab})를 읽지 못해 위 낱말을 펼치지 않았어요${f.docErrors[sh.vocab] ? `(${f.docErrors[sh.vocab]})` : ""}` });
      const vocab = vd?.rows ? vocabOf(vd.rows) : undefined;
      for (const p of vocab?.problems ?? []) needs.push({ by: "intent", who: "agent", say: `받은 선반 ${sh.name}의 분류 표: ${p}` });
      const r = shelfSection({ shelf: sh, docs, ...(sh.memory && m?.rows ? { memory: { doc: sh.memory, rows: m.rows } } : {}), lines: sh.lines, ...(i.when ? { when: new Set(i.when) } : {}), show: SHOW_COMMAND, showRow: `${NEURON_CLI} shelf show "${sh.name}"`, ...(vocab ? { vocab: vocab.vocab } : {}) });
      for (const p of r.problems) needs.push({ by: "intent", who: "agent", say: p, blocks: true });
      const origin = (x: { depth: ShelfOrigin["depth"]; why?: string }): ShelfOrigin => ({ shelf: sh.name, depth: x.depth, ...(x.why ? { why: x.why } : {}) });
      parts.push({ always: r.items.filter((x) => x.how === "full").map((x) => ({ id: x.id, from: x.from, how: x.how, shelf: origin(x) })), onCall: r.items.filter((x) => x.how === "index").map((x) => ({ id: x.id, from: x.from, how: x.how, shelf: origin(x) })) });
      shelfMemory.push(...r.memory.map((x) => ({ ...origin(x), count: x.count })));
      return r.body ? [{ id: `shelf-${sh.id.slice(0, 8)}`, title: `선반: ${sh.name}`, from: { id: `shelf:${sh.id}`, kind: "pack", name: `선반: ${sh.name}` }, body: r.body }] : [];
    });
    const sections = [...inlined, ...specSections, ...contextSections, ...shelfSections];
    if (!topicsAt("rule").length) needs.push({ by: "intent", who: "agent", say: "이 저장소의 프로젝트 규칙 문서가 없어요: 메타 규칙을 이 저장소에 맞게 구체화한 문서를 원천에 만들고 intent.docs에 layer: \"rule\"로 걸어요" });
    // 옛 모양: 층은 docs의 layer 한 곳에 적는다(역할 목록은 아직 읽지만 두 곳에 적은 층은 곧 어긋난다)
    const moves = legacyRoles(i);
    if (moves.length) needs.push({ by: "intent", who: "agent", say: `층을 정하는 옛 목록이 선언에 있어요: ${moves.join("; ")}` });
    const context = mergeBundles([...parts.map((x) => ({ always: x.always ?? [], byPath: [], onCall: x.onCall ?? [] })), { always: [], byPath: pathRules, onCall: [], ...(shelfMemory.length ? { memory: shelfMemory } : {}) }]);
    return { edits, needs, setup: { pathRules, context, sections: [{ id: "intent", title: "의도(원칙·개념·명령·규칙)", from: guideOf("intent", "의도(원칙·개념·명령·규칙)"), body: `${howOf()}${i.owns?.includes(META_DOC.topic) ? "" : `\n${PROPOSE_HOW}`}${i.changelog ? `\n${CHANGE_HOW(ownedGlobalOf(i).length > 0)}` : ""}${split && (topicsAt("principle").length || topicsAt("product-principle").length) ? `\n${INDEX_HOW}` : ""}\n- 사본 폴더: \`${i.dir}\`${unknownWhen.length ? `\n- 적용 조건 ${unknownWhen.map((w) => `"${w}"`).join("·")}는 어느 원천 행에도 없어요: 오타면 자리 설정(세션 설정 when)이나 선언(intent.when)을 고쳐요. 그 조건으로 실릴 행이 없어요` : ""}` }, ...sections] } };
  },
};
