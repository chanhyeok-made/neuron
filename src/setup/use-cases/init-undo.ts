/**
 * init이 멈추면 저장소를 init 전으로 되돌린다: init이 쓰는 길(Files 포트)을 감싸 파일마다 처음 쓰기 전의 글(없었으면 없음)을 적어 두고,
 * 멈추면 그 파일만 되돌리고 init이 만든 빈 폴더를 걷는다. 적어 두지 않은 파일(사람·다른 세션이 그사이 둔 것)은 건드리지 않는다.
 * 포트 밖에서 쓰는 것(꾸러미 받기 npm install이 고치는 package.json 등)은 keep으로 먼저 적고, 통째로 만드는 폴더(node_modules)는 whole로 init 전에 없었을 때만 걷는다.
 * 원천에 이미 만든 것은 되돌리지 않는다: 저장소 몫만 되돌린다(조정 대화 fe13082b699a76347238 차례 11 "init이 멈추면 저장소에 쓴 것이 없어요")
 * @intent principle:data.no-loss@2 rule:neuron.one-click@1
 */
import type { Dirs, Files } from "../ports";

export type Undone = { restored: string[]; removed: string[] };

/** 위 폴더들(가까운 것부터, 루트는 빼고): "a/b/c.txt" → ["a/b", "a"] */
const dirsAbove = (path: string): string[] => {
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, i) => parts.slice(0, parts.length - i).join("/"));
};

export function undoable(files: Files, opts: { keep?: readonly string[]; dirs?: Dirs; whole?: readonly string[] } = {}): { files: Files; undo(): Undone } {
  const { dirs } = opts;
  const was = new Map<string, string | null>();
  const madeDirs = new Set<string>();
  const note = (path: string) => {
    if (was.has(path)) return;
    was.set(path, files.read(path));
    if (dirs) for (const d of dirsAbove(path)) { if (dirs.has(d)) break; madeDirs.add(d); }
  };
  for (const p of opts.keep ?? []) note(p);
  const wholeNew = dirs ? (opts.whole ?? []).filter((d) => !dirs.has(d)) : [];
  return {
    files: {
      read: (p) => files.read(p),
      list: (d) => files.list(d),
      write(p, text, o) { note(p); files.write(p, text, o); },
      remove(p) { note(p); files.remove(p); },
    },
    undo() {
      const out: Undone = { restored: [], removed: [] };
      for (const [p, text] of was) {
        if (files.read(p) === text) continue;
        if (text === null) { files.remove(p); out.removed.push(p); } else { files.write(p, text); out.restored.push(p); }
      }
      for (const d of wholeNew) if (dirs!.has(d)) { dirs!.drop(d); out.removed.push(`${d}/`); }
      // 깊은 폴더부터: 안이 비어야 위가 빈다
      for (const d of [...madeDirs].sort((a, b) => b.split("/").length - a.split("/").length)) dirs!.dropEmpty(d);
      return out;
    },
  };
}

/** 되돌린 뒤 알리는 글(순수): 저장소에 무엇을 되돌렸나, 원천에 이미 만들어 남은 것(made)은 무엇인가 */
export function initUndoneSay(u: Undone, made: readonly string[]): string {
  const n = u.restored.length + u.removed.length;
  const head = n
    ? `init이 멈춰서 저장소를 init 전으로 되돌렸어요(되돌린 파일 ${u.restored.length}개, 지운 새 파일 ${u.removed.length}개): ${[...u.restored, ...u.removed].slice(0, 8).join(", ")}${n > 8 ? " …" : ""}`
    : "init이 멈췄고, 저장소에 쓴 것은 없어요";
  return made.length ? `${head}\n원천에 이미 만든 것은 되돌리지 않아 남아요: ${made.join("; ")}\n고친 뒤 같은 기기에서 init을 다시 돌리면 남은 것을 새로 만들지 않고 이어 받아요` : head;
}
