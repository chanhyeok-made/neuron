/** 켠 모듈이 wants로 말한 바깥 사실을 포트로 모은다(어느 모듈의 것인지 모르고, 모양대로 채우기만 한다) */
import type { ToolSpec } from "../../contracts/tool";
import type { DnaConfig } from "../domain/config";
import { requirementsAt } from "../domain/requirement";
import { agentDirsOf, agentFilesOf, requirementsOf } from "../compose";
import type { Facts, ReadCause, SourceDoc } from "../domain/facts";
import type { DnaModule } from "../domain/module";
import type { Ports, ReadFailure } from "../ports";
import { workflowNameOf } from "../domain/workflow";
import { keySpaceOf } from "../domain/key-shape";
import type { KeyView, Result } from "../domain/source-schema";
import { readPlaced } from "../../contracts/place";

/** scope session: 세션을 세울 때(prepare). 검사에만 쓰는 문서(checkOnly)는 읽지 않는다(시작마다 쓰지 않을 원천 읽기를 하지 않게) */
export const wantsOf = (c: DnaConfig, modules: readonly DnaModule[], scope?: "session") => {
  const wanted = modules.filter((m) => m.enabled(c) && m.wants).map((m) => m.wants!(c));
  return scope === "session" ? wanted.map((w) => (w.docs ? { ...w, docs: w.docs.map((d) => (d.checkOnly?.length ? { ...d, ids: d.ids.filter((id) => !d.checkOnly!.includes(id)) } : d)).filter((d) => d.ids.length) } : w)) : wanted;
};

/**
 * 원천 문서에 기대지 않는 바깥 받기(바깥 글·키 자신)를 미리 띄운다(기다리지 않는다): 띄우는 문은 원천의 프로젝트 DB·목록을 읽어 선언을 정한 뒤에야 사실을 모아서,
 * 그 둘이 원천 읽기 뒤에 한 차례 더 줄을 섰다(2026-11-26 20분 뒤 다시 띄우기 재기: 바뀌었나 묻기 0.4~1.3초 뒤에 키·훅 파일 0.3~0.5초, 대화 56be89deb4e207daa3f5).
 * 받은 것은 같은 길이 나눈다: 바깥 글은 Remote가 한 실행에 주소마다 한 번, 키 자신은 기기 사본(그대로 쓰는 동안 안이면 사실 모으기가 그 사본으로 답한다).
 * 선언이 원천에서 바뀌어 원하는 것이 달라지면 미리 받은 것은 안 쓰일 뿐이다(사실 모으기는 늘 자기 선언으로 다시 원한다)
 */
export function warmFacts(c: DnaConfig, p: Ports, modules: readonly DnaModule[], scope?: "session"): void {
  const wants = wantsOf(c, modules, scope);
  const quiet = (x: Promise<unknown> | undefined) => void x?.catch(() => undefined);
  for (const u of new Set(wants.flatMap((w) => w.remote ?? []))) quiet(p.remote.get(u));
  const keyed = new Map<string, NonNullable<ReturnType<Ports["docs"]>>>();
  for (const d of wants.flatMap((w) => w.docs ?? [])) {
    const env = d.source.keyEnv;
    if (!env || keyed.has(env)) continue;
    const reader = p.docs(d.source);
    if (reader) keyed.set(env, reader);
  }
  for (const reader of keyed.values()) { quiet(reader.daysLeft?.()); quiet(reader.whoami?.()); }
}

/** 꾸러미 파일 사실(모듈이 wants.bundled·bundledDirs로 말한 것): 자리의 모으기와 서버 그리기(자기 꾸러미에서 읽는다)가 같이 쓴다 */
export function bundledFacts(wants: ReturnType<typeof wantsOf>, b: Ports["bundled"]): { bundled: Record<string, string | null>; bundledListed: Record<string, readonly string[]> } {
  const bundledListed = Object.fromEntries([...new Set(wants.flatMap((w) => w.bundledDirs ?? []))].map((d) => [d, b?.list?.(d) ?? []]));
  const bundled = Object.fromEntries([...new Set([...wants.flatMap((w) => w.bundled ?? []), ...Object.values(bundledListed).flat()])].map((f) => [f, b?.read(f) ?? null]));
  return { bundled, bundledListed };
}

export async function gatherFacts(c: DnaConfig, p: Ports, modules: readonly DnaModule[], tools: readonly ToolSpec[], scope?: "session"): Promise<Facts> {
  const wants = wantsOf(c, modules, scope);
  const docs: Record<string, SourceDoc> = {};
  const docErrors: Record<string, string> = {};
  const docCauses: Record<string, ReadCause> = {};
  const keys: Record<string, number | null> = {};
  const writable: Record<string, boolean> = {};
  const spaces: Record<string, string> = {};
  const placed: Record<string, string> = {};
  // 원천 일(키 남은 날·문서·writable)과 바깥 글(remote)을 모두 같이 보낸다: 앞뒤로 따로 돌던 요청이 1.5초쯤 더했다(2026-11-03 CI 시간 줄).
  // 원천 어댑터가 동시 요청 수를 묶고, 결과는 선언의 차례대로 담는다
  const days = new Map<string, Promise<number | null | undefined>>();
  const views = new Map<string, Promise<Result<{ key: KeyView }> | undefined>>();
  const jobs = wants.flatMap((w) => (w.docs ?? []).map(async ({ source, ids, owns, shallow, placed: at }) => {
    const reader = p.docs(source);
    // 키가 없으면 읽지 않고 건너뛰던 것이 "문서 0개"로 조용히 돌았다(2026-11-09): 못 읽은 것으로 남겨 쓰임새가 실패하게 한다
    if (!reader) return { ids, read: ids.map((): ReadFailure & { ok: false } => ({ ok: false, error: source.keyEnv ? `원천 키(${source.keyEnv})가 없어요` : "원천을 열지 못했어요", cause: "missing" })), owns: [], ws: [], spaced: [], sp: [], at: [], ap: [] };
    // 키 없이 도는 원천(keyEnv 없음)은 잴 키가 없다
    const keyEnv = source.keyEnv;
    if (keyEnv && reader.daysLeft && !days.has(keyEnv)) days.set(keyEnv, reader.daysLeft());
    if (keyEnv && reader.whoami && !views.has(keyEnv)) views.set(keyEnv, reader.whoami());
    const [read, ws, sp, ap] = await Promise.all([
      Promise.all(ids.map((id) => (shallow?.includes(id) ? reader.read(id, { rows: false }) : reader.read(id)))),
      reader.writable ? Promise.all((owns ?? []).map((id) => reader.writable!(id))) : Promise.resolve([] as (boolean | undefined)[]),
      reader.space ? Promise.all((owns ?? []).map((id) => reader.space!(id))) : Promise.resolve([] as (string | undefined)[]),
      reader.space ? Promise.all((at ?? []).map((id) => reader.space!(id))) : Promise.resolve([] as (string | undefined)[]),
    ]);
    return { ids, read, owns: reader.writable ? owns ?? [] : [], ws, spaced: reader.space ? owns ?? [] : [], sp, at: reader.space ? at ?? [] : [], ap };
  }));
  const spare = [...new Set(wants.flatMap((w) => (w.docs ?? []).flatMap((d) => d.spare ?? [])))];
  const urls = [...new Set(wants.flatMap((w) => w.remote ?? []))];
  const [done, remoteEntries] = await Promise.all([Promise.all(jobs), Promise.all(urls.map(async (u) => [u, await p.remote.get(u)] as const))]);
  for (const j of done) {
    if (!j) continue;
    j.ids.forEach((id, i) => { const r = j.read[i]!; if (r.ok) { const { ok: _, ...doc } = r; docs[id] = doc; } else { docErrors[id] = r.error; if (r.cause) docCauses[id] = r.cause; } });
    j.owns.forEach((id, i) => { const w = j.ws[i]; if (w !== undefined) writable[id] = w; });
    j.spaced.forEach((id, i) => { const s = j.sp[i]; if (s !== undefined) spaces[id] = s; });
    j.at.forEach((id, i) => { const s = j.ap[i]; if (s !== undefined) placed[id] = s; });
  }
  for (const [k, d] of days) { const v = await d; if (v !== undefined) keys[k] = v; }
  const keySpace: Record<string, string> = {};
  const keyViews: Record<string, KeyView> = {};
  const keyErrors: Record<string, string> = {};
  for (const [k, d] of views) { const v = await d; if (!v) continue; if (!v.ok) { keyErrors[k] = v.error; continue; } keyViews[k] = v.key; const s = keySpaceOf(v.key); if (s) keySpace[k] = s; }
  const files = Object.fromEntries([...new Set([...wants.flatMap((w) => w.files ?? []), ...agentFilesOf(c)])].map((f) => [f, readPlaced(f, (x) => p.files.read(x))]));
  const listed = Object.fromEntries([...new Set([...wants.flatMap((w) => w.dirs ?? []), ...agentDirsOf(c)])].map((d) => [d, p.files.list(d)]));
  const { bundled, bundledListed } = bundledFacts(wants, p.bundled);
  const remote = Object.fromEntries(remoteEntries);
  // CI 비밀(dna를 받는 토큰·새 판 받기 App)도 본다: 있으면 "비밀을 넣어요" 할 일을 띄우지 않는다
  const ciSecrets = c.ci?.provider === "github" ? requirementsAt(requirementsOf(c, modules), "ci").flatMap((r) => (r.kind === "secret" ? [r.env] : [])) : [];
  // 저장소 비밀은 그것을 넘겨받았다고 밝힌 CI 일(passed)에서만 판단한다. 세션·로컬과 넘겨받지 않은 일(직접 만든 CI 등)에서는 보이지 않을 뿐이라 "있다"로 둔다
  // (2026-11-05 세션 check에 거짓 `DNA_NPM_TOKEN을 넣어요`, 2026-11-06 한 소비 저장소 CI의 check에 거짓 `DNA_APP_ID를 넣어요`). 모듈이 이 환경에 바라는 비밀은 늘 본다
  const local = new Set(wants.flatMap((w) => w.secrets ?? []));
  const secrets = Object.fromEntries([...new Set([...local, ...ciSecrets])].map((k) => [k, local.has(k) || p.passed?.includes(k) ? p.secrets(k) : true]));
  // 다른 워크플로 이름: 새 판 받기가 그 실행이 끝날 때 깨어나게 한다(새 판 받기 자신은 CI가 뺀다)
  const workflows = c.ci?.provider === "github" ? p.files.list(".github/workflows").filter((f) => /\.ya?ml$/.test(f)).flatMap((f) => { const t = p.files.read(f); return t === null ? [] : [workflowNameOf(f, t)]; }).sort() : undefined;
  return { docs, docErrors, ...(Object.keys(docCauses).length ? { docCauses } : {}), ...(spare.length ? { spare } : {}), files, listed, bundled, ...(Object.keys(bundledListed).length ? { bundledListed } : {}), remote, secrets, tools, keys, writable, ...(Object.keys(spaces).length ? { spaces } : {}), ...(Object.keys(placed).length ? { placed } : {}), ...(Object.keys(keySpace).length ? { keySpaces: keySpace } : {}), ...(Object.keys(keyViews).length ? { keyViews } : {}), ...(Object.keys(keyErrors).length ? { keyErrors } : {}), ...(workflows ? { workflows } : {}), packageJson: p.files.read("package.json") !== null };
}
