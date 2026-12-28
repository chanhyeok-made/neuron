/**
 * 따로 내는 꾸러미(<제품>-directory·-core·-tools·-floor)와 틀 꾸러미(<제품>-frame: 얹은 층을 뺀 틀 전부, 공개로 낼 것)를 폴더로 만든다(어댑터: 파일 읽기·쓰기만). 무엇을 싣나는 꾸러미 표(packages.ts)가 정한다.
 * 쓰는 법: `npx tsx src/release.ts <나갈 폴더> <꾸러미 범위> <제품 이름> <주인 지도 기계 사본>` → <나갈 폴더>/<꾸러미>(directory·core·tools·floor·frame)에 package.json과 src, 내보내는 경로마다 묶은 dist/*.mjs, 명령마다 묶은 dist/bin/*.mjs를 둔다. CI publish가 같은 판으로 올린다.
 * 범위·제품 이름과 기계 사본은 내는 쪽이 준다(이 파일은 어느 조직의 값인지, 제 이름이 무엇인지 모른다): 범위·제품 이름은 꾸러미 이름에, 기계 사본은 묶은 주인 찾기 명령에 싣는다.
 * 같은 판을 이름 둘로 낼 때(옛 이름 겹쳐 내기)는 부르는 쪽이 제품 이름마다 다른 폴더로 부른다
 * 명령 이름은 제품 이름에서 짓고(<제품>-owner·-floor), 묶은 명령은 제 이름(NEURON_COMMAND)으로 쓰는 법을 말한다.
 * 묶기는 esbuild(손으로 쓴 .js 없이 원본 .ts에서만 만든다, principle:meta.one-source). src는 바깥 꾸러미를 가져오지 않아서(층 검사) 저장소에 깔린 esbuild 명령을 부른다
 * @intent rule:neuron.abstract-first@1 rule:neuron.source-copy@1
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseProductsJson } from "./directory";
import { layerFileOf } from "./framework-names";
import { FRAME_PACKAGE, frameBundles, frameFiles, frameManifest, type Naming, SUBPACKAGES, subpackageBundles, subpackageFiles, subpackageManifest } from "./packages";

const listed = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? listed(join(dir, n)) : [join(dir, n)]));

/** 내는 쪽이 주는 것: 꾸러미 범위(@이름)·제품 이름(꾸러미 이름을 짓는 값)과 주인 지도의 기계 사본 글(묶은 주인 찾기 명령이 그 판의 표로 답한다) */
export type ReleaseGiven = Naming & { readonly products: string };

/** root(저장소)의 원본으로 out 아래에 꾸러미 폴더를 만든다. 만든 폴더와 실은 파일 수를 돌려준다 */
export function release(root: string, out: string, given: ReleaseGiven): { id: string; dir: string; files: number }[] {
  const base = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const naming: Naming = { scope: given.scope, product: given.product };
  // 기계 사본은 묶기 전에 한 번 본다: 깨진 표를 실은 명령이 나가지 않게(principle:code.checked-at-boundary)
  const table = parseProductsJson(given.products);
  if (!table.ok) throw new Error(table.error);
  const src = join(root, "src");
  const all = listed(src).map((f) => relative(src, f));
  // 얹은 층의 칸(층 표 src/<층>/frame.json의 parts)은 어느 꾸러미에도 싣지 않는다: 조직 값·조립은 본 꾸러미(우리 꾸러미)에만 남는다
  const isLayer = layerFileOf(root);
  const copy = (dir: string, files: readonly string[]) => { for (const f of files) { mkdirSync(join(dir, "src", f, ".."), { recursive: true }); cpSync(join(src, f), join(dir, "src", f)); } };
  const bundle = (id: string, from: string, outFile: string, extra: readonly string[] = []) => {
    const r = spawnSync(join(root, "node_modules", ".bin", "esbuild"), [from, `--outfile=${outFile}`, "--bundle", "--format=esm", "--platform=node", "--target=node22", "--log-level=error", ...extra], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`${id} ${relative(root, from)}를 묶지 못했어요: ${r.error?.message ?? r.stderr}`);
  };
  const notice = (dir: string) => { for (const f of ["LICENSE", "NOTICE"]) if (existsSync(join(root, f))) cpSync(join(root, f), join(dir, f)); };
  const subs = (Object.keys(SUBPACKAGES) as (keyof typeof SUBPACKAGES)[]).map((id) => {
    const dir = join(out, id);
    rmSync(dir, { recursive: true, force: true });
    const files = subpackageFiles(id, all, isLayer);
    copy(dir, files);
    // 실은 원본에서 묶는다(꾸러미 밖 파일이 섞이지 않게). node 22가 엔진의 바닥이라 그 판에 맞춘다
    for (const b of subpackageBundles(id, naming.product)) {
      // 명령(bin)은 원본을 싣지 않는 꾸러미도 있어서 저장소 원본에서 묶는다(묶은 파일 하나가 혼자 돈다). 첫 줄에 #!를 달아 npm이 명령으로 잇는다
      bundle(id, b.bin ? join(root, b.entry) : join(dir, b.entry), join(dir, b.out), b.bin ? ["--banner:js=#!/usr/bin/env node", `--define:NEURON_PRODUCTS_TABLE=${JSON.stringify(table.json)}`, `--define:NEURON_COMMAND=${JSON.stringify(b.bin)}`] : []);
    }
    writeFileSync(join(dir, "package.json"), `${JSON.stringify(subpackageManifest(id, base, naming), null, 2)}\n`);
    // 라이선스 전문과 저작권 알림은 본 꾸러미의 것 하나(저장소 뿌리 LICENSE·NOTICE)를 꾸러미마다 싣는다: npm은 꾸러미 뿌리의 LICENSE를 files와 상관없이 싣고,
    // Apache-2.0은 다시 내는 것에 NOTICE를 함께 싣게 한다(4(d))
    notice(dir);
    return { id, dir, files: files.length };
  });
  // 틀 꾸러미: 얹은 층을 뺀 원본 전부와 틀의 문 두 길(공개로 낼 것)
  const dir = join(out, FRAME_PACKAGE.id);
  rmSync(dir, { recursive: true, force: true });
  const files = frameFiles(all, isLayer);
  copy(dir, files);
  for (const b of frameBundles()) bundle(FRAME_PACKAGE.id, join(dir, b.entry), join(dir, b.out));
  writeFileSync(join(dir, "package.json"), `${JSON.stringify(frameManifest(base, naming), null, 2)}\n`);
  notice(dir);
  return [...subs, { id: FRAME_PACKAGE.id, dir, files: files.length }];
}

if (process.argv[1]?.endsWith("release.ts")) {
  const [out, scope, product, products] = process.argv.slice(2);
  if (!out || !scope?.startsWith("@") || !product || !/^[a-z][a-z0-9-]*$/.test(product) || !products) { console.error("나갈 폴더, 꾸러미 범위(@이름), 제품 이름(소문자), 주인 지도 기계 사본 파일을 줘요: npx tsx src/release.ts <폴더> <범위> <제품> <기계 사본>"); process.exit(1); }
  for (const r of release(process.cwd(), out, { scope, product, products: readFileSync(products, "utf8") })) console.log(`${r.id}: ${r.dir} (파일 ${r.files}개)`);
}
