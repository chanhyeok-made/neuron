/** neuron boot의 바깥(이 기기의 파일·프로세스): 자식은 입력을 닫고 말은 stderr로, 진짜 디스패처에는 훅 입력을 그대로 넘긴다 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { BootIo } from "../ports";

type Env = Readonly<Record<string, string | undefined>>;

export function nodeBootIo(env: Env, home: string, ownEntry: string): BootIo {
  let input = "";
  try { input = readFileSync(0, "utf8"); } catch {}
  const run = (args: readonly string[], cwd: string, more: Readonly<Record<string, string>> = {}) => spawnSync(process.execPath, [...args], { cwd, env: { ...env, ...more }, stdio: ["ignore", 2, 2], timeout: 300_000 });
  return {
    env, home, input, cwd: process.cwd(),
    exists: (p) => existsSync(p),
    read: (p) => { try { return readFileSync(p, "utf8"); } catch { return null; } },
    write: (p, t) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, t); },
    children: (d) => { try { return readdirSync(d).sort().map((n) => d.replace(/\/+$/, "") + "/" + n); } catch { return []; } },
    lock: (p) => { try { mkdirSync(dirname(p), { recursive: true }); mkdirSync(p); return true; } catch { return false; } },
    unlock: (p) => { try { rmdirSync(p); } catch {} },
    node: run,
    prepareBare: (cwd) => run([ownEntry, "prepare"], cwd),
    handOff: (dispatcher, args, given) => {
      const r = spawnSync(process.execPath, [dispatcher, ...args], { env, input: given, encoding: "utf8", maxBuffer: 1 << 24 });
      return { status: r.status, stdout: String(r.stdout ?? ""), stderr: String(r.stderr ?? "") };
    },
    out: (s) => process.stdout.write(s),
    err: (s) => process.stderr.write(s),
    sleep: (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms),
  };
}
