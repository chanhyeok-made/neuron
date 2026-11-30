/**
 * Files 포트를 저장소 폴더 위의 node:fs로. 읽고 쓰고 지우는 곳은 자리(root)와 더 받은 폴더(세션 폴더) 안으로 묶는다:
 * 링크(symlink)를 따라 그 밖을 가리키면 짐작해 따라가지 않고 멈춘다. 자리는 세션이 쓸 수 있고 세우기(prepare)는 가두기 밖에서 돌 수 있어,
 * 세션이 심은 링크로 밖의 파일에 쓰거나 밖의 글(키 파일 등)을 읽어 자리로 옮기지 않게 한다(전화 대화 6b030d757eaf28ccc22b 차례 16, 2026-11-13)
 * @intent principle:data.fail-loudly@1
 */
import { accessSync, chmodSync, constants, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import type { Dirs, Files } from "../ports";

const SKIP = new Set(["node_modules", ".git", "dist", "build", ".next", ".turbo"]);

/** 실제 경로(링크를 푼 것): 아직 없으면 있는 가장 가까운 위 폴더를 풀고 나머지를 붙인다 */
function realOf(path: string): string {
  let head = path;
  const tail: string[] = [];
  for (;;) {
    try { return join(realpathSync(head), ...tail.reverse()); } catch { /* 없으면 위로 */ }
    const up = dirname(head);
    if (up === head) return path;
    tail.push(basename(head));
    head = up;
  }
}

const inside = (p: string, base: string) => p === base || p.startsWith(base.endsWith(sep) ? base : base + sep);

export function nodeFiles(root: string, more: readonly string[] = []): Files {
  const bases = [root, ...more].map((b) => realOf(resolve(b)));
  const abs = (p: string) => join(root, p);
  /** 이 길이 묶인 곳 안인가: 글자로도, 링크를 푼 실제 경로로도. 밖이면 멈춘다 */
  const confined = (p: string) => {
    const a = resolve(abs(p));
    const real = realOf(a);
    if (!bases.some((b) => inside(real, b))) throw new Error(`${p}가 자리 밖을 가리켜요(${real}): 링크를 따라 자리 밖을 읽거나 쓰지 않아요`);
    return a;
  };
  return {
    read(p) {
      const a = confined(p);
      if (!existsSync(a)) return null;
      // 본 뒤 읽기 전에 사라졌으면(세션 도구가 지운 임시 파일 등) 없는 것이다. 그 밖의 실패(읽을 권한 없음 등)는 그대로 던진다
      try { return readFileSync(a, "utf8"); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
    },
    write(p, text, opts) {
      const a = confined(p);
      mkdirSync(dirname(a), { recursive: true });
      // 만든 폴더 사이에 링크가 끼었을 수 있어 쓰기 직전에 한 번 더 본다
      confined(p);
      writeFileSync(a, text);
      if (opts?.executable) chmodSync(a, 0o755);
    },
    remove: (p) => { const a = confined(p); rmSync(a, { force: true }); },
    list(dir) {
      // 목록은 찾기일 뿐이라 일터 안의 어떤 파일 상태에도 멈추지 않고, 읽어도 되는 보통 파일만 낸다. 커밋하지 않는 폴더(세션 도구가 남긴 것)의
      // 내용 때문에 세션이 못 뜨는 일이 없게(전화 대화 de7767ad0938190dc174 차례 1·2, 2026-11-15: 헤드리스 Chrome이 프로필에 남긴 끊긴 링크
      // RunningChromeVersion 하나에 prepare가 멈춰 그 일터의 세션이 하루 못 떴다). 빼는 것:
      // - 자리 밖을 가리키는 링크, 끊긴 링크, 걷는 새 사라진 것
      // - 보통 파일이 아닌 것(소켓·FIFO·장치: Chrome의 SingletonSocket 등. FIFO는 읽으면 멈춘다), 읽을 수 없는 파일, 열 수 없는 폴더
      // - 걷는 길의 위 폴더를 가리키는 링크(돌고 돌아 끝없이 깊어진다)
      // 이름을 집어 읽는 read는 그대로 크게 실패한다
      const out: string[] = [];
      const walk = (d: string, above: ReadonlySet<string>) => {
        let names: string[];
        try { names = readdirSync(d); } catch { return; }
        for (const n of names) {
          if (SKIP.has(n)) continue;
          const p = join(d, n);
          let kind: "dir" | "file" | "other";
          let real: string;
          try {
            const link = lstatSync(p).isSymbolicLink();
            real = link ? realpathSync(p) : p;
            if (link && !bases.some((b) => inside(real, b))) continue;
            const st = statSync(p);
            kind = st.isDirectory() ? "dir" : st.isFile() ? "file" : "other";
            if (kind === "dir" && !link) real = realpathSync(p);
          } catch { continue; }
          if (kind === "dir") {
            if (above.has(real)) continue;
            walk(p, new Set([...above, real]));
            continue;
          }
          if (kind !== "file") continue;
          try { accessSync(p, constants.R_OK); } catch { continue; }
          out.push(relative(root, p).split(sep).join("/"));
        }
      };
      const start = abs(dir);
      walk(start, new Set([realOf(start)]));
      return out.sort();
    },
  };
}

/** Dirs 포트를 node:fs로(init을 되돌릴 때): 있나는 링크가 아닌 폴더만, 비었으면 지우기는 안에 무엇이 있으면 그대로 둔다 */
export function nodeDirs(root: string): Dirs {
  return {
    has: (d) => { try { return lstatSync(join(root, d)).isDirectory(); } catch { return false; } },
    dropEmpty: (d) => { try { rmdirSync(join(root, d)); } catch { /* 비지 않았거나 없다: 그대로 둔다 */ } },
    drop: (d) => rmSync(join(root, d), { recursive: true, force: true }),
  };
}
