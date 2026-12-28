/**
 * 선반 스킬을 하네스의 스킬 폴더에 두기(순수): 어느 폴더인지는 하네스 어댑터가 넘기고(Claude .claude/skills, Codex .agents/skills), 두는 법은 여기 한 곳이다.
 * 둔 폴더마다 표 파일(SHELF_MARK)을 함께 둬서 neuron이 둔 것과 저장소가 커밋한 스킬을 가른다:
 * - 선언에서 빠진 스킬: 표가 있는 폴더만 지운다(저장소 것은 건드리지 않는다)
 * - 저장소에 같은 이름의 스킬이 있으면(표 없는 폴더) 덮지 않고 막는다(principle:data.fail-loudly): 어느 쪽이 정본인지 사람이 아닌 주인이 정한다
 * 세울 때만 만들고(커밋하지 않는다) .gitignore에 그 폴더를 둔다
 * @intent principle:meta.one-source@3 principle:data.fail-loudly@1
 */
import type { ShelfSkill } from "../../contracts/skills";
import type { FileEdit } from "./edit";
import type { Need } from "./module";
import { PRODUCT } from "../../contracts/neuron-package";

/** neuron이 둔 스킬 폴더의 표(이 파일이 있는 폴더만 neuron 몫이다) */
export const SHELF_MARK = ".dna-shelf";

export const shelfMark = (name: string, rev: number) => `${PRODUCT} 스킬 선반의 ${name} · 판 ${rev}을 세울 때 둔 폴더예요. 손으로 고치지 않아요: 선반(${PRODUCT} 꾸러미 skills/${name})에서 고쳐요\n`;

/**
 * 스킬들 → 그 하네스 폴더의 고치기·막음·.gitignore 자리(순수).
 * listed: 그 폴더 아래 지금 파일들(저장소 뿌리 기준). 옛 판에만 있던 파일은 지운다
 */
export function skillPlacement(by: string, dir: string, skills: readonly ShelfSkill[], listed: readonly string[]): { edits: FileEdit[]; needs: Need[]; ignores: string[] } {
  const under = (name: string) => listed.filter((p) => p.startsWith(`${dir}/${name}/`));
  const marked = (name: string) => listed.includes(`${dir}/${name}/${SHELF_MARK}`);
  const edits: FileEdit[] = [];
  const needs: Need[] = [];
  const ignores: string[] = [];
  const wanted = new Set(skills.map((s) => s.name));
  for (const s of skills) {
    const now = under(s.name);
    if (now.length && !marked(s.name)) {
      needs.push({ by, who: "agent", blocks: true, say: `${dir}/${s.name}이 선반 스킬과 이름이 같은데 ${PRODUCT}이 둔 것이 아니에요(표 ${SHELF_MARK} 없음): 덮지 않았어요. 커밋하지 않은 사본(손으로 깐 것)이면 그 폴더를 지워요. 다음 세우기부터 선반 것이 놓여요. 저장소에 커밋한 스킬이면 선반으로 옮기거나(그 스킬의 주인이 정해요) 선언 skills에서 빼요` });
      continue;
    }
    const paths = s.files.map((f) => `${dir}/${s.name}/${f.path}`);
    edits.push(...s.files.map((f, i) => ({ path: paths[i]!, by, what: `선반 스킬 ${s.name} 판 ${s.rev}`, at: "session" as const, serves: "context" as const, next: () => f.text })));
    edits.push({ path: `${dir}/${s.name}/${SHELF_MARK}`, by, what: `선반 스킬 ${s.name} 판 ${s.rev}`, at: "session", serves: "context", next: () => shelfMark(s.name, s.rev) });
    const keep = new Set([...paths, `${dir}/${s.name}/${SHELF_MARK}`]);
    edits.push(...now.filter((p) => !keep.has(p)).map((path) => ({ path, by, what: `선반 스킬 ${s.name}의 옛 판 파일`, at: "session" as const, serves: "context" as const, remove: true, next: () => "" })));
    ignores.push(`${dir}/${s.name}/`);
  }
  // 선언에서 빠진 선반 스킬(표가 있는 폴더)은 통째로 걷는다
  const placed = [...new Set(listed.filter((p) => p.endsWith(`/${SHELF_MARK}`)).map((p) => p.slice(dir.length + 1).split("/")[0]!))];
  for (const name of placed.filter((n) => !wanted.has(n))) {
    edits.push(...under(name).map((path) => ({ path, by, what: `선언에서 빠진 선반 스킬 ${name}`, at: "session" as const, serves: "context" as const, remove: true, next: () => "" })));
  }
  return { edits, needs, ignores };
}
