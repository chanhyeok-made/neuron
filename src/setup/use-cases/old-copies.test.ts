/** 옛 뿌리 사본 걷기: neuron이 만든 그대로인 추적 안 된 사본만(진짜 git) @intent principle:data.no-loss@1 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { snapshotOf } from "../../intent/format";
import { nodeFiles } from "../adapters/node-files";
import { processShell } from "../adapters/process";
import { removeOldCopies } from "./old-copies";

it("손대지 않은 추적 안 된 사본만 걷고, 추적하는 것·고친 것·사람 글·새 자리에 없는 것은 둔다. keep이면 알리기만 한다", async () => {
  const dir = mkdtempSync(join(tmpdir(), "old-copies-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir });
  const put = (path: string, text: string) => { mkdirSync(join(dir, path, ".."), { recursive: true }); writeFileSync(join(dir, path), text); };
  const copy = snapshotOf("d-1", 3, "글");
  git("init", "-q");
  put("intents/tracked.md", copy);
  git("add", "-A");
  git("commit", "-qm", "a");
  for (const n of ["tracked", "meta", "edited", "mine"]) put(`.neuron/intents/${n}.md`, copy);
  put("intents/meta.md", copy);
  put("intents/edited.md", copy.replace("글\n", "고친 글\n"));
  put("intents/mine.md", "사람 글\n");
  put("intents/only-here.md", copy);
  const run = (keep: boolean) => removeOldCopies(processShell(dir), nodeFiles(dir), ".neuron/intents", keep);
  expect(await run(true)).toEqual(["intents/meta.md"]);
  expect(existsSync(join(dir, "intents/meta.md"))).toBe(true);
  expect(await run(false)).toEqual(["intents/meta.md"]);
  expect(["tracked", "meta", "edited", "mine", "only-here"].filter((n) => existsSync(join(dir, `intents/${n}.md`)))).toEqual(["tracked", "edited", "mine", "only-here"]);
});
