/**
 * 의도 문서의 모양(원천은 사람이 읽는 문서, 사본은 그 글 그대로).
 * - 영역 문서: `### 이름` 다음 줄 `` `rule:a.b` · 판 N ``, 설명 문단, 관계 목록(`- 지키는 규칙: \`rule:c\`` 가리킨 판까지 적으려면 `rule:c@2`)
 * - 원칙 문서: 목록 한 줄이 원칙 하나. `- **이름.** 설명 … \`principle:a.b\` · 판 N`처럼 줄 끝에 주소
 * - 속성(한 줄·실리는 때 등, vocabulary INTENT_ATTRS): 관계와 같은 `- 이름: 값` 줄. 원칙은 그 목록 줄 바로 아래 들여 쓴 줄
 * 코드는 주석 `@intent <id>@<판>`(여럿은 띄어 쓴다)으로 구현을 적는다
 */
import { guardRefs } from "./guard";
import { ID_PREFIX, INTENT_ATTRS, INTENT_KINDS, INTENT_RELATIONS, PARENT_RELATIONS, type IntentAttr, type IntentAttrs, type IntentKind, type IntentRelation } from "./vocabulary";

export type IntentLink = { relation: IntentRelation; to: string; rev: number | null };
export type Intent = { id: string; kind: IntentKind; title: string; rev: number; text: string; line: number; links: IntentLink[]; attrs?: IntentAttrs };
export type IntentProblem = { line: number; message: string };

/** 어휘를 이 파일의 이름으로 둔다: 읽기(parseIntents)와 보기(intentShowOf)를 의존성 없는 스크립트(.dna/agent.mjs)에 글로 옮겨 실을 때 이 이름 그대로 함께 싣는다(INTENT_GRAMMAR) */
const ATTRS = INTENT_ATTRS, RELATIONS = INTENT_RELATIONS, KINDS = INTENT_KINDS, PARENTS = [...PARENT_RELATIONS] as readonly string[];
const KIND = ID_PREFIX;
const NAME = "[a-z0-9.-]+";
const HEAD = /^###\s+(.+?)\s*$/;
const ID = new RegExp(`^\`((${KIND}):${NAME})\`\\s*·\\s*판\\s*(\\d+)\\s*$`);
/** id를 적으려 한 줄(모양은 틀려도): `소문자:…` 하나만, 또는 그 뒤 ·. ### 아래 이 줄이 있으면 의도이고, 모양이 틀리면 문제로 알린다(코드로 시작하는 글 문단은 아니다) */
const ID_TRY = /^`[a-z]+:[^`]*`\s*(?:·.*)?$/;
const BULLET = new RegExp(`^-\\s+\\*\\*(.+?)\\*\\*\\s*(.*?)\\s*\`((principle):${NAME})\`\\s*·\\s*판\\s*(\\d+)\\s*$`);
const LINK = /^-\s*([^:]+):\s*(.+)$/;
const REF = /^([a-z]+:[A-Za-z0-9._-]+)(?:@(\d+))?$/;

/** 사본(또는 원천 글)에서 의도를 읽는다. 모양이 틀린 곳은 problems로 */
export function parseIntents(text: string): { intents: Intent[]; problems: IntentProblem[] } {
  const lines = text.split("\n");
  const intents: Intent[] = [];
  const problems: IntentProblem[] = [];
  let cur: Intent | null = null;
  // 지금 `## 종류` 묶음의 종류: id 앞머리가 종류가 아닌 옛 id(OLD_ID_PREFIXES)는 여기서 종류를 안다
  let section: IntentKind | undefined;
  // 원칙 목록 줄 바로 아래 들여 쓴 속성 줄만 그 원칙에 붙는다(다른 줄이 오면 끊긴다)
  let bulleted: Intent | null = null;
  // 본문 안에서 빈 줄을 지났는지(다음 글 줄이 새 문단)
  let gap = false;
  /** 속성 줄이면 붙이고 true */
  const attr = (x: Intent, line: string, i: number): boolean => {
    const m = LINK.exec(line);
    const name = m?.[1]!.trim();
    if (!m || !name || !Object.hasOwn(ATTRS, name)) return false;
    const a = name as IntentAttr, value = m[2]!.trim();
    const options = ATTRS[a].options as readonly string[] | null;
    if (options && !options.includes(value)) problems.push({ line: i + 1, message: `"${a}"는 ${options.join("·")} 가운데 하나예요(지금 ${value})` });
    if (x.attrs?.[a] !== undefined) problems.push({ line: i + 1, message: `"${a}"가 두 번 있어요` });
    x.attrs = { ...x.attrs, [a]: value };
    return true;
  };
  lines.forEach((raw, i) => {
    const line = raw.trim();
    const bullet = BULLET.exec(line);
    if (bullet) {
      bulleted = { id: bullet[3]!, kind: "principle", title: bullet[1]!.replace(/\.$/, ""), rev: Number(bullet[5]), text: bullet[2]!, line: i + 1, links: [] };
      intents.push(bulleted);
      cur = null;
      return;
    }
    if (bulleted && /^\s+-/.test(raw) && attr(bulleted, line, i)) return;
    if (line) bulleted = null;
    if (/^#{1,2}\s/.test(line)) { cur = null; section = (Object.keys(KINDS) as IntentKind[]).find((k) => line === `## ${KINDS[k]}`); return; }
    const head = HEAD.exec(line);
    if (head) {
      const below = (lines.slice(i + 1).find((l) => l.trim()) ?? "").trim();
      const id = ID.exec(below);
      // id를 적으려 한 줄(`종류:이름`으로 시작)이 아니면 의도가 아니라 글의 소제목이다(안내·맥락 문서의 분류 머리): 앞 의도를 끊고 글로 둔다.
      // 2026-11-15 review 안내(review-rubric)의 `### data`·`### code`가 의도로 읽혀 check가 실패했다(review, 전화 대화 29f827bbbe881c6bd5e6)
      if (!id && !ID_TRY.test(below)) { cur = null; return; }
      if (!id) { problems.push({ line: i + 1, message: `의도 "${head[1]}" 아래 첫 줄에 \`종류:이름\` · 판 N이 없어요` }); cur = null; return; }
      const kind = Object.hasOwn(KINDS, id[2]!) ? (id[2] as IntentKind) : section;
      if (!kind) { problems.push({ line: i + 1, message: `의도 ${id[1]}의 종류를 몰라요: 앞머리 ${id[2]}는 종류가 아니에요(\`## ${KINDS.rule}\` 같은 종류 묶음 아래에 둬요)` }); cur = null; return; }
      cur = { id: id[1]!, kind, title: head[1]!, rev: Number(id[3]), text: "", line: i + 1, links: [] };
      intents.push(cur);
      gap = false;
      return;
    }
    if (!cur || ID.test(line)) return;
    const link = LINK.exec(line);
    const c: Intent = cur;
    if (attr(c, line, i)) return;
    if (link && Object.hasOwn(RELATIONS, link[1]!.trim())) {
      const relation = link[1]!.trim() as IntentRelation;
      if (RELATIONS[relation].from !== c.kind) problems.push({ line: i + 1, message: `${KINDS[c.kind]}에는 "${relation}"를 쓰지 않아요` });
      for (const m of link[2]!.matchAll(/`([^`]+)`/g)) {
        const r = REF.exec(m[1]!);
        if (!r) { problems.push({ line: i + 1, message: `가리키는 주소의 모양이 틀렸어요: ${m[1]}` }); continue; }
        c.links.push({ relation, to: r[1]!, rev: r[2] ? Number(r[2]) : null });
      }
      return;
    }
    // 빈 줄은 문단을 나눈다(여러 문단인 행 본문이 사본을 오가도 그대로). 목록 줄은 제 줄에 두고, 나머지 줄은 한 문단으로 잇는다
    if (!line) { if (c.text) gap = true; return; }
    c.text = c.text ? `${c.text}${gap ? "\n\n" : /^(?:[-*]|\d+\.)\s/.test(line) ? "\n" : " "}${line}` : line;
    gap = false;
  });
  const seen = new Set<string>();
  for (const x of intents) { if (seen.has(x.id)) problems.push({ line: x.line, message: `같은 의도 id가 둘이에요: ${x.id}` }); seen.add(x.id); }
  return { intents, problems };
}

/**
 * 글에서 고른 의도의 자리(### 머리부터 다음 머리 앞까지, 원칙 목록 줄과 그 아래 들여 쓴 속성 줄)를 빼고 빈 줄을 하나로 모은다.
 * 사본과 원천이 그 의도들 말고는 같은지 견줄 때 쓴다(원천이 판을 올려 앞선 것과 손으로 고친 것을 가르려고)
 */
export function withoutIntents(text: string, ids: ReadonlySet<string>): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let skip: "head" | "bullet" | null = null;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (skip === "bullet" && /^\s+-/.test(raw)) return;
    if (skip === "head" && !/^#{1,6}\s/.test(line) && !BULLET.test(line)) return;
    skip = null;
    const bullet = BULLET.exec(line);
    if (bullet && ids.has(bullet[3]!)) { skip = "bullet"; return; }
    if (HEAD.test(line)) {
      const id = ID.exec((lines.slice(i + 1).find((l) => l.trim()) ?? "").trim());
      if (id && ids.has(id[1]!)) { skip = "head"; return; }
    }
    out.push(raw.trimEnd());
  });
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** 코드 주석의 표시: `@intent rule:series.stale-write@1`(여럿은 띄어 쓴다). 판을 빼면 rev null(검사가 판을 적으라고 알린다) */
export function intentMarks(text: string): { id: string; rev: number | null; line: number }[] {
  const out: { id: string; rev: number | null; line: number }[] = [];
  const kinds = new RegExp(`^((?:${KIND}):${NAME})(?:@(\\d+))?$`);
  text.split("\n").forEach((l, i) => {
    const m = /@intent\s+(.+)$/.exec(l);
    if (!m) return;
    for (const tok of m[1]!.replace(/\*\/.*$/, "").trim().split(/\s+/)) {
      const t = kinds.exec(tok);
      if (t) out.push({ id: t[1]!, rev: t[2] ? Number(t[2]) : null, line: i + 1 });
    }
  });
  return out;
}

/** 글의 지문(FNV-1a 64비트, 순수·의존 없음): 겹침을 막는 비밀이 아니라 같은 글인지 보는 지문이다 */
export function textPrint(text: string): string {
  let h = 0xcbf29ce484222325n;
  for (const b of new TextEncoder().encode(text)) h = BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n);
  return h.toString(16).padStart(16, "0");
}

/**
 * 사본 파일: 맨 위 한 줄에 원천(문서 id·판)과 글의 지문을 적고 글은 그대로.
 * 지문은 글을 손으로 고쳤는지 원천 없이 가르는 표시다(check의 copies가 본다): 원천을 읽지 못하는 자리(키 없는 CI)에서도 판정이 딱 갈린다.
 * 지문은 머리 줄 끝에 더했다(2026-11-17): 머리를 읽는 옛 판(`[^\n]*`)은 모르는 끝을 건너뛴다
 * @intent principle:meta.check-over-memory@2 principle:meta.one-source@3 principle:code.decisive-checks@1 principle:code.api-compat@3
 */
/**
 * 사본 글의 지문: 손 고침이 아닌데 글이 바뀌는 길(줄 끝 CRLF로 받기, 줄 끝 빈칸·끝 빈 줄을 지우는 편집기·포매터)은 고르고 센다.
 * 고르는 것은 보이지 않는 빈칸뿐이다. 글자가 바뀌면(포매터가 목록 기호·표를 바꾼 것도) 손 고침으로 가른다: 사본은 포매터에서 뺀다(README)
 */
export const copyPrint = (body: string) => textPrint(body.replace(/\r\n/g, "\n").split("\n").map((l) => l.trimEnd()).join("\n").trimEnd());
export const snapshotHeader = (doc: string, revision: number, body: string) => `<!-- 원천 문서 ${doc} · 판 ${revision}. 손으로 고치지 않아요: 원천에서 고치고 가져와요 · 지문 ${copyPrint(body)} -->`;
export const snapshotOf = (doc: string, revision: number, body: string) => `${snapshotHeader(doc, revision, body)}\n\n${body.trimEnd()}\n`;
const SNAPSHOT_HEAD = /^<!-- 원천 문서 (\S+) · 판 (\d+)\. [^\r\n]*? -->\r?\n\r?\n/;
/** 사본에서 원천 문서·판·글(과 지문이 있으면 지문)을 되읽는다(사본 모양이 아니면 null) */
export function readSnapshot(text: string): { doc: string; revision: number; body: string; print?: string } | null {
  const m = SNAPSHOT_HEAD.exec(text);
  if (!m) return null;
  const print = / · 지문 ([0-9a-f]{16}) -->\r?\n\r?\n$/.exec(m[0])?.[1];
  return { doc: m[1]!, revision: Number(m[2]), body: text.slice(m[0].length).trimEnd(), ...(print ? { print } : {}) };
}
/** 사본을 손으로 고쳤나(순수): 머리에 지문이 있고 글의 지문과 다르면 true. 사본 모양이 아니거나 지문이 없는 옛 사본이면 false(가를 수 없다: 다음 세우기가 지문을 단다) */
export function handEdited(text: string): boolean {
  const s = readSnapshot(text);
  return !!s?.print && copyPrint(s.body) !== s.print;
}

const ATTR_LINE = new RegExp(`^\\s*-\\s*(${Object.keys(INTENT_ATTRS).join("|")})\\s*:\\s*(.*?)\\s*$`);
const RETIRED = "안 씀";

/**
 * 사본 글 → 에이전트 지시에 실을 글: 속성 줄(어디에·언제 싣나)은 싣지 않고, 상태가 "안 씀"인 의도는 통째로 뺀다(id는 사본에 남아 코드 표시가 이어진다).
 * 속성이 없는 사본은 글자 하나 바뀌지 않는다(골든 시험). 문서 끝의 함께 보기(--- 아래)도 뺀다.
 * index: 원칙 목록 줄을 색인(굵은 문장 + 한 줄 칸이 있으면 그것 + id)으로만 싣는다(context.split). 전문은 `npx neuron intent show <id>`로 읽는다.
 * "title"이면 한 줄 칸이 있어도 굵은 문장과 id만 싣는다(전역 원칙).
 * "line"이면 한 줄 칸이 있는 원칙만 색인으로 싣고 나머지는 전문이다(메타 규칙: 행마다 한 줄을 채운 만큼 줄어든다).
 * 한 줄의 까닭(— 왜: …)은 색인에 싣지 않는다(전문에 있다).
 * drop: 이 id의 의도(### 머리 덩이)는 싣지 않는다(실리는 때가 경로·부를 때인 프로젝트 규칙: 색인과 규칙 파일로 따로 싣는다)
 * @intent rule:neuron.nodes@1 rule:neuron.context-size@1
 */
/**
 * 적용 조건 칸("서버, 클라이언트 앱")을 조건 하나씩으로. 괄호 안은 그 조건의 설명이라 쉼표·가운뎃점으로 가르지 않는다:
 * "옛 판과 새 판이 같이 도는 곳(배포 사이, 출시된 앱)"은 조건 하나이고, 괄호까지 쓴 이름과 괄호 앞 이름("옛 판과 새 판이 같이 도는 곳") 둘 다 그 조건의 이름이다.
 * 2026-11-14 괄호 안까지 갈라 조건이 "…곳(배포 사이"·"출시된 앱"·"…읽을 때)" 셋이 되어, 저장소가 조건 이름을 적어도 맞지 않았다(전화 대화 5f228ff4)
 */
export function conditionsOf(v: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of v) {
    if (ch === "(" || ch === "（") depth++;
    else if ((ch === ")" || ch === "）") && depth > 0) depth--;
    if (depth === 0 && (ch === "," || ch === "·")) { parts.push(cur); cur = ""; continue; }
    cur += ch;
  }
  parts.push(cur);
  return [...new Set(parts.map((x) => x.trim()).filter(Boolean).flatMap((x) => {
    const name = x.replace(/\s*[(（][^]*[)）]\s*$/, "").trim();
    return name && name !== x ? [x, name] : [x];
  }))];
}

/**
 * when: 이 저장소에 맞는 적용 조건(선언 intent.when). 있으면 조건이 하나도 맞지 않는 원칙은 싣지 않고 끝에 id만 한 줄로 둔다(부르면 읽어요).
 * 없으면 모두 싣는다. 2026-11-04 조건이 없는 저장소에도 캘린더·출시된 앱 원칙이 실렸다(제보 429bf1af, rule:neuron.seven-layers의 "환경·스택은 적용 조건")
 */
export function agentText(body: string, opts: AgentTextOptions = {}): string {
  return agentLoads(body, opts).text;
}
export type AgentTextOptions = { index?: boolean | "line" | "title"; drop?: ReadonlySet<string>; when?: ReadonlySet<string> };
/** 의도 하나를 지시 글에 어떻게 실었나: 전문(full), 시험이 지켜 한 줄(guarded), 색인 한 줄(index, 전문은 부를 때), 조건이 맞지 않아 id만(skipped) */
export type AgentLoad = { id: string; how: "full" | "guarded" | "index" | "skipped" };
/** agentText와 같은 판단으로, 실은 글과 의도마다 어떻게 실었나(맥락 묶음이 글을 다시 읽지 않고 센다) */
export function agentLoads(body: string, opts: AgentTextOptions = {}): { text: string; loads: AgentLoad[] } {
  const loads: AgentLoad[] = [];
  const idOf = (sg: { lines: string[]; kind: string }) => (sg.kind === "head" ? /^`([a-z]+:[^`\s]+)` · 판 \d+/m.exec(sg.lines.join("\n"))?.[1] : /`([a-z]+:[^`\s]+)` · 판 \d+\s*$/.exec(sg.lines[0]!)?.[1]);
  const put = (sg: { lines: string[]; kind: string }, how: AgentLoad["how"]) => { const id = idOf(sg); if (id) loads.push({ id, how }); };
  const lines = body.split(/\n---\n/)[0]!.trim().split("\n");
  // 덩이: 원칙 목록 줄 + 바로 아래 들여 쓴 속성 줄 / ### 의도 하나(다음 머리나 원칙 줄까지) / 그 밖의 글
  const segs: { lines: string[]; kind: "text" | "bullet" | "head" }[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    const last = segs[segs.length - 1];
    const kind = BULLET.test(line) ? "bullet" : HEAD.test(line) ? "head" : /^#{1,2}\s/.test(line) ? "text" : null;
    if (kind) { segs.push({ lines: [raw], kind }); continue; }
    if (last?.kind === "bullet" && !(/^\s+-/.test(raw) && ATTR_LINE.test(raw))) { segs.push({ lines: [raw], kind: "text" }); continue; }
    if (!last) { segs.push({ lines: [raw], kind: "text" }); continue; }
    last.lines.push(raw);
  }
  const out: string[] = [];
  const skipped: string[] = [];
  for (const sg of segs) {
    if (sg.kind === "text") { out.push(...sg.lines); continue; }
    const attrs = sg.lines.map((l) => ATTR_LINE.exec(l)).filter((m): m is RegExpExecArray => !!m);
    if (attrs.some((m) => m[1] === "상태" && m[2] === RETIRED)) continue;
    const cond = attrs.find((m) => m[1] === "적용 조건")?.[2];
    if (opts.when && cond && !conditionsOf(cond).some((x) => opts.when!.has(x))) {
      const id = /`([a-z]+:[^`\s]+)` · 판 \d+/.exec(sg.lines.join("\n"))?.[1];
      if (id) { skipped.push(`\`${id}\``); loads.push({ id, how: "skipped" }); }
      continue;
    }
    // drop: 다른 자리(색인·경로 규칙 파일)에 싣는 의도는 여기서 뺀다
    if (opts.drop?.size && sg.kind === "head" && opts.drop.has(/^`([a-z]+:[^`\s]+)` · 판 \d+/m.exec(sg.lines.join("\n"))?.[1] ?? "")) continue;
    const kept = sg.lines.filter((l) => !ATTR_LINE.test(l));
    // 시험이 지키는 의도(지키는 것 칸에 `파일::시험`): 늘 읽힐 까닭이 줄어 머리·id와 한 줄만 싣는다(전문은 show). check가 그 시험이 돌고 있는지 본다
    const guard = attrs.find((m) => m[1] === "지키는 것")?.[2];
    if (sg.kind === "head" && guardRefs(guard).length && !attrs.some((m) => m[1] === "실리는 때" && m[2] === "늘")) {
      const idLine = kept.findIndex((l) => /^`[a-z]+:[^`\s]+` · 판 \d+/.test(l.trim()));
      const body = kept.slice(idLine + 1).filter((l) => l.trim() && !LINK.test(l.trim()));
      const one = attrs.find((m) => m[1] === "한 줄")?.[2] ?? /^(.+?[.!?])(?:\s|$)/.exec(body[0]?.trim() ?? "")?.[1] ?? body[0]?.trim();
      put(sg, "guarded");
      out.push(...kept.slice(0, idLine + 1), `${one ? `${one} ` : ""}(지키는 시험: ${guardRefs(guard).map((r) => `\`${r.file}\``).join(", ")}. 전문은 부를 때)`, "");
      continue;
    }
    // 색인: 원칙 한 줄을 굵은 문장과 id만으로(실리는 때가 늘이면 전문). 적용 조건이 있으면 함께 적어 언제 읽을지 보인다
    const whole = attrs.find((m) => m[1] === "한 줄")?.[2];
    // 한 줄 끝의 까닭(— 왜: …)은 싣지 않는다: 할 일은 앞 글에 다 있고, 까닭은 전문(show)에 있다. 까닭뿐인 한 줄은 그대로 둔다
    const line = whole?.replace(/\s+— 왜:[^]*$/, "") || whole;
    if (opts.index && (opts.index !== "line" || line) && sg.kind === "bullet" && !attrs.some((m) => m[1] === "실리는 때" && m[2] === "늘")) {
      const head = /^(\s*-\s*\*\*.+?\*\*)/.exec(kept[0]!)?.[1];
      const id = /`([a-z]+:[^`\s]+)` · 판 \d+\s*$/.exec(kept[0]!)?.[1];
      if (head && id) {
        const when = attrs.find((m) => m[1] === "적용 조건")?.[2];
        out.push(`${head}${line && opts.index !== "title" ? ` ${line}` : ""} \`${id}\`${when ? ` (${when})` : ""}`);
        loads.push({ id, how: "index" });
        continue;
      }
    }
    put(sg, "full");
    out.push(...kept);
  }
  // 안의 의도가 모두 빠진 ## 묶음 머리는 지운다(다음 글 있는 줄이 또 머리이거나 끝이면)
  const next = (k: number) => out.slice(k + 1).find((x) => x.trim())?.trim();
  const kept = out.filter((l, k) => !(/^##\s/.test(l.trim()) && (next(k) === undefined || /^#{1,2}\s/.test(next(k)!))));
  // 걸린 조건을 같이 적는다: 같은 저장소에서 세션마다 조건이 다를 수 있어(세션 설정 when) 어느 조건으로 걸렀는지 지시 글에서 읽혀야 한다
  if (skipped.length) kept.push("", `- 이 세션의 적용 조건(${[...opts.when!].join("·")})에 맞지 않아 싣지 않은 것: ${skipped.join(" ")}`);
  return { text: kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(), loads };
}

/** 의도의 한 줄(L1): "한 줄" 칸이 있으면 그것, 없으면 본문 첫 문장. 색인·아래 마디 목록에서 열기 전에 고르는 냄새가 된다 */
export function lineOf(x: { text: string; attrs?: IntentAttrs }): string | undefined {
  if (x.attrs?.["한 줄"]) return x.attrs["한 줄"];
  const first = x.text.trim().split("\n")[0]?.trim() ?? "";
  return /^(.+?[.!?])(?:\s|$)/.exec(first)?.[1] ?? (first || undefined);
}

/**
 * 의도 하나를 부른 글(색인으로 실린 의도를 읽을 때): 글·관계·속성, 그리고 아래 마디(이 의도에 "속한" 의도)는 이름과 한 줄만.
 * 한 번 부르면 한 단계만 내려간다(본문은 그 id로 다시 부른다, rule:neuron.nodes). show는 부르는 명령(`… show <id>`). 없으면 null.
 * `npx neuron intent show`와 `.dna/agent.mjs show`가 이 함수 하나를 쓴다
 * @intent rule:neuron.nodes@1 principle:code.one-implementation@1
 */
export function intentShowOf(intents: readonly Intent[], id: string, show: string): string | null {
  const x = intents.find((y) => y.id === id);
  if (!x) return null;
  const links = x.links.map((l) => `- ${l.relation}: \`${l.to}\``);
  const attrs = Object.entries(x.attrs ?? {}).map(([k, v]) => `- ${k}: ${v}`);
  const kids = intents.filter((y) => y.links.some((l) => PARENTS.includes(l.relation) && l.to === id)).map((y) => `- **${y.title}** \`${y.id}\`${lineOf(y) ? ` — ${lineOf(y)}` : ""}`);
  return [`${x.title}`, `\`${x.id}\` · 판 ${x.rev}`, "", x.text.trim(), ...(links.length || attrs.length ? ["", ...links, ...attrs] : []), ...(kids.length ? ["", `아래 마디(본문은 \`${show}\`):`, ...kids] : [])].join("\n").trimEnd();
}

/**
 * 코드 파일을 고칠 때 실을 글: 그 파일의 @intent 표시가 가리키는 의도의 전문(한도 max자까지, 넘는 것은 id만). 표시가 없거나 사본에 없으면 null.
 * 지시 글엔 원칙이 한 줄로만 실려서, 일하는 세션이 원칙을 알고도 고치는 순간엔 전문을 보지 않았다(2026-11-05 이식한 저장소의 같은 일 구현 여럿, "고칠 때 훅이 싣기")
 */
export function touchedIntentsOf(code: string, intents: readonly Intent[], show: string, max: number): string | null {
  const ids = [...new Set(intentMarks(code).map((m) => m.id))];
  const parts: string[] = [], over: string[] = [];
  let len = 0;
  for (const id of ids) {
    const t = intentShowOf(intents, id, show);
    if (!t) continue;
    if (len + t.length > max) { over.push(id); continue; }
    parts.push(t);
    len += t.length;
  }
  if (!parts.length && !over.length) return null;
  return ["이 파일이 구현하는 의도예요. 고친 것이 이것을 지키는지 봐요.", ...parts, ...(over.length ? [`(길어서 싣지 않았어요: ${over.map((id) => `\`${id}\``).join(", ")}. \`${show} <id>\`로 읽어요)`] : [])].join("\n\n---\n\n");
}

/** 읽기·보기를 스크립트에 옮겨 실을 때 함께 싣는 이름들(값 그대로): parseIntents·lineOf·intentShowOf·intentMarks·touchedIntentsOf가 이것과 인자·내장만 부른다 */
export const INTENT_GRAMMAR = { ATTRS, RELATIONS, KINDS, PARENTS, HEAD, ID, ID_TRY, BULLET, LINK, REF, KIND, NAME } as const;
export const INTENT_READERS = [parseIntents, lineOf, intentShowOf, intentMarks, touchedIntentsOf] as const;
