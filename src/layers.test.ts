/**
 * 층을 지킨다(가져오기·바깥 부르기). 세우기(setup)와 플랫폼 도구(tools)는 서로를 가져오지 않고 contracts의 값으로만 만난다.
 * 세우기 안에서 순수 층(domain·modules·agents·ci·compose)은 바깥을 모르고, 쓰임새는 포트만 알고, 어댑터는 조립 지점만 붙이고, 문(cli)은 조립 지점과 쓰임새만 부른다.
 * 따로 떼어 쓰게: 모듈끼리, 에이전트 어댑터끼리, 도구끼리 서로를 가져오지 않는다(목록 index만 모은다). 도구 안도 같은 층(domain·ports·use-cases·adapters)이다.
 * 꾸러미 경계(도식 "dna 프로젝트와 바인딩" 7a): core(계약·순수 판정)는 core만, tools(제품이 가져다 쓰는 것)는 core·tools만 가져온다. cli는 다 쓴다.
 * 제품이 tools만 받아도 cli가 딸려 오지 않게 하는 경계라, 꾸러미를 실제로 가르기(7b) 전에 같은 저장소 안에서 먼저 막는다
 * @guards src
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { globMatches } from "./contracts/glob";
import { frameMap } from "./framework-names";
import { PACKAGE_MAY, packageOf } from "./packages";

const SRC = join(import.meta.dirname);
/** 구현 예(틀의 칸 지도 src/frame-map.json): 제 층의 규칙에 더해 틀의 문(DOOR_LAYERS)을 가져와도 된다. 문 밖으로 닿는 길은 framework-code.test.ts가 표(reach)로 막는다 */
const IMPL = frameMap(join(SRC, "..")).parts.filter((p) => p.part === "구현 예").map((p) => globMatches(p.glob));
const isImpl = (rel: string) => IMPL.some((m) => m(`src/${rel}`));
/** 틀의 문이 있는 층: cli 꾸러미 몫(frame), tools 몫(source/frame), core 몫(contracts, contracts/frame.ts), 노드 없는 재기 묶음 몫(evals/frame). 어느 문을 쓸 수 있나는 꾸러미 경계가 가른다 */
const DOOR_LAYERS = ["frame", "source/frame", "contracts", "evals/frame"];
// 시험 글(.test.ts)과 시험만 쓰는 받침(__fixtures__: 꾸러미에 싣지 않는다, package.json files)은 층이 아니다
const files = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? (n === "__fixtures__" ? [] : files(join(d, n))) : n.endsWith(".ts") && !n.endsWith(".test.ts") ? [join(d, n)] : []));
/** 층 이름: setup은 둘째 마디까지(setup/domain …), 도구 안은 tools/<id>/<층>(index.ts는 tools/<id>), 나머지는 첫 마디 */
function layerOf(rel: string): string {
  if (rel === "../intents/products.json.ts" || rel === "../intents/products.json") return "data:products.json";
  const parts = rel.replace(/\.ts$/, "").split("/");
  if (parts[0] === "setup" || parts[0] === "metrics" || parts[0] === "feedback" || parts[0] === "session" || parts[0] === "selftest" || parts[0] === "testaudit" || parts[0] === "evals" || parts[0] === "floor" || parts[0] === "publish" || parts[0] === "directory" || parts[0] === "source") return `${parts[0]}/${parts[1]}`;
  if (parts[0] === "tools") {
    if (parts.length === 2) return "tools";
    if (parts.length === 3) return parts[2] === "index" ? `tools/${parts[1]}` : `tools/${parts[1]}/${parts[2]}`;
    return `tools/${parts[1]}/${parts[2]}`;
  }
  return parts[0]!;
}
/** 도구 안의 층(도구마다 같은 규칙) */
function toolRule(layer: string): { may: string[]; nodeOk?: boolean } | undefined {
  const m = /^tools\/([^/]+)(?:\/(.+))?$/.exec(layer);
  if (!m) return undefined;
  const t = `tools/${m[1]}`;
  const rules: Record<string, { may: string[]; nodeOk?: boolean }> = {
    "": { may: [`${t}/domain`, `${t}/ports`, `${t}/use-cases`, "contracts"] },
    domain: { may: [`${t}/domain`, "contracts"] },
    ports: { may: [`${t}/domain`] },
    "use-cases": { may: [`${t}/domain`, `${t}/ports`, "contracts"] },
    adapters: { may: [`${t}/domain`, `${t}/ports`, `${t}/adapters`], nodeOk: true },
  };
  return rules[m[2] ?? ""];
}

/** 층마다 가져와도 되는 층. node:*는 nodeOk인 층만 */
const ALLOWED: Record<string, { may: string[]; nodeOk?: boolean }> = {
  contracts: { may: ["contracts", "directory/index"] },
  intent: { may: ["intent"] },
  // 옛 모양 세기(7d)가 옛 속 경로의 새 꾸러미를 꾸러미 표에서 읽는다(표는 순수, 가져오는 것 없음)
  "setup/domain": { may: ["setup/domain", "intent", "contracts", "packages", "floor/contract", "directory/index"] },
  // 모듈은 재기 계약(metrics/domain, 순수)을 가져와 훅 스크립트에 같은 함수를 글로 싣는다(signals)
  // 세션 판정 층(session/domain)도 같다: 입구 스크립트(agent.mjs)에 판정 함수를 글로 싣고 어댑터만 둔다
  // 원천 종류의 키 풀이·선(키 묻기·주소 환경 변수 등)은 조립(assembly)에서 부를 때 읽는다: 모듈은 구현(source/adapters)도 우리 층도 이름으로 가져오지 않는다(0.390.0에 걷음)
  "setup/modules": { may: ["setup/domain", "setup/modules", "intent", "contracts", "metrics/domain", "session/domain", "assembly", "floor/contract", "directory/index"] },
  // 하네스 어댑터는 계약(contracts: 하네스 계약·명령 글)을 읽는다
  "setup/agents": { may: ["setup/domain", "setup/agents", "contracts"] },
  "setup/ci": { may: ["setup/domain", "contracts"] },
  // 조립(compose)은 깐 하네스 어댑터 표를 조립(assembly().harnesses.agents)에서 부를 때 읽는다
  "setup/compose": { may: ["setup/domain", "setup/modules", "setup/ci", "assembly"] },
  "setup/ports": { may: ["setup/domain"] },
  "setup/use-cases": { may: ["setup/domain", "setup/compose", "setup/modules", "setup/ports", "setup/use-cases", "intent", "contracts", "directory/index"] },
  "setup/adapters": { may: ["setup/domain", "setup/ports", "setup/adapters", "source/adapters", "contracts"], nodeOk: true },
  tools: { may: ["contracts", "tools/*"] },
  // 재기(metrics): 계약은 순수하고, 쓰임새는 포트만, 어댑터만 바깥(fetch)을 부른다
  "metrics/domain": { may: ["metrics/domain", "contracts"] },
  "metrics/ports": { may: ["metrics/domain"] },
  "metrics/use-cases": { may: ["metrics/domain", "metrics/ports"] },
  "metrics/adapters": { may: ["metrics/domain", "metrics/ports"], nodeOk: true },
  "metrics/mcp": { may: ["metrics/domain"] },
  // 제보(feedback): 계약은 contracts, 쓰임새는 포트만, 어댑터만 바깥(fetch)을 부른다. index는 꾸러미의 문(@<조직 범위>/dna-tools/feedback)
  "feedback/ports": { may: ["contracts"] },
  "feedback/use-cases": { may: ["contracts", "feedback/ports"] },
  "feedback/adapters": { may: ["contracts", "feedback/ports", "feedback/adapters", "source/adapters"], nodeOk: true },
  // 원천 어댑터(source/adapters): 원천 계약(contracts/source)만 알고 바깥(fetch)을 부른다. 세우기·제보 어댑터가 그 위에 선다
  "source/adapters": { may: ["contracts", "source/adapters"] },
  // 틀의 문 가운데 tools 꾸러미 몫(source/frame.ts): 원천 계약(core 몫의 문)·HTTP 받침·제보 받는 함을 다시 낸다
  "source/frame": { may: ["contracts", "source/adapters", "feedback/ports", "feedback/adapters"] },
  "feedback/index": { may: ["contracts", "feedback/ports", "feedback/use-cases"] },
  // 세션 판정 층(session/domain): 순수하고 어떤 어댑터도 가져오지 않는다(rule:neuron.abstract-first의 import 방향 한 줄)
  "session/domain": { may: ["session/domain", "contracts"] },
  // 스스로 시험: 판정은 순수, 쓰임새는 포트만, 자리 어댑터만 바깥(프로세스·파일)을 부르고 하네스 이름은 표(contracts의 HarnessProbe)로만 받는다
  "selftest/domain": { may: ["selftest/domain", "contracts"] },
  "selftest/ports": { may: ["contracts"] },
  "selftest/use-cases": { may: ["selftest/domain", "selftest/ports", "contracts"] },
  "selftest/adapters": { may: ["selftest/ports", "contracts"], nodeOk: true },
  // 시험 정리(neuron tests): 판정은 domain, 시험 도구·보고서는 어댑터만 안다
  "testaudit/domain": { may: ["testaudit/domain"] },
  "testaudit/ports": { may: ["testaudit/domain"] },
  "testaudit/use-cases": { may: ["testaudit/domain", "testaudit/ports"] },
  "testaudit/adapters": { may: ["testaudit/domain", "testaudit/ports", "testaudit/adapters"], nodeOk: true },
  // 지시 글 재기(dna eval): 판정·묶음 계약은 순수, 쓰임새는 포트만, 모델 어댑터만 바깥(fetch)을 부른다
  "evals/domain": { may: ["evals/domain"] },
  "evals/frame": { may: ["evals/domain"] },
  "evals/ports": { may: ["evals/domain"] },
  "evals/use-cases": { may: ["evals/domain", "evals/ports"] },
  "evals/adapters": { may: ["evals/domain", "evals/ports"] },
  // 검사 바닥(src/floor, 따로 선 꾸러미 neuron-floor): 선언의 모양(contract)과 판정(domain)은 순수, git·셸·통과 기록은 어댑터, 제 문(door·bin)은 floor.json을 읽는다.
  // neuron의 다른 층(세우기·의도·세션)을 가져오지 않는다: 바깥은 core의 글롭·맡는 길 판정(glob·owns)(꾸러미 표 시험이 neuron-floor가 가져오는 파일을 따라가 본다)
  "floor/contract": { may: [] },
  "floor/domain": { may: ["floor/domain", "floor/contract", "contracts"] },
  "floor/ports": { may: ["floor/domain"] },
  "floor/use-cases": { may: ["floor/domain", "floor/ports", "floor/contract"] },
  "floor/adapters": { may: ["floor/domain", "floor/ports", "floor/adapters"], nodeOk: true },
  "floor/door": { may: ["floor/contract", "floor/use-cases", "floor/adapters"], nodeOk: true },
  "floor/bin": { may: ["floor/door"], nodeOk: true },
  // 공개 저장소에 넣기(src/publish): 판정(domain)은 순수, git은 어댑터, 제 문(door)을 neuron의 문(cli)이 부른다. 꺼내는 법(저장소마다)을 모른다
  "publish/domain": { may: [] },
  "publish/ports": { may: ["publish/domain"] },
  "publish/use-cases": { may: ["publish/domain", "publish/ports"] },
  "publish/adapters": { may: ["publish/domain", "publish/ports"], nodeOk: true },
  "publish/door": { may: ["publish/use-cases", "publish/adapters"], nodeOk: true },
  // neuron의 문(cli)도 검사 바닥을 제 문(door)으로만 부른다: 낱말의 뜻·결과 쓰기가 두 문에 하나다
  // 주인 지도(src/directory, 따로 선 꾸러미 neuron-directory): 읽는 계약(contract)은 아무것도 가져오지 않고, 판정(domain)·문(door)은 순수, 입구(bin)만 기계 사본을 묶어 싣는다.
  // neuron의 다른 층(지시 글 생성기·훅·의도 사본·조직 값)을 가져오지 않는다: neuron 안의 다른 층은 이 단위를 문(index)으로만 가져온다
  "directory/contract": { may: [] },
  "directory/domain": { may: ["directory/contract", "directory/domain"] },
  "directory/door": { may: ["directory/contract", "directory/domain"] },
  "directory/index": { may: ["directory/contract", "directory/domain", "directory/door"] },
  "directory/bin": { may: ["directory/door", "data:products.json"], nodeOk: true },
  app: { may: ["assembly", "source-access", "neuron-access", "source/adapters", "selftest/ports", "selftest/adapters", "testaudit/domain", "testaudit/ports", "testaudit/adapters", "evals/ports", "evals/adapters", "floor/ports", "floor/adapters", "feedback/ports", "feedback/adapters", "setup/adapters", "setup/domain", "setup/ports", "tools", "tools/*", "tools/*/adapters", "contracts", "metrics/ports", "metrics/adapters"] },
  cli: { may: ["app", "assembly", "home-new", "selftest/domain", "selftest/use-cases", "testaudit/domain", "testaudit/use-cases", "evals/domain", "evals/use-cases", "floor/door", "publish/door", "feedback/use-cases", "setup/domain", "setup/use-cases", "contracts", "metrics/domain", "metrics/use-cases", "metrics/mcp", "directory/index"], nodeOk: true },
  // 조립의 계약(assembly): 끼울 자리마다 무엇을 끼웠는지의 모양과 그것을 두고 읽는 전역 자리 하나. 구현·우리 층을 이름으로 모른다
  assembly: { may: ["contracts", "metrics/ports", "setup/adapters", "setup/domain", "setup/ports"] },
  // 원천에 닿는 길(키·주소·어댑터·사본): 조직 값을 읽지 않는다(app이 다시 내보낸다)
  "source-access": { may: ["assembly", "contracts", "setup/adapters", "setup/domain", "setup/ports"] },
  // neuron에 닿는 길(확인표·열쇠·정본): 조직 값 대신 neuron 칸을 받는다(app이 조직 값으로 감싸고, 초안 조직 값의 home new는 문이 초안의 칸으로 부른다)
  "neuron-access": { may: ["assembly", "source-access", "source/adapters", "contracts", "setup/adapters", "setup/domain"] },
  // home new: 조직 값 없이도 도는 문(조직 값을 아직 안 준 문이 이것만 연다)
  "home-new": { may: ["source-access", "contracts", "setup/domain", "setup/use-cases"], nodeOk: true },
  start: { may: ["home-new", "contracts"], nodeOk: true },
  // 틀의 문(frame, 꾸러미 "./frame"): 조직 값을 고르고 받은 조립을 두고 명령(cli, 늦게 가져온다)을 돌린다. 우리 층을 거치지 않는다
  // 문이 내는 것은 끼울 자리의 계약과 구현이 꼭 써야 하는 받침이다(이름 목록은 docs/frame-door.md)
  // 바깥 하네스 모듈 계약(판정은 순수): 조립의 하네스 표 모양과 하네스 계약만 안다
  "harness-module": { may: ["assembly", "contracts", "setup/domain"] },
  frame: { may: ["assembly", "harness-module", "home-new", "neuron-access", "start", "contracts", "source/frame", "setup/adapters", "setup/domain", "setup/ports", "metrics/ports", "metrics/domain", "evals/frame", "intent", "cli", "directory/index"], nodeOk: true },
  // 우리 층의 조립 지점(our): 깐 구현(원천·세우기 어댑터)을 골라 틀의 조립 모양(assembly)으로 잇고 틀의 문(frame)에 넘긴다. 틀의 어느 층도 구현을 이름으로 가져오지 않게 고르는 곳은 여기 한 곳이다(조립 하나 our/assembly가 표마다 our의 다른 파일을 모은다)
  // 명령의 문 고르기(door: 층 표를 읽어 고르기 contracts/door에 넘긴다, door-cli: 고른 입구로 틀의 문을 연다)와 선언의 입구(index, 꾸러미 "."): 층을 이름으로 모르고 고른 문은 늦게(import()) 가져온다
  door: { may: ["contracts", "framework-names"], nodeOk: true },
  "door-cli": { may: ["contracts", "door", "frame"], nodeOk: true },
  index: { may: ["door", "frame"] },
  // 보기 문(example, 구현 예): 공개 트리의 구현 예를 골라 틀의 조립 모양으로 잇는다(우리 층의 our와 같은 자리, 우리 층을 모른다)
  example: { may: ["example", "frame", "contracts", "source/adapters", "setup/adapters", "setup/domain", "setup/agents", "metrics/adapters"] },
  // 하네스 표(our/harnesses)는 하네스별 구현(setup/domain/harness/<하네스>, setup/agents/<하네스>)을 고른다
  our: { may: ["our", "frame", "assembly", "contracts", "source/adapters", "setup/adapters", "setup/domain", "setup/agents", "metrics/ports", "metrics/adapters"] },
  // 꾸러미 표(순수)와 따로 내는 꾸러미를 만드는 어댑터
  packages: { may: [] },
  // 내는 어댑터는 조직이 준 주인 지도 기계 사본을 묶기 전에 주인 지도의 문(읽는 계약)으로 한 번 본다. 꾸러미마다 얹은 층의 칸을 빼는 판정은 framework-names 한 곳
  release: { may: ["packages", "directory/index", "framework-names"], nodeOk: true },
  // 주인 지도를 전화망에 올리는 어댑터(neuron 저장소 CI만 부른다): 판정은 contracts
  receivers: { may: ["contracts"], nodeOk: true },
  // 판 겹침 판정(순수)과 그것을 CI에서 부르는 어댑터(neuron 저장소 CI만 부른다)
  versions: { may: [] },
  "version-gate": { may: ["versions"], nodeOk: true },
  // 우리 층 이름 목록과 세기(틀 코드·바깥 글 검사가 쓰고, 얹은 층의 칸 판정은 꾸러미 짓기도 쓴다): 조직 값·제품 표·우리 층 표 파일을 읽는다. 글롭은 contracts의 한 판정
  "framework-names": { may: ["directory/index", "contracts"], nodeOk: true },
};
const PURE = ["packages", "versions", "directory/contract", "directory/domain", "directory/door", "directory/index", "selftest/domain", "testaudit/domain", "evals/domain", "evals/frame", "floor/contract", "floor/domain", "publish/domain", "session/domain", "contracts", "intent", "setup/domain", "setup/modules", "setup/agents", "setup/ci", "setup/compose", "metrics/domain", "metrics/mcp"];
const isPure = (layer: string) => PURE.includes(layer) || /^tools\/[^/]+\/domain$/.test(layer);
/** 이 층의 규칙이 그 층을 허락하나(tools/*는 도구 하나의 index, tools/* /adapters는 그 어댑터) */
const allows = (may: readonly string[], target: string) => may.includes(target) || (/^tools\/[^/]+$/.test(target) && may.includes("tools/*")) || (/^tools\/[^/]+\/adapters$/.test(target) && may.includes("tools/*/adapters"));
/** 목록(index)이 아니면서 같은 칸의 다른 것을 가져오면 안 되는 폴더: 모듈·에이전트 어댑터는 서로 몰라야 따로 뺄 수 있다(에이전트 어댑터의 목록은 우리 층 our/harnesses) */
const SIBLINGS_APART = ["setup/modules", "setup/agents"];
/** 순수 층이 부르면 안 되는 바깥(시계·네트워크·프로세스) */
const IMPURE = /\b(fetch\(|process\.|Date\.now|new Date\(|Math\.random|setTimeout\()/;

describe("층", () => {
  const all = files(SRC).map((f) => ({ rel: relative(SRC, f), text: readFileSync(f, "utf8") }));
  it.each(all.map((f) => [f.rel, f] as const))("%s", (_rel, f) => {
    const layer = layerOf(f.rel);
    const rule = ALLOWED[layer] ?? toolRule(layer);
    expect(rule, `${f.rel}: 층이 정해지지 않았어요(ALLOWED에 더해요. 새 도구 tools/<id>는 contracts와 제 폴더만)`).toBeDefined();
    for (const m of f.text.matchAll(/from "([^"]+)"/g)) {
      const spec = m[1]!;
      if (spec.startsWith("node:")) { expect(rule!.nodeOk, `${f.rel}: ${spec}는 어댑터·문에서만`).toBe(true); continue; }
      expect(spec.startsWith("."), `${f.rel}: 바깥 꾸러미 ${spec}를 가져와요(의존성은 어댑터 뒤에)`).toBe(true);
      let target = relative(SRC, join(SRC, f.rel, "..", spec));
      if (["intent", "tools", "setup/modules", "directory"].includes(target) || /^tools\/[^/]+$/.test(target)) target = `${target}/index`;
      const to = layerOf(`${target}.ts`);
      expect(allows(rule!.may, to) || (isImpl(f.rel) && DOOR_LAYERS.includes(to)), `${f.rel} → ${spec}: ${layer}는 ${to}를 가져오지 않아요`).toBe(true);
      if (SIBLINGS_APART.includes(layer) && to === layer && !f.rel.endsWith("/index.ts")) expect(target.endsWith("/index") ? "" : target, `${f.rel} → ${spec}: 같은 칸끼리 가져오지 않아요(따로 떼어 쓸 수 있게)`).toBe("");
    }
    if (isPure(layer)) expect(IMPURE.test(f.text.replace(/\/\*\*[\s\S]*?\*\/|\/\/.*$/gm, "")), `${f.rel}: 순수 층이 바깥을 불러요`).toBe(false);
  });
});

describe("꾸러미 경계", () => {
  const all = files(SRC).map((f) => ({ rel: relative(SRC, f), text: readFileSync(f, "utf8") }));
  it.each(all.map((f) => [f.rel, f] as const))("%s", (_rel, f) => {
    const from = packageOf(f.rel);
    for (const m of f.text.matchAll(/from "(\.[^"]+)"/g)) {
      const rel = relative(SRC, join(SRC, f.rel, "..", m[1]!));
      // 주인 지도의 기계 사본(src 밖)은 꾸러미 파일이 아니라 neuron-owner를 묶을 때 함께 싣는 글이다(층 검사가 입구 bin만 가져오게 막는다)
      if (rel === "../intents/products.json") continue;
      const to = packageOf(rel);
      expect(PACKAGE_MAY[from].includes(to), `${f.rel} → ${m[1]}: ${from} 꾸러미는 ${to} 꾸러미를 가져오지 않아요`).toBe(true);
    }
  });
  it("core는 모두 순수 층이다(입출력은 cli·tools의 어댑터에만)", () => {
    const core = [...new Set(all.filter((f) => packageOf(f.rel) === "core").map((f) => layerOf(f.rel)))];
    expect(core.filter((l) => !isPure(l))).toEqual([]);
  });
});
