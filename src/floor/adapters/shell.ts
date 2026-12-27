/** 검사 바닥의 명령 어댑터: 저장소 뿌리에서 셸 한 줄을 돌리고, 끝 코드와 출력 끝(GUARD처럼 40줄)을 돌려준다. 출력은 그대로 stderr에도 흘린다(오래 도는 시험이 멈춘 듯 보이지 않게) */
import { spawn } from "node:child_process";
import type { FloorRunner } from "../ports";

export const FLOOR_TAIL = 40;

export function shellFloorRunner(root: string, echo: (chunk: string) => void = (c) => process.stderr.write(c)): FloorRunner {
  return {
    env: (name) => process.env[name] ?? null,
    run: (command) => new Promise((done) => {
      const t0 = Date.now();
      let out = "";
      const p = spawn(command, { cwd: root, shell: true, stdio: ["ignore", "pipe", "pipe"] });
      const take = (b: Buffer) => { const s = b.toString("utf8"); echo(s); out = (out + s).slice(-200_000); };
      p.stdout.on("data", take);
      p.stderr.on("data", take);
      p.on("error", (e) => done({ code: 127, tail: String(e), ms: Date.now() - t0 }));
      p.on("close", (code) => done({ code: code ?? 1, tail: out.split("\n").slice(-FLOOR_TAIL).join("\n"), ms: Date.now() - t0 }));
    }),
  };
}
