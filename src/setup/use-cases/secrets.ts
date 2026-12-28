/**
 * 쓰임새: 선언이 CI에 바라는 비밀을 GitHub 저장소에 한 번에 넣는다(neuron secrets, init 끝에도).
 * 이름은 선언에서 나오고(SSOT: compose의 secrets), 값은 부른 쪽 환경 변수에서 받는다: 금고에서 {{vault:…}}로 넣거나 사람이 내보낸 값.
 * 비밀이 아닌 정해진 값(CI_FIXED_SECRETS, neuron App 번호)은 환경 변수 없이 넣는다. 값은 명령 줄이 아니라 표준 입력으로 gh에 넘긴다. 이미 있는 비밀은 --force가 아니면 두고, 값이 없는 것은 무엇이 모자란지만 말한다
 * 환경에 두는 비밀(ENVIRONMENT_SECRETS, App 열쇠)은 그 GitHub 환경에 넣는다: 넣기 전에 환경을 만들고 배포 가지를 기본 가지 하나로 묶는다.
 * 안 묶인 환경은 저장소 비밀과 같아서(모든 가지의 일이 연다) 묶기를 늘 먼저 본다. 기본 가지 밖의 가지 규칙이 있으면 지우지 않고 알린다(2026-11-14 대화 e0bde31f4249057fceb7)
 */
import type { Shell } from "../ports";
import { NEURON_CLI } from "../../contracts/cli";
import { CI_FIXED_SECRETS, ENVIRONMENT_SECRETS } from "../../contracts/neuron-app";
import { ownOf } from "../../contracts/own";
import { ORG } from "../../contracts/org";

/** 환경 하나를 맞춘 것: 묶은 기본 가지, 이번에 만들거나 묶었나, 기본 가지 밖에도 열린 가지 규칙 */
export type EnvironmentSetup = { name: string; branch: string; bound: boolean; others: string[] };
export type SecretsResult = { ok: true; set: string[]; kept: string[]; missing: string[]; standIns: string[]; environments: EnvironmentSetup[] } | { ok: false; error: string };

/**
 * 진짜 값이 아니라 자리가 세션에 준 표인가(순수, 조직 값 standIn 모양과 통째로 맞나): 표는 자리의 창구를 거칠 때만 진짜 값이 되어, Actions 비밀에 넣으면 CI가 그 표로 돌다 막힌다.
 * 조직에 그 모양이 없으면 아무 값도 표가 아니다(그런 자리가 없는 조직). 모양의 정본은 자리 쪽(2026-11-19 전화 대화 18ea66c5cc701122bdb5 차례 4)
 * @intent principle:data.fail-loudly@1
 */
export const isStandIn = (value: string, pattern: string | undefined = ORG.standIn): boolean => !!pattern && new RegExp(`^(?:${pattern})$`).test(value);

const lastLine = (out: string) => out.split("\n").at(-1);
const placeOf = (name: string) => ownOf(ENVIRONMENT_SECRETS, name);
/** 사람에게 보일 비밀 이름: 환경에 둔 것은 그 환경을 붙인다 */
const shown = (name: string) => (placeOf(name) ? `${name}(환경 ${placeOf(name)})` : name);

/** 환경을 만들고 배포 가지를 기본 가지 하나로 묶는다. 이미 묶여 있으면 건드리지 않는다 */
async function bindEnvironment(shell: Shell, repo: string, name: string): Promise<EnvironmentSetup | { error: string }> {
  const repoInfo = await shell.run("gh", ["api", `repos/${repo}`, "-q", ".default_branch"]);
  const branch = repoInfo.out.trim();
  if (!repoInfo.ok || !branch) return { error: `${repo}의 기본 가지를 읽지 못했어요: ${lastLine(repoInfo.out)}` };
  const path = `repos/${repo}/environments/${name}`;
  // 없거나(404) 가지 규칙 없이 열린 환경이면 가지 규칙으로 묶는다
  const now = await shell.run("gh", ["api", path, "-q", ".deployment_branch_policy.custom_branch_policies // false"]);
  let bound = false;
  if (!now.ok || now.out.trim() !== "true") {
    const put = await shell.run("gh", ["api", "-X", "PUT", path, "--input", "-"], JSON.stringify({ deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } }));
    if (!put.ok) return { error: `환경 ${name}을 만들거나 묶지 못했어요: ${lastLine(put.out)}` };
    bound = true;
  }
  const list = await shell.run("gh", ["api", `${path}/deployment-branch-policies`, "-q", ".branch_policies[].name"]);
  if (!list.ok) return { error: `환경 ${name}의 가지 규칙을 읽지 못했어요: ${lastLine(list.out)}` };
  const names = list.out.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!names.includes(branch)) {
    const add = await shell.run("gh", ["api", "-X", "POST", `${path}/deployment-branch-policies`, "-f", `name=${branch}`, "-f", "type=branch"]);
    if (!add.ok) return { error: `환경 ${name}에 가지 ${branch}를 묶지 못했어요: ${lastLine(add.out)}` };
    bound = true;
  }
  return { name, branch, bound, others: names.filter((n) => n !== branch) };
}

export async function putSecrets(shell: Shell, repo: string, names: readonly string[], env: Readonly<Record<string, string | undefined>>, force = false): Promise<SecretsResult> {
  const wanted = [...new Set(names)];
  const environments: EnvironmentSetup[] = [];
  // 자리마다(저장소 하나, 환경마다) 있는 비밀을 읽는다. 환경은 비밀을 넣기 전에 묶는다
  const have = new Map<string, Set<string>>();
  for (const place of [...new Set(wanted.map((n) => placeOf(n) ?? ""))]) {
    if (place) {
      const e = await bindEnvironment(shell, repo, place);
      if ("error" in e) return { ok: false, error: e.error };
      environments.push(e);
    }
    const list = await shell.run("gh", ["secret", "list", "--repo", repo, ...(place ? ["--env", place] : []), "--json", "name", "-q", ".[].name"]);
    if (!list.ok) return { ok: false, error: `${repo}의 ${place ? `환경 ${place} ` : "저장소 "}비밀을 읽지 못했어요(gh 로그인과 저장소 권한을 봐요): ${lastLine(list.out)}` };
    have.set(place, new Set(list.out.split("\n").map((l) => l.trim()).filter(Boolean)));
  }
  const set: string[] = [], kept: string[] = [], missing: string[] = [], standIns: string[] = [];
  for (const name of wanted) {
    const place = placeOf(name) ?? "";
    if (have.get(place)!.has(name) && !force) { kept.push(name); continue; }
    // 비밀이 아닌 정해진 값(App 번호)은 neuron이 정본을 쥔다: 환경 변수보다 앞선다
    const value = ownOf(CI_FIXED_SECRETS, name) ?? env[name];
    if (!value) { missing.push(name); continue; }
    // 자리가 준 표는 넣지 않는다: 진짜 값은 금고에 있고, 표를 받지 않는 곳(사람 셸·금고를 여는 자리)에서 불러야 한다
    if (isStandIn(value)) { standIns.push(name); continue; }
    const r = await shell.run("gh", ["secret", "set", name, "--repo", repo, ...(place ? ["--env", place] : [])], value);
    if (!r.ok) return { ok: false, error: `${shown(name)}을 넣지 못했어요: ${lastLine(r.out)}` };
    set.push(name);
  }
  return { ok: true, set, kept, missing, standIns, environments };
}

/** 이대로 끝내면 안 되는 것이 남았나: 값이 없거나 표뿐인 비밀, 기본 가지 밖에도 열린 환경 */
export const secretsIncomplete = (r: Extract<SecretsResult, { ok: true }>) => r.missing.length > 0 || r.standIns.length > 0 || r.environments.some((e) => e.others.length > 0);

/** 사람에게 보일 한 덩어리 */
export function secretsLine(repo: string, r: Extract<SecretsResult, { ok: true }>): string {
  return [
    ...r.environments.flatMap((e) => [
      e.bound ? `환경 ${e.name}을 가지 ${e.branch} 하나로 묶었어요(그 가지에서 도는 일만 그 비밀을 받아요)` : "",
      e.others.length ? `환경 ${e.name}이 ${e.branch} 말고도 가지 규칙 ${e.others.join(", ")}를 받아요: 그 가지의 일도 그 비밀에 닿아요. GitHub 설정 › Environments에서 지워요` : "",
    ]),
    r.set.length ? `${repo}에 넣었어요: ${r.set.map(shown).join(", ")}` : "",
    r.kept.length ? `이미 있어서 뒀어요: ${r.kept.map(shown).join(", ")}` : "",
    r.standIns.length ? `진짜 값이 아니라 자리가 세션에 준 표라서 넣지 않았어요: ${r.standIns.map(shown).join(", ")} (표는 자리 창구를 거칠 때만 진짜 값이 돼요. 금고의 진짜 값을 받는 곳에서 \`${NEURON_CLI} secrets\`를 불러요)` : "",
    r.missing.length ? `값이 없어 못 넣었어요: ${r.missing.map(shown).join(", ")} (환경 변수로 주고 \`${NEURON_CLI} secrets\`를 다시 불러요)` : "",
  ].filter(Boolean).join("\n") || "넣을 저장소 비밀이 없어요";
}
