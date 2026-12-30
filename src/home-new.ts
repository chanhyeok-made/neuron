import { writeSync } from "node:fs";
import { NEURON_CLI } from "./contracts/cli-name";
import { ORG_SHOWN } from "./contracts/org-shape";
import type { DocSourceConfig } from "./setup/domain/config";
import { newNeuronHome } from "./setup/use-cases/neuron-home";
import { homeSourceOf, sourceAdminFor, sourceStoreFor } from "./source-access";
import { PRODUCT } from "./contracts/neuron-package";

/**
 * home new: 빈 곳에 neuron 집(메타·전역 원칙·제안함·제보함·제품 표·프로젝트 목록)을 세운다(어느 폴더에서든, 파일을 쓰지 않는다). 원천 키(공간 만들기를 켠 키)로 세우고,
 * 답의 home 칸을 자기 조직 값 파일에 넣어 NEURON_ORG로 준다(꾸러미를 다시 굽지 않는다, use-cases/neuron-home). 쓰는 법은 docs/new-org.md.
 * --source '<원천 선언 JSON>'을 주면 그 원천에 세우고(조직 값이 아직 없는 곳: 키 없이 도는 파일 원천 같은), 답의 home에 그 선언을 source로 싣는다.
 * 조직 값(ORG)을 읽지 않는다: 조직 값을 아직 주지 않은 문도 이것만은 연다. 집 원천과 전역 원칙 주제는 부르는 쪽이 준다(조직 값이 있으면 그 값, 없으면 home은 null·주제는 UNSET_TOPICS)
 */
export type HomeNewArgs = { readonly name: string | undefined; readonly json: boolean; readonly source: string | undefined };
export type HomeNewFrom = { readonly home: DocSourceConfig | null; readonly topics: readonly string[] };

/** 조직 값을 아직 주지 않았을 때 새 집의 전역 원칙 주제: 원칙 문서 하나(principles)로 시작한다. 나누려면 조직 값을 준 뒤 원천에서 더한다 */
export const UNSET_TOPICS: readonly string[] = ["principles"];

/** 명령 인자(["home","new",이름,…])에서 home new의 값: 이름은 세 번째 낱말, --json, --source <JSON>(값을 받는 옵션 --source·--root의 값은 낱말이 아니다) */
export function homeNewArgsOf(argv: readonly string[]): HomeNewArgs {
  const valued = new Set(["--source", "--root"]);
  const i = argv.indexOf("--source");
  const words = argv.filter((a, j) => !a.startsWith("--") && !valued.has(argv[j - 1] ?? ""));
  return { name: words[2], json: argv.includes("--json"), source: i < 0 ? undefined : argv[i + 1] };
}

/** 집 하나를 세운다(답만, 끝내지 않는다): home new와 start가 같이 쓴다. decl은 --source로 받은 원천 선언(없으면 from.home) */
export async function makeHome(name: string | undefined, decl: Record<string, unknown> | undefined, from: HomeNewFrom): Promise<{ ok: true; home: Record<string, unknown> } | { ok: false; error: string }> {
  const usage = (keyEnv?: string) => `쓰는 법: ${NEURON_CLI} home new <이름> [--source '<원천 선언 JSON>'] [--json]${keyEnv ? ` (${keyEnv}에 공간 만들기를 켠 키를 두고)` : ""}`;
  let at: DocSourceConfig | null;
  try { at = decl ? homeSourceOf(decl) : from.home; } catch (e) { return { ok: false, error: (e as Error).message }; }
  if (!at) return { ok: false, error: `조직 값을 아직 주지 않았으면 --source로 세울 원천을 줘요(예: '{"kind":"file","origin":"<폴더>"}'). ${usage()}` };
  const keyEnv = at.keyEnv;
  if (!name) return { ok: false, error: usage(keyEnv) };
  const admin = sourceAdminFor(at, process.env);
  if (!admin) return { ok: false, error: `${keyEnv}(원천 키)가 없어요: 공간 만들기를 켠 키를 두고 다시 불러요` };
  const place = at;
  const r = await newNeuronHome(admin, (space) => sourceStoreFor(place, space, process.env)!, name, [...from.topics]);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, home: { ...(r as { home: object }).home, ...(decl ? { source: decl } : {}) } };
}

export async function runHomeNew(args: HomeNewArgs, from: HomeNewFrom): Promise<never> {
  const { name, json } = args;
  const stop = (error: string): never => { writeSync(2, `${json ? JSON.stringify({ ok: false, error }) : error}\n`); process.exit(1); };
  let decl: Record<string, unknown> | undefined;
  try { decl = args.source === undefined ? undefined : JSON.parse(args.source); } catch { stop(`--source는 원천 선언 JSON이에요(예: '{"kind":"…","origin":"…"}')`); }
  const r = await makeHome(name, decl, from);
  if (!r.ok) return stop(r.error);
  const home = r.home;
  writeSync(1, `${json ? JSON.stringify({ ok: true, home }) : `${PRODUCT} 집 "${name}"을 세웠어요. 아래 home을 자기 조직 값 파일의 home에 넣고 ${ORG_SHOWN}로 그 파일을 줘요(칸과 뜻은 ${PRODUCT} 꾸러미 docs/README.md의 조직 값 절, 메타·전역 원칙은 빈 데이터베이스예요):\n${JSON.stringify({ home }, null, 2)}`}\n`);
  process.exit(0);
}
