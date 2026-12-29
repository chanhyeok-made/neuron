/**
 * 판 겹침을 CI에서 막는 어댑터(git·GitHub API만). 판정은 versions.ts의 versionClash 한 함수가 한다.
 * - `npx tsx src/version-gate.ts pr`: PR 검사. 합치는 커밋(pull_request의 merge ref)의 판을 지금 main의 판·태그와 견준다.
 * - `npx tsx src/version-gate.ts open-pulls`: main에 들어온 때. 열린 PR(main으로 가는 것)마다 머리의 판을 새 main의 판과 견주어
 *   "판 겹침" 커밋 상태를 단다. 먼저 돌아 초록이던 PR도 다른 PR이 같은 판으로 먼저 합쳐지면 이것이 빨강으로 바꾼다(시각 말고 main에 들어온 일이 깨운다).
 *   GITHUB_TOKEN(statuses: write, pull-requests: read, contents: read)·GITHUB_REPOSITORY·GITHUB_API_URL을 쓴다.
 *   WAKE_ON_MAIN("가지=워크플로 파일", 빈칸으로 여럿)이 있으면 그 가지의 PR이 열려 있을 때 그 워크플로를 main에서 깨운다(actions: write).
 *   WAKE_HELD_BY(커밋 상태 이름)가 있으면 그 상태가 아직 기다림인 머리는 깨우지 않는다: 지금 다시 세워도 합칠 수 없고 main이 움직일 때마다 검사만 다시 돈다(그 상태가 초록이 되면 그때 다시 세운다: hands-merge.yml).
 *   STOP_ON_CLASH(워크플로 파일)가 있으면 빨강을 단 PR 머리에서 도는 그 워크플로를 멈춘다: 다시 밀어야만 합칠 수 있어 남은 분이 헛돈다(actions: write).
 *   멈추기는 분을 아끼는 일이라 못 해도 빨강이 아니고 알리기만 한다. 판을 못 읽은 PR은 멈추지 않는다
 * - `npx tsx src/version-gate.ts proven <검사 이름…>`: main push. 이 커밋의 트리를 합친 PR이 이미 그 검사들로 통과했나(판정은 provenByPull).
 *   GITHUB_OUTPUT의 proven(true·false)로 준다. 못 읽으면 실패하지 않고 false다: main에서 다시 돌리는 것이 안전한 쪽이다(checks: read)
 * - `npx tsx src/version-gate.ts release`: main push의 release 일. 판정은 versions.ts의 releaseStep이 한다.
 *   태그가 없으면 이 커밋에 단다. 판이 겹쳤는데 이 커밋이 main 머리이면 다음 빈 판으로 올린 커밋을 판 올림 가지(BUMP_BRANCH)에 밀고 PR을 연다:
 *   main에 바로 밀지 않는다(필수 검사가 걸린 main은 검사 없는 커밋의 밀기를 거절한다, 2026-11-21 대화 a9c6305751aff843a49e).
 *   그 PR은 손 PR 합치기(hands-merge.yml)가 합치고, 합친 커밋의 release 일이 태그를 단다. 이번 일은 내지 않는다.
 *   뒤 커밋이 실어 나가면(carried) 내지 않는다. 낼지는 GITHUB_OUTPUT의 release(true·false)로 뒤 단계에 준다.
 *   판 올림은 neuron App 토큰(NEURON_APP_TOKEN)으로 민다: GITHUB_TOKEN이 민 가지·연 PR에는 검사가 돌지 않아 합칠 수 없다.
 *   GITHUB_REPOSITORY·GITHUB_API_URL로 PR을 열고, BUMP_PUSH_URL이 있으면 그 주소로 민다(없으면 origin, 시험이 쓴다)
 * 실패(못 읽음·API 거절)는 끝 코드 1로 빨강이 된다
 * @intent principle:meta.check-over-memory@2 principle:code.same-check@1 principle:data.fail-loudly@1 principle:meta.trigger-over-timer@1
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { BUMP_BRANCH, CLASH_CONTEXT, clashStatus, provenByPull, releaseStep, versionClash } from "./versions";

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
const versionOf = (json: string): string => String((JSON.parse(json) as { version?: unknown }).version ?? "");

function pr(): string | null {
  const version = versionOf(readFileSync("package.json", "utf8"));
  git("fetch", "--no-tags", "--depth=1", "origin", "main");
  const main = versionOf(git("show", "FETCH_HEAD:package.json"));
  const taken = git("ls-remote", "--tags", "origin", `refs/tags/v${version}`) !== "";
  const problem = versionClash(version, main, taken);
  if (!problem) console.log(`v${version}는 새 판이에요(main ${main})`);
  return problem;
}

/**
 * 이 판의 태그가 가리키는 커밋(없으면 null). 판 태그는 가벼운 태그지만(git tag v<판> <커밋>), 손으로 단 주석 태그(-a)면 ls-remote의 첫 줄은 태그 객체라
 * 벗긴 줄(<ref>^{})의 커밋을 쓴다. 벗기지 않으면 같은 커밋의 태그를 "다른 커밋"으로 읽어 판을 괜히 올린다(2026-11-22 v0.422.0 → #593)
 */
const tagAt = (version: string): string | null => {
  const ref = `refs/tags/v${version}`;
  const lines = git("ls-remote", "--tags", "origin", ref, `${ref}^{}`).split("\n").map((l) => l.split("\t")).filter((x) => x[0]);
  return (lines.find((x) => x[1] === `${ref}^{}`) ?? lines.find((x) => x[1] === ref))?.[0] || null;
};
const mainHead = (): string => { git("fetch", "--no-tags", "--depth=1", "origin", "main"); return git("rev-parse", "FETCH_HEAD"); };
const say = (release: boolean) => { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `release=${release}\n`); };
const BOT = ["-c", "user.name=github-actions[bot]", "-c", "user.email=41898283+github-actions[bot]@users.noreply.github.com"];

/**
 * 판정을 읽고 태그를 민다. 태그를 읽은 뒤 미는 사이에 같은 판의 다른 release 일이 먼저 달면(몇 초 사이로 두 PR이 합쳐짐) 밀기가 거절된다:
 * 그때는 새로 읽어 한 번 더 판정한다(그 태그가 뒤 커밋이면 carried, 2026-12-13 #780·#781 v0.544.0). 다시 판정해도 달아야 하면 거절을 그대로 낸다
 */
async function release(): Promise<string | null> {
  const sha = process.env.GITHUB_SHA ?? git("rev-parse", "HEAD");
  const version = versionOf(readFileSync("package.json", "utf8"));
  for (let tries = 1; ; tries++) {
    const step = releaseStep({ version, tagAt: tagAt(version), sha, head: mainHead(), taken: (v) => tagAt(v) !== null });
    if (step.kind === "bad") return step.problem;
    if (step.kind === "already") { console.log(`v${version} 태그가 이미 이 커밋에 있어요`); say(true); return null; }
    if (step.kind === "carried") { console.log(`::notice::v${version} 태그가 이미 다른 커밋에 있고 main이 앞서 있어요(${step.head.slice(0, 7)}): 이 커밋의 내용은 그 뒤 판에 실려 나가요`); say(false); return null; }
    if (step.kind === "bump") return bumpPr(sha, step.from, step.version);
    git("tag", "-f", `v${step.version}`, sha);
    try { git("push", "origin", `refs/tags/v${step.version}`); } catch (e) {
      if (tries >= 2) throw e;
      console.log(`v${step.version} 태그를 밀지 못했어요(다른 release 일이 먼저 달았을 수 있어요): 새로 읽어 다시 판정해요`);
      git("tag", "-d", `v${step.version}`);
      continue;
    }
    console.log(`v${step.version} 태그를 ${sha.slice(0, 7)}에 달았어요`);
    say(true);
    return null;
  }
}

/** 겹친 판을 다음 빈 판으로 올린 커밋을 판 올림 가지에 밀고 PR을 연다(열려 있으면 제목·글만 고친다). 이번 일은 내지 않는다(release=false) */
async function bumpPr(sha: string, from: string, to: string): Promise<string | null> {
  const token = process.env.NEURON_APP_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  const api = process.env.GITHUB_API_URL ?? "https://api.github.com";
  if (!token || !repo) return `v${from} 태그가 이미 다른 커밋에 있어 판을 올려야 하는데 NEURON_APP_TOKEN·GITHUB_REPOSITORY가 없어 판 올림 PR을 열지 못했어요`;
  execFileSync("npm", ["version", to, "--no-git-tag-version"], { stdio: "inherit" });
  const title = `판 ${to}: v${from} 태그가 이미 다른 커밋에 있어(같은 판의 PR이 몇 초 사이로 합쳐짐), ${sha.slice(0, 7)}을 다음 빈 판으로 낸다 (${to})`;
  git(...BOT, "commit", "-q", "-am", title);
  // checkout이 남긴 GITHUB_TOKEN 머리글을 비워 App 토큰으로 민다(그래야 PR에 검사가 돈다)
  try { git("-c", "http.https://github.com/.extraheader=", "push", "-q", "-f", process.env.BUMP_PUSH_URL ?? "origin", `HEAD:refs/heads/${BUMP_BRANCH}`); } catch (e) {
    return `판을 올린 커밋(${to})을 ${BUMP_BRANCH}에 밀지 못했어요: ${(e as Error).message}`;
  }
  const call = (path: string, init: RequestInit = {}) => fetch(`${api}/repos/${repo}${path}`, { ...init, headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", ...(init.body ? { "content-type": "application/json" } : {}) }, signal: AbortSignal.timeout(15_000) });
  const body = `main 머리 ${sha}의 판 v${from} 태그가 이미 다른 커밋에 있어, 판 두 파일만 ${to}로 올렸어요(release 일, src/version-gate.ts). 검사가 모두 초록이면 손 PR 합치기(hands-merge.yml)가 스스로 합치고, 합친 커밋에 v${to} 태그가 달려요. main이 그사이 앞서면 그 커밋이 이 내용을 실어 나가니 합치지 않고 닫아요.`;
  const owner = repo.split("/")[0];
  const open = await call(`/pulls?state=open&base=main&head=${encodeURIComponent(`${owner}:${BUMP_BRANCH}`)}`);
  if (!open.ok) return `판 올림 PR을 찾지 못했어요(${open.status} ${await open.text()})`;
  const [pr] = (await open.json()) as { number: number }[];
  const r = pr
    ? await call(`/pulls/${pr.number}`, { method: "PATCH", body: JSON.stringify({ title, body }) })
    : await call("/pulls", { method: "POST", body: JSON.stringify({ base: "main", head: BUMP_BRANCH, title, body }) });
  if (!r.ok) return `판 올림 PR을 열지 못했어요(${r.status} ${await r.text()})`;
  const n = ((await r.json()) as { number: number }).number;
  console.log(`::notice::v${from} 태그가 이미 다른 커밋에 있어 ${to}로 올린 판 올림 PR #${n}을 열었어요: 합치면 그 커밋이 v${to}로 나가요`);
  say(false);
  return null;
}

/** 이 저장소의 GitHub API(GITHUB_TOKEN) */
const repoCall = (path: string, init: RequestInit = {}, accept = "application/vnd.github+json") =>
  fetch(`${process.env.GITHUB_API_URL ?? "https://api.github.com"}/repos/${process.env.GITHUB_REPOSITORY}${path}`, { ...init, headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept, "x-github-api-version": "2022-11-28", ...(init.body ? { "content-type": "application/json" } : {}) }, signal: AbortSignal.timeout(15_000) });

async function proven(names: string[]): Promise<string | null> {
  const sha = process.env.GITHUB_SHA;
  const read = async <T>(path: string): Promise<T> => {
    const r = await repoCall(path);
    if (!r.ok) throw new Error(`${path} ${r.status}`);
    return (await r.json()) as T;
  };
  const treeOf = async (c: string) => (await read<{ commit: { tree: { sha: string } } }>(`/commits/${c}`)).commit.tree.sha;
  let ok = false;
  try {
    const pull = (await read<{ merged_at: string | null; merge_commit_sha: string | null; head: { sha: string } }[]>(`/commits/${sha}/pulls`)).find((p) => p.merged_at && p.merge_commit_sha === sha);
    if (pull) {
      const [tree, headTree, runs] = await Promise.all([treeOf(sha!), treeOf(pull.head.sha), Promise.all(names.map((n) => read<{ check_runs: { name: string; conclusion: string | null }[] }>(`/commits/${pull.head.sha}/check-runs?per_page=100&check_name=${encodeURIComponent(n)}`)))]);
      ok = provenByPull({ tree, headTree, names, checks: runs.flatMap((r) => r.check_runs) });
    }
    console.log(ok ? `PR 머리 ${pull!.head.sha.slice(0, 7)}에서 같은 트리로 ${names.join("·")}가 초록이었어요: 다시 돌리지 않아요` : "합친 PR에서 같은 트리로 본 검사가 없어요: main에서 돌려요");
  } catch (e) { console.log(`::notice::합친 PR의 검사를 읽지 못해 main에서 돌려요(${(e as Error).message})`); }
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `proven=${ok}\n`);
  return null;
}

/** 그 커밋의 package.json 판(못 읽으면 null) */
async function versionAt(sha: string): Promise<string | null> {
  const raw = await repoCall(`/contents/package.json?ref=${sha}`, {}, "application/vnd.github.raw+json");
  if (!raw.ok) return null;
  try { return versionOf(await raw.text()) || null; } catch { return null; }
}

/** 그 머리의 커밋 상태 context가 기다림인가(못 읽으면 아니다: 다시 세우는 것이 안전한 쪽이다) */
async function held(context: string | undefined, sha: string): Promise<boolean> {
  if (!context) return false;
  const r = await repoCall(`/commits/${sha}/status?per_page=100`);
  if (!r.ok) { console.log(`::notice::${sha.slice(0, 7)}의 상태를 읽지 못했어요(${r.status}): 기다리지 않고 깨워요`); return false; }
  return ((await r.json()) as { statuses: { context: string; state: string }[] }).statuses.some((s) => s.context === context && s.state === "pending");
}

/** 그 머리에서 아직 도는 PR 실행을 멈춘다(그사이 끝났거나 못 멈춰도 실패가 아니다) */
async function stopRuns(flow: string, sha: string): Promise<void> {
  const r = await repoCall(`/actions/workflows/${flow}/runs?event=pull_request&head_sha=${sha}&per_page=100`);
  if (!r.ok) { console.log(`::notice::${sha.slice(0, 7)}의 실행을 읽지 못해 멈추지 않았어요(${r.status})`); return; }
  for (const run of ((await r.json()) as { workflow_runs: { id: number; status: string }[] }).workflow_runs.filter((x) => x.status !== "completed")) {
    const c = await repoCall(`/actions/runs/${run.id}/cancel`, { method: "POST" });
    console.log(c.ok ? `${sha.slice(0, 7)}의 도는 실행 ${run.id}을 멈췄어요: 다시 밀면 새로 돌아요` : `::notice::실행 ${run.id}을 멈추지 못했어요(${c.status})`);
  }
}

async function openPulls(): Promise<string | null> {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo) return "GITHUB_TOKEN·GITHUB_REPOSITORY가 없어 열린 PR을 보지 못했어요";
  const run = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}` : undefined;
  const main = versionOf(readFileSync("package.json", "utf8"));
  const pulls: { number: number; head: { sha: string; ref: string; repo: { full_name: string } | null } }[] = [];
  for (let page = 1; ; page++) {
    const r = await repoCall(`/pulls?state=open&base=main&per_page=100&page=${page}`);
    if (!r.ok) return `열린 PR 목록을 받지 못했어요(${r.status} ${await r.text()})`;
    const got = (await r.json()) as typeof pulls;
    pulls.push(...got);
    if (got.length < 100) break;
  }
  const failed: string[] = [];
  for (const p of pulls) {
    const head = await versionAt(p.head.sha);
    const fork = await repoCall(`/compare/main...${p.head.sha}?per_page=1`);
    const s = clashStatus(head, main, fork.ok ? await versionAt(((await fork.json()) as { merge_base_commit: { sha: string } }).merge_base_commit.sha) : null);
    const r = await repoCall(`/statuses/${p.head.sha}`, { method: "POST", body: JSON.stringify({ state: s.state, context: CLASH_CONTEXT, description: s.description, ...(run ? { target_url: run } : {}) }) });
    if (!r.ok) failed.push(`#${p.number} 상태를 달지 못했어요(${r.status})`);
    console.log(`#${p.number} ${s.state}: ${s.description}`);
    if (s.state === "failure" && head !== null && process.env.STOP_ON_CLASH) await stopRuns(process.env.STOP_ON_CLASH, p.head.sha);
  }
  for (const [ref, flow] of (process.env.WAKE_ON_MAIN ?? "").split(/\s+/).filter(Boolean).map((x) => x.split("="))) {
    const pull = pulls.find((p) => p.head.ref === ref && p.head.repo?.full_name === repo);
    if (!pull) continue;
    if (await held(process.env.WAKE_HELD_BY, pull.head.sha)) { console.log(`${ref} PR은 ${process.env.WAKE_HELD_BY}을 기다려요: 그것이 초록이 된 뒤 한 번만 다시 세워요`); continue; }
    const r = await repoCall(`/actions/workflows/${flow}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main" }) });
    if (r.ok) console.log(`${ref} PR이 열려 있어 ${flow}을 깨웠어요`);
    else failed.push(`${flow}을 깨우지 못했어요(${r.status})`);
  }
  console.log(`열린 PR ${pulls.length}개를 main 판 ${main}과 견줬어요`);
  return failed.length ? failed.join("; ") : null;
}

const mode = process.argv[2];
const problem = mode === "pr" ? pr() : mode === "open-pulls" ? await openPulls() : mode === "proven" ? await proven(process.argv.slice(3)) : mode === "release" ? await release() : `모드는 pr·open-pulls·proven·release예요(받은 것: ${mode ?? "없음"})`;
if (problem) { console.error(`::error::${problem}`); process.exit(1); }
