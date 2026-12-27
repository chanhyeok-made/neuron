/**
 * 미리 형을 지운 글(dist/plain.json)은 원본의 지문이 맞을 때만 쓴다: 지은 뒤 고친 원본 대신 옛 글이 돌면 안 된다
 * @intent principle:code.only-changed@1
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
// @ts-expect-error 입구는 타입 없는 .mjs다
import { plainReader, writePlain } from "../bin/strip.mjs";

it("지은 글을 쓰고, 지은 뒤 고친 원본과 지어 두지 않은 저장소는 그 자리에서 지우며, 다시 지으면 고친 것만 짓는다", () => {
  const root = mkdtempSync(join(tmpdir(), "plain-"));
  mkdirSync(join(root, "src"));
  const a = "export const a: number = 1;\n", b = "export const b: number = 1;\n";
  writeFileSync(join(root, "src/a.ts"), a);
  writeFileSync(join(root, "src/b.ts"), b);
  writeFileSync(join(root, "src/a.test.ts"), a);
  expect(plainReader(root)("src/a.ts", a)).toBe("export const a         = 1;\n");
  expect(writePlain(root)).toEqual({ made: 2, total: 2 });
  // 지은 글을 정말 쓰는지: 지은 글만 바꿔 놓으면 그것이 나온다
  const file = join(root, "dist/plain.json"), plain = JSON.parse(readFileSync(file, "utf8")) as Record<string, [string, string]>;
  plain["src/a.ts"]![1] = "지은 글";
  writeFileSync(file, JSON.stringify(plain));
  const read = plainReader(root);
  expect([read("src/a.ts", a), read("src/a.ts", a.replace("1", "2")), read("src/none.ts", b)]).toEqual(["지은 글", "export const a         = 2;\n", "export const b         = 1;\n"]);
  writeFileSync(join(root, "src/b.ts"), b.replace("1", "3"));
  expect(writePlain(root)).toEqual({ made: 1, total: 2 });
  writeFileSync(file, "깨진 글");
  expect(plainReader(root)("src/a.ts", a)).toBe("export const a         = 1;\n");
});
