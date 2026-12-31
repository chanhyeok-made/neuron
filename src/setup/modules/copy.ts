/**
 * 사본 모듈: 선언 copy에 적은 꾸러미 경로를 neuron 꾸러미의 원본에서 읽어 저장소에 neuron이 만든 파일로 쓴다(어떻게 고르나는 domain/copy.ts).
 * 쓴 파일은 사본 폴더의 목록(COPY_LIST)에 적고, 다음 apply에서 목록에 있었는데 사본에서 빠진 파일만 지운다: 같은 폴더의 손으로 둔 파일은 건드리지 않는다.
 * 사본이 쓸 자리에 목록에 없는 파일(사람이 둔 것)이 이미 있으면 덮지 않고 사본을 하나도 쓰지 않은 채 막는다(조정 대화 fe13082b699a76347238 차례 14)
 * @intent principle:meta.one-source@3 principle:data.fail-loudly@1 principle:data.no-loss@2
 */
import { COPY_LIST, copyDirs, copyFiles, copyListOf, copyProblems, listedCopies, retiredCopies } from "../domain/copy";
import type { CommitModule, Need } from "../domain/module";
import { PRODUCT } from "../../contracts/neuron-package";

const dirOf = (d: string) => d.replace(/\/+$/, "");

export const copyModule: CommitModule = {
  id: "copy",
  session: false,
  enabled: (c) => !!c.copy,
  problems: (c) => copyProblems(c.copy!),
  wants: (c) => ({ bundledDirs: [...new Set(c.copy!.paths.flatMap(copyDirs))], files: [`${dirOf(c.copy!.dir)}/${COPY_LIST}`], dirs: [dirOf(c.copy!.dir)] }),
  contribute(c, f) {
    const decl = c.copy!;
    const bundled = Object.fromEntries(Object.entries(f.bundled ?? {}).filter(([p]) => !p.endsWith(".test.ts")));
    const made = copyFiles(decl, bundled);
    const needs: Need[] = made.problems.map((say) => ({ by: "copy", who: "agent", say: `사본: ${say}`, blocks: true }));
    if (made.problems.length) return { needs };
    const list = `${dirOf(decl.dir)}/${COPY_LIST}`;
    const old = listedCopies(f.files?.[list] ?? null);
    const present = new Set(f.listed?.[dirOf(decl.dir)] ?? []);
    const taken = made.files.map((x) => x.path).filter((p) => present.has(p) && !old.includes(p));
    if (taken.length) return { needs: [{ by: "copy", who: "agent", blocks: true, say: `사본: 쓸 자리에 ${PRODUCT}이 쓰지 않은 파일이 있어요(${COPY_LIST}에 없어요): ${taken.join(", ")}. 덮지 않고 사본을 쓰지 않았어요: 그 파일을 옮기거나 지우거나, copy.dir을 빈 폴더로 둬요` }] };
    const keep = new Set(made.files.map((x) => x.path));
    // 걷은 이름이 선언에 남아 있으면 이미 받은 파일을 지우지 않는다(어느 파일이 그 이름의 것인지 원본이 없어 가를 수 없다): 쓰는 코드를 옮기고 이름을 지우면 다음 apply가 지운다
    const retired = retiredCopies(decl);
    const left = old.filter((p) => !keep.has(p) && present.has(p));
    const stale = retired.length ? [] : old.filter((p) => !keep.has(p));
    const listed = retired.length ? [...made.files, ...left.map((path) => ({ path }))].sort((a, b) => a.path.localeCompare(b.path)) : made.files;
    if (retired.length) needs.push({ by: "copy", who: "agent", say: `사본: ${retired.join(", ")}은(는) 걷은 경로예요(${PRODUCT}은 제보를 받지 않아요). 이미 받은 파일은 그대로 뒀어요: 쓰는 코드를 옮긴 뒤 copy.paths에서 지우면 파일도 지워요` });
    return {
      needs,
      edits: [
        ...made.files.map((x) => ({ path: x.path, by: "copy", what: `사본 ← 꾸러미 ${x.from}`, next: () => x.text })),
        { path: list, by: "copy", what: "사본 파일 목록", next: () => copyListOf(listed) },
        ...stale.map((p) => ({ path: p, by: "copy", what: "사본에서 빠진 파일 지우기", remove: true, next: () => "" })),
      ],
    };
  },
};
