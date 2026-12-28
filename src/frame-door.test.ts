/**
 * 틀의 문(src/frame.ts)은 약속이다: 문이 내는 이름은 계약 글(docs/frame-door.md "내는 이름")의 목록과 같다. 문에 더하거나 빼고 글을 두면 실패하고, 글에만 적어도 실패한다.
 * 이름 공간(intent)은 그 안의 이름까지 하나씩 본다: 안에 이름이 하나 늘어도 문이 내는 것이 바뀐 것이다.
 * 가짜 조립(src/__fixtures__/fake-*.ts)은 틀에 문으로만 닿는다: 다른 조직이 문만 보고 틀을 세울 수 있는지 frame.test.ts가 이것으로 본다.
 * 문과 문이 (값으로) 가져오는 파일은 조직 값(contracts/org.ts)에 닿지 않는다: 닿으면 문이 고르기 전에 읽혀 org.ts가 멈춘다. 늦게 읽는 import()는 세지 않는다.
 * 조정 전화 대화 efd9925c32c1a7ef9414 차례 3(문은 이름이 적힌 약속, 가짜 조립도 문으로만)
 * @guards src/frame.ts docs/frame-door.md src/__fixtures__
 * @intent rule:neuron.abstract-first@1 principle:meta.one-source@3 principle:meta.check-over-memory@2 principle:code.decisive-checks@1 principle:meta.versioned@2
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const DOOR = "src/frame.ts";
/** 문 가운데 tools·core 꾸러미 몫(그 꾸러미의 구현은 cli 꾸러미의 문을 가져올 수 없어 이쪽으로 닿는다)과 노드 없는 재기 묶음 몫(꾸러미 길 ./frame/eval). DOOR가 그대로 다시 낸다 */
const PART_DOORS = ["src/source/frame.ts", "src/contracts/frame.ts", "src/evals/frame.ts"];
/** 노드 형(@types/node) 없이 tsc가 읽어야 하는 문: 노드 형이 없는 저장소가 이 길로 형을 가져온다(대화 165e17cb0c8d66e09a3f 차례 1) */
const NODE_FREE_DOOR = "src/evals/frame.ts";
const DOC = "docs/frame-door.md";
const ORG = "src/contracts/org.ts";

/** 읽은 파일(표준 lib 포함)을 프로그램끼리 나눠 쓴다: 프로그램마다 lib을 다시 읽으면 CI에서 시험 하나가 5초를 넘었다(PR 575). 문 전체를 읽는 일은 줄일 수 없어 beforeAll에서 한 번만 한다 */
const parsed = new Map<string, ts.SourceFile | undefined>();
function program(file: string, options: ts.CompilerOptions): ts.Program {
  const host = ts.createCompilerHost(options);
  const read = host.getSourceFile.bind(host);
  host.getSourceFile = (name, lang, ...rest) => {
    // 같은 파일이라도 모듈 꼴(impliedNodeFormat)이 다르면 따로 읽는다: nodenext의 판정(TS2835 등)이 그 꼴에 기댄다
    const key = `${name}\0${typeof lang === "object" ? `${lang.languageVersion}:${lang.impliedNodeFormat}` : lang}`;
    if (!parsed.has(key)) parsed.set(key, read(name, lang, ...rest));
    return parsed.get(key);
  };
  return ts.createProgram([file], options, host);
}

const names = new Map<string, string[]>();
/** 문이 내는 이름(이름 공간은 `이름.안의 이름`까지) */
function doorNames(door = DOOR): string[] {
  if (!names.has(door)) names.set(door, readDoorNames(door));
  return names.get(door)!;
}
function readDoorNames(door: string): string[] {
  const file = join(ROOT, door);
  const p = program(file, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, moduleResolution: ts.ModuleResolutionKind.Bundler, noEmit: true, resolveJsonModule: true, allowImportingTsExtensions: true });
  const c = p.getTypeChecker();
  const out: string[] = [];
  for (const e of c.getExportsOfModule(c.getSymbolAtLocation(p.getSourceFile(file)!)!)) {
    out.push(e.name);
    const s = e.flags & ts.SymbolFlags.Alias ? c.getAliasedSymbol(e) : e;
    if (s.flags & ts.SymbolFlags.ValueModule) for (const m of c.getExportsOfModule(s)) out.push(`${e.name}.${m.name}`);
  }
  return out.sort();
}

/** 글의 "내는 이름" 절에서 `- ` 줄 맨 앞에 백틱으로 적은 이름 */
function docNames(): string[] {
  const text = readFileSync(join(ROOT, DOC), "utf8");
  const at = text.indexOf("\n## 내는 이름\n");
  expect(at, `${DOC}에 "## 내는 이름" 절이 없어요`).toBeGreaterThan(-1);
  const rest = text.slice(at + 1);
  const end = rest.slice(1).search(/\n## /);
  const part = end === -1 ? rest : rest.slice(0, end + 1);
  const out: string[] = [];
  for (const line of part.split("\n")) {
    const head = /^- ((?:`[\w.$]+`(?:, )?)+)/.exec(line);
    if (head) for (const m of head[1]!.matchAll(/`([\w.$]+)`/g)) out.push(m[1]!);
  }
  return out.sort();
}

const resolveFile = (p: string) => [p, `${p}.ts`, `${p}/index.ts`, p.replace(/\.m?js$/, ".ts")].find((c) => existsSync(join(ROOT, c)) && statSync(join(ROOT, c)).isFile());
/** 파일이 값으로 가져오는 이 저장소의 파일(import type·export type은 지워져 빼고, 늦게 읽는 import()도 뺀다) */
const valueImports = (f: string) =>
  [...readFileSync(join(ROOT, f), "utf8").matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+["'](\.[^"']+)["']/gms)]
    .map((m) => resolveFile(normalize(join(dirname(f), m[1]!))))
    .filter((x): x is string => !!x);
/** 파일이 가져오는 이 저장소의 파일(타입·늦게 읽는 것까지) */
const allImports = (f: string) =>
  [...readFileSync(join(ROOT, f), "utf8").matchAll(/(?:from |import\(|export \* from )["'](\.[^"']+)["']/g)]
    .map((m) => resolveFile(normalize(join(dirname(f), m[1]!))))
    .filter((x): x is string => !!x);

describe("틀의 문", () => {
  beforeAll(() => { for (const d of [DOOR, ...PART_DOORS]) doorNames(d); }, 120_000);

  it(`문이 내는 이름은 ${DOC}의 목록과 같다(문에만 있는 것도, 글에만 있는 것도 실패)`, () => {
    const door = doorNames(), doc = docNames();
    expect(door.length).toBeGreaterThan(50);
    expect({ 글에_없음: door.filter((n) => !doc.includes(n)), 문에_없음: doc.filter((n) => !door.includes(n)) }).toEqual({ 글에_없음: [], 문에_없음: [] });
    expect(doc.filter((n, i) => doc.indexOf(n) !== i), "글에 두 번 적은 이름").toEqual([]);
  });

  it("tools·core 꾸러미 몫의 문이 내는 이름은 모두 문(src/frame.ts)도 낸다(몫의 문에만 있는 이름이 없다)", () => {
    const door = new Set(doorNames());
    expect(PART_DOORS.flatMap((d) => doorNames(d).filter((n) => !door.has(n)).map((n) => `${d} ${n}`))).toEqual([]);
  });

  it(`${NODE_FREE_DOOR}는 노드 형 없이 tsc가 오류 없이 읽는다(moduleResolution bundler·nodenext)`, () => {
    const file = join(ROOT, NODE_FREE_DOOR);
    for (const [module, moduleResolution] of [[ts.ModuleKind.ESNext, ts.ModuleResolutionKind.Bundler], [ts.ModuleKind.NodeNext, ts.ModuleResolutionKind.NodeNext]] as const) {
      const p = program(file, { module, moduleResolution, target: ts.ScriptTarget.ES2022, strict: true, noEmit: true, types: [] });
      expect(ts.getPreEmitDiagnostics(p).map((d) => `${d.file ? relative(ROOT, d.file.fileName) : ""} TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`), ts.ModuleResolutionKind[moduleResolution]).toEqual([]);
    }
    expect(doorNames(NODE_FREE_DOOR)).toEqual(["EvalCall", "EvalScenario", "EvalSuite", "EvalTool", "Transcript"]);
  }, 60_000);

  it("가짜 조립은 틀에 문으로만 닿는다", () => {
    const dir = "src/__fixtures__";
    const fakes = readdirSync(join(ROOT, dir)).filter((n) => /^fake-.*\.ts$/.test(n)).map((n) => `${dir}/${n}`);
    expect(fakes.length).toBeGreaterThan(1);
    expect(fakes.flatMap((f) => allImports(f).filter((d) => d !== DOOR && !fakes.includes(d)).map((d) => `${f} → ${d}`))).toEqual([]);
  });

  it("문과 문이 값으로 가져오는 파일은 조직 값(contracts/org.ts)에 닿지 않는다", () => {
    const via = new Map<string, string>(), seen = new Set<string>([DOOR]), queue = [DOOR];
    while (queue.length) {
      const f = queue.shift()!;
      for (const d of valueImports(f)) if (!seen.has(d)) { seen.add(d); via.set(d, f); queue.push(d); }
    }
    const chain = (f: string) => { const c = [f]; while (via.has(c[0]!)) c.unshift(via.get(c[0]!)!); return c.join(" → "); };
    expect(seen.has(ORG) ? chain(ORG) : null).toBeNull();
  });
});
