#!/usr/bin/env node
// 설치 여정의 외부 Codex RPC 응답. 실제 하네스 검증을 대신하지 않는다.
import { readFileSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { createInterface } from "node:readline";

const trusted = {};
createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id == null) return;
  let result = {};
  if (method === "hooks/list") {
    const sourcePath = realpathSync(join(process.env.CODEX_HOME || join(process.env.HOME, ".codex"), "hooks.json"));
    const { hooks } = JSON.parse(readFileSync(sourcePath, "utf8"));
    result = { data: [{ hooks: Object.entries(hooks).flatMap(([event, groups]) => groups.flatMap((g) => g.hooks.map((h, i) => {
      const key = `${event}-${i}`, currentHash = createHash("sha256").update(h.command).digest("hex");
      return { key, sourcePath, command: h.command, currentHash, enabled: true, isManaged: false, trustStatus: trusted[key]?.trusted_hash === currentHash ? "trusted" : "untrusted" };
    }))) }] };
  } else if (method === "config/batchWrite") {
    for (const edit of params.edits) Object.assign(trusted, edit.value);
  }
  process.stdout.write(JSON.stringify({ id, result }) + "\n");
});
