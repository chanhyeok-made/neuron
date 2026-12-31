/**
 * 사본(copy, 순수): 따로 내는 꾸러미(dna-core·dna-tools)가 내보내는 경로 하나를, 그 경로가 가져오는 파일까지 쓰는 저장소에 그대로 옮겨 쓴다.
 * 쓰는 저장소가 꾸러미를 받지 않고(비공개 레지스트리 토큰 없이) 빌드하려고 둔다. 정본은 neuron 원본 한 곳이고, 사본은 neuron이 만든 파일이라
 * check가 어긋남을 막는다(principle:meta.one-source, 제품 표 사본과 같은 길). 글은 한 글자도 바꾸지 않고 머리 주석 한 줄만 붙인다.
 * 옮길 수 있는 것: 가져오는 것이 모두 같은 꾸러미 안의 상대 경로인 것. 바깥 꾸러미·node: 가져오기는 쓰는 저장소에서 빌드가 갈라져 멈춘다(principle:data.fail-loudly).
 * 조정 전화 대화 fe13082b699a76347238 차례 5·6(한 소비 저장소 빌드가 tools 꾸러미(dna-tools)의 feedback 하나 때문에 읽기 토큰을 받던 일). 그 feedback은 걷었다(RETIRED_COPIES)
 * @intent principle:meta.one-source@3 principle:data.fail-loudly@1
 */
import { NEURON_CLI } from "../../contracts/cli";
import { DECLARATION_LABEL } from "../../contracts/declaration";
import { PRODUCT } from "../../contracts/neuron-package";
import { SUBPACKAGES, unscopedName } from "../../packages";
import { PLACE_DIRS } from "../../contracts/place";

export type CopyDecl = { dir: string; paths: readonly string[] };
type SubId = keyof typeof SUBPACKAGES;

/**
 * 사본으로 받을 수 있는 이름: "<꾸러미 이름>/<내보내는 경로>"(범위 없이, 예 "<제품>-tools/tools/asc") → 원본(꾸러미 루트 기준 src/…)
 */
export function copyablePaths(): Record<string, { id: SubId; entry: string }> {
  const out: Record<string, { id: SubId; entry: string }> = {};
  for (const id of Object.keys(SUBPACKAGES) as SubId[]) {
    for (const [path, entry] of Object.entries(SUBPACKAGES[id].exports)) out[`${unscopedName(PRODUCT, id)}/${path.replace(/^\.\//, "")}`] = { id, entry: entry.replace(/^\.\//, "") };
  }
  return out;
}

/**
 * 걷은 사본 이름: 예전에 받을 수 있었고 이제 원본이 없다(제보 보내기, neuron은 제보를 받지 않는다). 선언에 남아 있어도 막지 않고 할 일로만 알린다:
 * 쓰던 저장소의 빌드가 새 판을 받는 순간 깨지지 않게 이미 받은 파일을 그대로 두고, 이름을 지우면 그때 지운다
 * @intent principle:code.api-compat@1
 * @until 2027-01-31 걷은 사본 이름 걷기
 */
export const RETIRED_COPIES: readonly string[] = ["feedback", "feedback/http"].map((p) => `${unscopedName(PRODUCT, "tools")}/${p}`);
export const retiredCopies = (c: CopyDecl): string[] => (Array.isArray(c.paths) ? c.paths : []).filter((p) => RETIRED_COPIES.includes(p));

/** 그 꾸러미에 실리는 폴더(꾸러미 루트 기준): 사본이 가져오는 파일은 이 안에서만 찾는다 */
export function copyDirs(name: string): string[] {
  const hit = copyablePaths()[name];
  if (!hit) return [];
  const p = SUBPACKAGES[hit.id];
  return [...new Set([...p.with.flatMap((w) => SUBPACKAGES[w].folders), ...p.folders])].map((f) => `src/${f}`);
}

/** 선언 검사 */
export function copyProblems(c: CopyDecl): string[] {
  const out: string[] = [];
  const dir = c.dir;
  if (typeof dir !== "string" || !dir.trim() || dir === "." || dir.startsWith("/") || dir.split("/").some((s) => s === ".." || s === "") || PLACE_DIRS.some((d) => dir.startsWith(d)))
    out.push(`copy.dir은 저장소 안의 폴더예요(상대 경로, .. 없이, ${PLACE_DIRS.join("·")} 밖): 그 폴더에 ${PRODUCT}이 사본을 써요`);
  const known = Object.keys(copyablePaths());
  const paths = Array.isArray(c.paths) ? c.paths : [];
  if (!paths.length) out.push(`copy.paths에 받을 경로를 적어요(받을 수 있는 것: ${known.join(", ")})`);
  const bad = paths.filter((p) => !known.includes(p) && !RETIRED_COPIES.includes(p));
  if (bad.length) out.push(`copy.paths에 모르는 경로가 있어요: ${bad.join(", ")}(받을 수 있는 것: ${known.join(", ")})`);
  return out;
}

const SPEC = /(?:^|[\s;}])(?:import|export)\s+(?:type\s+)?(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

/**
 * 한 파일이 가져오는 것(정적·동적 import, export … from). 주석을 걷지 않는다: 글 안의 "/*"가 주석으로 읽혀 가져오기를 조용히 놓치느니,
 * 주석 속 가져오기 꼴이 없는 파일을 찾다 크게 멈추는 쪽이 낫다
 */
export function importsOf(text: string): string[] {
  return [...text.matchAll(SPEC)].map((m) => (m[1] ?? m[2])!);
}

const norm = (parts: string[]) => parts.reduce<string[]>((a, s) => (s === "..") ? a.slice(0, -1) : s === "." || s === "" ? a : [...a, s], []).join("/");

/**
 * 내보내는 경로 하나의 파일 묶음: 원본에서 시작해 상대 가져오기를 따라간다. files: 꾸러미 루트 기준 경로 → 글(시험 파일은 없어야 한다).
 * 바깥 가져오기, 없는 파일, 꾸러미 밖 파일은 problems로 낸다
 */
export function copyClosure(name: string, files: Readonly<Record<string, string | null | undefined>>): { files: string[]; problems: string[] } {
  const hit = copyablePaths()[name];
  if (!hit) return { files: [], problems: [`모르는 경로예요: ${name}`] };
  const inside = copyDirs(name);
  const seen = new Set<string>(), problems: string[] = [];
  const queue = [hit.entry];
  while (queue.length) {
    const f = queue.shift()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const text = files[f];
    if (typeof text !== "string") { problems.push(`${name}: ${f}를 꾸러미에서 읽지 못했어요`); continue; }
    if (!inside.some((d) => f.startsWith(`${d}/`))) problems.push(`${name}: ${f}는 ${name.split("/")[0]} 꾸러미 밖이에요`);
    for (const spec of importsOf(text)) {
      if (!spec.startsWith(".")) { problems.push(`${name}: ${f}가 바깥(${spec})을 가져와서 사본만으로 빌드되지 않아요`); continue; }
      const base = norm([...f.split("/").slice(0, -1), ...spec.split("/")]);
      const found = [base, `${base}.ts`, `${base}/index.ts`].find((p) => typeof files[p] === "string" && !p.endsWith(".test.ts"));
      if (found) queue.push(found);
      else problems.push(`${name}: ${f}가 가져오는 ${spec}를 꾸러미에서 찾지 못했어요`);
    }
  }
  return { files: [...seen].sort(), problems };
}

/** 사본 파일의 머리 주석(.ts·.mjs만, JSON은 주석이 없어 그대로) */
const headOf = (from: string) => `// ${PRODUCT}이 만든 사본(꾸러미의 ${from}). 고치지 말고 ${PRODUCT} 원본을 고치거나 ${DECLARATION_LABEL}의 copy를 고쳐 \`${NEURON_CLI} apply\`\n`;
const commentable = (p: string) => /\.(ts|mts|mjs|js)$/.test(p);

/** 사본 파일 하나: 저장소 경로와 글 */
export type CopyFile = { path: string; text: string; from: string };

/**
 * 저장소에 쓸 사본: dir 아래에 원본의 src 아래 경로 그대로 두고, 받는 이름마다 들어가는 파일(dir/<꾸러미 이름>/<경로>.ts)을 하나 둔다.
 * 들어가는 파일이 있어서 쓰는 쪽은 꾸러미 이름(@scope/<제품>-tools/tools/asc)을 사본 폴더로 잇기만 하면 된다(tsconfig paths 등)
 */
export function copyFiles(c: CopyDecl, files: Readonly<Record<string, string | null | undefined>>): { files: CopyFile[]; problems: string[] } {
  const out = new Map<string, CopyFile>(), problems: string[] = [];
  const dir = c.dir.replace(/\/+$/, "");
  for (const name of c.paths) {
    const hit = copyablePaths()[name];
    if (!hit) continue;
    const cl = copyClosure(name, files);
    problems.push(...cl.problems);
    if (cl.problems.length) continue;
    for (const f of cl.files) {
      const rel = f.replace(/^src\//, "");
      const text = files[f] as string;
      out.set(`${dir}/${rel}`, { path: `${dir}/${rel}`, from: f, text: commentable(f) ? headOf(f) + text : text });
    }
    const entry = `${dir}/${name}.ts`;
    const target = hit.entry.replace(/^src\//, "").replace(/\.ts$/, "");
    const up = name.split("/").slice(0, -1).map(() => "..").join("/");
    out.set(entry, { path: entry, from: hit.entry, text: `${headOf(hit.entry)}export * from ${JSON.stringify(`${up}/${target}`)};\n` });
  }
  return { files: [...out.values()].sort((a, b) => a.path.localeCompare(b.path)), problems };
}

/** 사본 폴더의 목록 파일: neuron이 쓴 사본 경로들. 다음 apply가 이 목록에서 빠진 것만 지운다(같은 폴더의 손으로 둔 파일은 모른 채 둔다) */
export const COPY_LIST = "dna-copy.json";

export function copyListOf<F extends { path: string }>(files: readonly F[]): string {
  return `${JSON.stringify({ note: `${PRODUCT}이 만든 사본 목록이에요. 고치지 말고 ${DECLARATION_LABEL}의 copy를 고쳐 \`${NEURON_CLI} apply\``, files: files.map((f) => f.path) }, null, 2)}\n`;
}

/** 목록 파일에 적힌 사본 경로(없거나 모양이 틀리면 빈 목록: 지울 것을 짐작하지 않는다) */
export function listedCopies(text: string | null): string[] {
  if (!text) return [];
  try {
    const j = JSON.parse(text) as { files?: unknown };
    return Array.isArray(j.files) ? j.files.filter((p): p is string => typeof p === "string") : [];
  } catch { return []; }
}

/**
 * 저장소에 있는 neuron이 만든 사본들(어느 폴더의 목록 파일이든): 저장소의 표시 스캔(@intent·@until)은 이것을 빼고 읽는다.
 * 사본에 실린 표시는 neuron 코드가 구현한 의도·neuron이 걷을 날이라 받는 저장소의 표시가 아니다(받는 저장소의 원천에 없는 id로 막거나 neuron의 날에 막는다).
 * 글을 고치지 않고 스캔에서 빼는 까닭: 사본은 원본 그대로여야 check가 손으로 고친 것을 잡는다. 조정 대화 fe13082b699a76347238(대화 1fa5dcb251ba0d54a165 차례 10)
 * @intent principle:meta.fix-at-source@5 principle:meta.one-source@3
 */
export function neuronCopies(paths: readonly string[], read: (path: string) => string | null): Set<string> {
  const lists = paths.filter((p) => p === COPY_LIST || p.endsWith(`/${COPY_LIST}`));
  return new Set(lists.flatMap((l) => [l, ...listedCopies(read(l))]));
}

/**
 * 지금 선언의 사본 폴더 밖에 남은 사본 목록(dir: 지금 copy.dir, copy가 없으면 null): copy.dir을 바꾸거나 copy를 걷으면 옛 사본은 아무 모듈도 맞추지 않는다.
 * 손으로 둔 파일과 섞였을 수 있어 짐작해 지우지 않고, 남았다고 알린다(조정 대화 fe13082b699a76347238 차례 14)
 * @intent principle:data.fail-loudly@1 principle:data.no-loss@2
 */
export function leftCopyLists(paths: readonly string[], dir: string | null): string[] {
  const now = dir === null ? null : `${dir.replace(/\/+$/, "")}/${COPY_LIST}`;
  return paths.filter((p) => (p === COPY_LIST || p.endsWith(`/${COPY_LIST}`)) && p !== now).sort();
}
