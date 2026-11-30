/**
 * 시험 도구 어댑터가 같이 쓰는 바깥: 도구를 띄워 끝 코드·stdout·stderr 끝을 받고, 도구가 준 경로를 저장소 기준으로 바꾼다.
 * 어댑터마다 따로 짓지 않는다(principle:code.one-implementation)
 * @intent principle:code.one-implementation@1
 */
import { spawn } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { isAbsolute, relative } from "node:path";

/** 도구를 root에서 띄운다. 시험이 깨져도 끝 코드는 0이 아니라서 던지지 않고 돌려준다(띄우지 못하면 던진다) */
export const runTool = (cmd: string, args: readonly string[], root: string): Promise<{ code: number | null; out: string; err: string }> =>
  new Promise((done, fail) => {
    const p = spawn(cmd, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: process.env });
    const out: Buffer[] = [];
    let err = "";
    p.stdout.on("data", (d: Buffer) => out.push(d));
    p.stderr.on("data", (d) => { err = (err + d).slice(-4_000); });
    p.on("error", fail);
    p.on("close", (code) => done({ code, out: Buffer.concat(out).toString("utf8"), err }));
  });

/** 끝 몇 줄: 도구가 결과를 못 냈을 때 까닭에 싣는다 */
export const tailOf = (text: string, lines = 5) => text.trim().split("\n").slice(-lines).join(" / ");

/** 도구가 준 경로 → 저장소 뿌리에서 본 경로(뿌리 밖이거나 상대 경로면 그대로) */
export const fileFrom = (root: string) => {
  const roots = [root, ...(existsSync(root) ? [realpathSync(root)] : [])];
  return (name: string) => {
    if (!isAbsolute(name)) return name;
    for (const r of roots) { const rel = relative(r, name); if (!rel.startsWith("..")) return rel; }
    return name;
  };
};
