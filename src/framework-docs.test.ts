/**
 * 틀의 바깥 글(docs/ 아래): 코드에서 나오는 구간은 코드와 글자째 같고, 글이 가리키는 저장소 경로·다른 글은 있다.
 * 선언 레퍼런스의 칸 목록은 선언의 모양(NeuronConfig)에서 타입 검사기로 뽑은 칸과 같아야 한다.
 * 이 시험은 우리 층(조직 값·제품 표·우리 층 표)을 읽지 않아 공개 트리에서도 돈다. 공개될 글이 우리 층의 이름을 부르지 않는지는 우리 층의 시험(src/our/docs-names.test.ts)이 본다
 * (조정 대화 db1ba94f22412fb1663d 차례 4, 6cd37f173d0708d046e1 차례 1: 공개 트리에서 빠질 파일에서 이름을 받지 않는다)
 * @guards docs
 * @intent principle:meta.one-source@3 principle:meta.layers@4 principle:code.decisive-checks@1
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { LINE_RULE, LINE_WORDS, lineQuestion, lineTable } from "./contracts/framework-line";
import { ORG_LINES } from "./setup/modules/org";

const ROOT = join(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const DOCS = readdirSync(join(ROOT, "docs")).filter((n) => n.endsWith(".md")).map((n) => `docs/${n}`);

describe("틀의 바깥 글", () => {
  it("글이 있다(빈 목록이면 시험이 아무것도 안 본다)", () => {
    expect(DOCS).toContain("docs/framework-line.md");
  });

  for (const file of DOCS) {
    it(`${file}: 가리킨 저장소 경로와 다른 글이 있다`, () => {
      const text = read(file);
      const paths = [...text.matchAll(/`((?:src|docs)\/[^`*<>\s]+)`/g)].map((m) => m[1]!);
      const links = [...text.matchAll(/\]\(([^)#:\s]+\.md)\)/g)].map((m) => join(dirname(file), m[1]!));
      expect([...paths, ...links].filter((p) => !existsSync(join(ROOT, p)))).toEqual([]);
    });
  }
});

/**
 * 선언의 칸(타입 검사기로): NeuronConfig에서 맨 위 칸과 그 아래 객체 칸을 점 경로로. 안 쓰게 된 칸(@deprecated·@until, 같은 줄 주석도)은 뺀다.
 * 배열·Record(아무 이름 칸)·함수는 들어가지 않고, 원천 설정(intent.source)은 종류마다 칸이 달라 그 종류가 읽으니 들어가지 않는다
 */
function declaredKeys(): string[] {
  const file = join(ROOT, "src/setup/domain/config.ts");
  const program = ts.createProgram([file], { strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, noEmit: true, skipLibCheck: true });
  const checker = program.getTypeChecker();
  const sf = program.getSourceFile(file)!;
  const alias = sf.statements.find((s): s is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(s) && s.name.text === "NeuronConfig");
  if (!alias) throw new Error("config.ts에 NeuronConfig가 없어요");
  const leaving = (p: ts.Symbol) => (p.declarations ?? []).some((d) => /@(deprecated|until)\b/.test(d.getSourceFile().text.slice(d.pos, d.getStart())));
  const out: string[] = [];
  const walk = (t: ts.Type, prefix: string) => {
    for (const p of checker.getPropertiesOfType(t)) {
      if (leaving(p)) continue;
      const path = prefix ? `${prefix}.${p.name}` : p.name;
      out.push(path);
      if (path === "intent.source") continue;
      const pt = checker.getNonNullableType(checker.getTypeOfSymbol(p));
      for (const x of pt.isUnion() ? pt.types : [pt]) {
        if (!(x.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection))) continue;
        if (checker.isArrayType(x) || checker.isTupleType(x) || checker.getIndexInfosOfType(x).length || x.getCallSignatures().length) continue;
        walk(x, path);
      }
    }
  };
  walk(checker.getTypeAtLocation(alias.name), "");
  return out;
}

describe("선언 레퍼런스", () => {
  it("글의 칸 목록은 선언의 모양(NeuronConfig)과 같다(빠진 칸도, 없는 칸도 없다)", () => {
    const keys = declaredKeys();
    expect(keys).toContain("project.name");
    expect(keys).not.toContain("agents");
    const listed = [...read("docs/config-reference.md").matchAll(/^\| `([A-Za-z][A-Za-z0-9.]*)` \|/gm)].map((m) => m[1]!);
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual([...keys].sort());
  }, 30_000);
});

describe("틀·끼울 자리·우리 층의 선", () => {
  const between = (text: string) => {
    const m = /<!-- 판정 물음 표:[^\n]*-->\n([\s\S]*?)\n<!-- \/판정 물음 표 -->/.exec(text);
    return m?.[1] ?? null;
  };
  it("글의 판정 물음 표는 정본(contracts/framework-line.ts)에서 나온 글자 그대로다", () => {
    expect(between(read("docs/framework-line.md"))).toBe(lineTable());
  });
  it("늘 싣는 조직 조각의 다섯째 물음도 같은 정본에서 나온다", () => {
    const text = ORG_LINES.join("\n");
    expect(text).toContain(`이것은 ${lineQuestion()}.`);
    for (const w of LINE_WORDS) expect(text).toContain(`${w.word}(${w.meaning})`);
    expect(text).toContain(LINE_RULE);
  });
});
