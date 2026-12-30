/**
 * 조직 값 받기(순수): 설치하는 쪽이 준 조직 값을 들어오는 경계(문: 틀의 입구 runCli, src/frame.ts)에서 한 번 읽고 모양을 본다. 꾸러미를 다시 굽지 않고 다른 조직이 neuron을 쓰게 한다.
 * 고르는 차례: 환경 변수 NEURON_ORG(파일 경로나 {로 시작하는 JSON 글) → 지금 폴더의 .dna/org.json(apply가 만든 사본) → 꾸러미 값.
 * 준 값은 통째로 쓴다(꾸러미 값과 칸마다 섞지 않는다): 섞으면 빠뜨린 칸이 남의 조직 값으로 조용히 채워진다(principle:data.fail-loudly).
 * 틀리면 모듈을 읽다 쌓임 글(stack)로 죽지 않고, 어디서 온 값의 어느 칸이 틀렸는지 사람이 읽을 글로 멈춘다.
 * 고르기(orgBoot)는 원천 종류 표 없이 모양만 보고, 집 원천 선언(home.source)은 문이 조립을 읽은 뒤 그 종류 표로 본다(orgSourceBad):
 * 조립의 구현은 읽힐 때 조직 값을 굳히니, 종류 표를 먼저 얻으려고 구현을 읽으면 준 값이 버려진다(contracts/org-shape ORG_DEFAULT_SLOT).
 * 부탁: 조정 전화 대화 fe13082b699a76347238 차례 1(회사 구축 "나"). 사람 허락: 대화 46bb7a577d098631af8f 차례 1("설정에 따라 다 가능한 구조로")
 * @intent principle:code.checked-at-boundary@1 principle:data.fail-loudly@1 principle:meta.one-source@3
 */
import { isOrgDraft, type Org, ORG_CHANGE_ENV, ORG_CHANGE_SHOWN, ORG_ENV, ORG_FILE, ORG_SHOWN, type OrgDraft, orgDraftProblems, type OrgGiven, orgProblems } from "../../contracts/org-shape";
import { resolveSource, type SourceKinds } from "./source-config";
import { PRODUCT } from "../../contracts/neuron-package";

/** 입구가 준 기본값이 온 곳(사람이 읽는 글) */
export const PACKAGED_FROM = `입구가 준 조직 기본값(${PRODUCT} 꾸러미는 src/contracts/org.json)`;

/**
 * 문이 읽은 결과: 준 값(given), 주지 않음(none, 꾸러미 값), 조직 값을 아직 안 줌(unset: 주지 않았고 입구의 기본값도 null, 틀만 받은 설치), 틀림(bad, 사람이 읽을 글).
 * unset은 틀린 것이 아니라 분명한 상태다: 문은 그 상태에서 조직 값 없이 되는 일(home new)만 열고 나머지는 조직 값을 달라고 멈춘다(가짜 값으로 돌지 않는다)
 * draft는 NEURON_ORG로 준 초안 조직 값(home 없이 neuron 조직만): 문은 그 neuron 조직에 집을 세우는 home new만 연다(조직 값 자리에 두지 않는다: 빈 집 값으로 돌지 않게)
 */
export type OrgBoot = { kind: "given"; given: OrgGiven } | { kind: "draft"; draft: { value: OrgDraft; from: string } } | { kind: "none" } | { kind: "unset" } | { kind: "bad"; message: string };

/** 조직 값 하나의 모양과 집 원천 선언을 본다(순수, 원천 종류 표는 문이 넘긴다): 틀린 칸마다 한 줄 */
export function orgValueProblems(x: unknown, kinds: SourceKinds): string[] {
  const bad = orgProblems(x);
  if (bad.length) return bad;
  const source = (x as Org).home.source;
  if (source === undefined) return [];
  const r = resolveSource(source, kinds);
  return r.ok ? [] : r.problems.map((p) => `home.source: ${p}`);
}

const badOf = (from: string, problems: readonly string[]) =>
  `${PRODUCT} 조직 값(${from})이 틀렸어요:\n${problems.map((p) => `- ${p}`).join("\n")}\n값의 칸과 뜻은 ${PRODUCT} 꾸러미 docs/README.md의 조직 값 절에 있어요. 값을 주지 않으려면 ${ORG_SHOWN}(옛 이름 ${ORG_ENV}도)를 비우고 ${ORG_FILE} 파일을 지워요.`;

/** 같은 값인가(순수): 칸 차례와 상관없이 본다 */
function canon(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(canon);
  if (x && typeof x === "object") return Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon((x as Record<string, unknown>)[k])]));
  return x;
}
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const differ = (a: Org, b: Org) => (Object.keys({ ...a, ...b }) as (keyof Org)[]).filter((k) => !same(a[k], b[k]));

/** 고른 조직 값(준 값, 없으면 기본값)의 집 원천 선언을 조립의 원천 종류 표로 본다(순수). 틀리면 사람이 읽을 글, 맞으면 null */
export function orgSourceBad(value: unknown, from: string, kinds: SourceKinds): string | null {
  const bad = orgValueProblems(value, kinds);
  return bad.length ? badOf(from, bad) : null;
}

/** 문이 고른 값을 명령이 알리는 한 줄(순수): 꾸러미 값이 아닐 때 어느 조직으로 도는지 보이게 */
export const orgNote = (g: OrgGiven) => `${PRODUCT} 조직 값: ${g.value.name}(${g.from})`;

/**
 * 준 조직 값을 고른다(순수). readPath(path)는 NEURON_ORG가 가리킨 파일(지금 폴더 기준)의 글, readOrgFile()은 루트의 .dna/org.json 글(없으면 둘 다 null).
 * standing()은 루트가 이미 neuron이 선 자리인가(실행기 .dna/dna.mjs가 있나): 사본이 없이 선 자리는 꾸러미 값의 조직으로 서 있다.
 * packaged는 입구가 준 기본값: 값을 주지 않을 때도 모양을 본다(기본값이 틀려도 쌓임 글 대신 이 글로 멈춘다). null이면 기본 조직이 없다(주지 않으면 unset). 집 원천 선언은 여기서 보지 않는다(orgSourceBad).
 * NEURON_ORG가 서 있는 조직(사본, 없으면 꾸러미 값)과 다르면 NEURON_ORG_CHANGE=1 없이는 멈춘다: 셸에 남은 NEURON_ORG가 남의 저장소에 사본을 쓰거나 사본을 덮지 못하게(한 기기에서 두 조직을 쓸 때)
 */
export function orgBoot(env: Readonly<Record<string, string | undefined>>, readPath: (path: string) => string | null, readOrgFile: () => string | null, packaged: unknown, standing: () => boolean = () => false): OrgBoot {
  const parse = (from: string, text: string): { ok: true; value: Org } | { ok: false; boot: OrgBoot } => {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch (e) {
      return { ok: false, boot: { kind: "bad", message: badOf(from, [`JSON으로 읽지 못했어요(${(e as Error).message})`]) } };
    }
    const bad = orgProblems(value);
    return bad.length ? { ok: false, boot: { kind: "bad", message: badOf(from, bad) } } : { ok: true, value: value as Org };
  };
  const copy = readOrgFile();
  const v = env[ORG_ENV]?.trim();
  if (!v) {
    if (copy === null) {
      if (packaged === null) return { kind: "unset" };
      const bad = orgProblems(packaged);
      return bad.length ? { kind: "bad", message: badOf(PACKAGED_FROM, bad) } : { kind: "none" };
    }
    const r = parse(ORG_FILE, copy);
    return r.ok ? { kind: "given", given: { value: r.value, from: ORG_FILE } } : r.boot;
  }
  const inline = v.startsWith("{");
  const from = inline ? `${ORG_SHOWN}(JSON 글)` : `${ORG_SHOWN}(${v})`;
  const text = inline ? v : readPath(v);
  if (text === null) return { kind: "bad", message: badOf(from, [`${ORG_SHOWN}가 가리키는 ${v} 파일이 없어요(지금 폴더 기준 경로나 절대 경로)`]) };
  // 초안(home 없이 neuron 조직만): 집을 세우기 전의 값이라 서 있는 조직과 견주지 않는다(home new는 저장소에 쓰지 않는다)
  const draft = ((): OrgBoot | null => {
    let value: unknown;
    try { value = JSON.parse(text); } catch { return null; }
    if (!isOrgDraft(value)) return null;
    const bad = orgDraftProblems(value);
    return bad.length ? { kind: "bad", message: badOf(from, bad) } : { kind: "draft", draft: { value: value as OrgDraft, from } };
  })();
  if (draft) return draft;
  const r = parse(from, text);
  if (!r.ok) return r.boot;
  if (env[ORG_CHANGE_ENV] !== "1") {
    // 서 있는 조직: 사본(깨졌으면 비교할 것이 없어 다르다고 본다), 사본 없이 선 자리면 꾸러미 값
    const now = copy !== null ? { from: ORG_FILE, value: ((): unknown => { try { return JSON.parse(copy); } catch { return null; } })() } : standing() && packaged !== null ? { from: `${PRODUCT} 꾸러미 값`, value: packaged } : null;
    if (now && !same(now.value, r.value)) {
      const keys = orgProblems(now.value).length ? [] : differ(now.value as Org, r.value);
      const name = (now.value as { name?: unknown } | null)?.name;
      return { kind: "bad", message: `이 자리의 조직 값과 ${ORG_SHOWN}가 달라요${keys.length ? `(다른 칸: ${keys.join(", ")})` : ""}.\n- 이 자리: ${typeof name === "string" ? name : "?"}(${now.from})\n- 받은 값: ${r.value.name}(${from})\n셸에 남은 ${ORG_SHOWN}(옛 이름 ${ORG_ENV}도)면 비워요(이 자리의 값으로 돌아요). 이 자리의 조직 값을 바꾸려는 것이면 ${ORG_CHANGE_SHOWN}=1을 함께 줘요(apply가 ${ORG_FILE} 사본을 새 값으로 써요).` };
    }
  }
  return { kind: "given", given: { value: r.value, from } };
}
