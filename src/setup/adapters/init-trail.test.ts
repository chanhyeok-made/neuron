/**
 * init 자취를 이 기기의 파일로: 쓰고 읽으면 같고, 지우면 없고, 읽지 못하는 자취는 짐작하지 않고 던진다
 * @intent rule:neuron.one-click@1 principle:data.fail-loudly@1
 */
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { initTrailsAt } from "./init-trail";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const at = () => { const d = mkdtempSync(join(tmpdir(), "init-trail-")); dirs.push(d); return join(d, "init"); };

describe("init 자취 파일", () => {
  it("쓰면 그대로 읽고(나만 읽는 파일), 지우면 없다. 없는 자취는 null", () => {
    const trails = initTrailsAt(at());
    expect(trails.read("@scope/fresh")).toBeNull();
    const t = { space: { id: "sp", name: "fresh" }, key: { file: "/k" }, root: "r", home: "h", row: "row" };
    trails.write("@scope/fresh", t);
    expect(trails.read("@scope/fresh")).toEqual(t);
    expect(statSync(trails.where("@scope/fresh")).mode & 0o777).toBe(0o600);
    expect(trails.where("@scope/fresh").endsWith("_scope_fresh.json")).toBe(true);
    trails.clear("@scope/fresh");
    expect(trails.read("@scope/fresh")).toBeNull();
    trails.clear("@scope/fresh");
  });
  it("읽지 못하는 자취는 그 파일을 알리며 던진다", () => {
    const trails = initTrailsAt(at());
    trails.write("x", {});
    writeFileSync(trails.where("x"), "{ 깨짐");
    expect(() => trails.read("x")).toThrow(trails.where("x"));
  });
});
