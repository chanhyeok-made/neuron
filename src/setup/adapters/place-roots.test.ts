/** @intent principle:code.tests-earn-place@1 principle:data.fail-loudly@1 */
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { canonicalPlaceRoot } from "./place-roots";
const roots: string[] = [];
afterEach(() => { for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true }); });
it("실제 경로 별칭을 하나로 만들고 삭제 후보는 같은 정규 경로로 남긴다", () => {
  const r = realpathSync(mkdtempSync(join(tmpdir(), "places-"))); roots.push(r);
  mkdirSync(join(r, "real")); symlinkSync(join(r, "real"), join(r, "alias"));
  expect(canonicalPlaceRoot(join(r, "alias"), true)).toBe(join(r, "real"));
  expect(canonicalPlaceRoot(join(r, "alias", "gone"), false)).toBe(join(r, "real", "gone"));
  expect(() => canonicalPlaceRoot(join(r, "gone"), true)).toThrow();
  symlinkSync(join(r, "gone"), join(r, "broken"));
  expect(() => canonicalPlaceRoot(join(r, "broken"), false)).toThrow();
  writeFileSync(join(r, "file"), "x");
  expect(() => canonicalPlaceRoot(join(r, "file"), true)).toThrow();
});
