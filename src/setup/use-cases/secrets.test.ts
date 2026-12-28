/**
 * 원클릭: CI가 읽는 저장소 비밀을 선언에서 읽어 한 번에 넣는다. 값은 표준 입력으로만 넘긴다
 * @intent rule:neuron.one-click@1
 */
import { describe, expect, it } from "vitest";
import { compose } from "../compose";
import type { NeuronConfig } from "../domain/config";
import type { Facts } from "../domain/facts";
import type { Shell } from "../ports";
import { isStandIn, putSecrets, secretsIncomplete, secretsLine } from "./secrets";
import { NEURON_APP } from "../../contracts/neuron-app";

type Call = { args: readonly string[]; input?: string };
/** have: 저장소 비밀, envs: 환경 이름 → { 비밀, 묶였나, 가지 규칙 } (없는 환경은 404) */
function gh(have: string[], failSet = false, envs: Record<string, { secrets: string[]; custom: boolean; branches: string[] }> = {}) {
  const calls: Call[] = [];
  const shell: Shell = {
    run: async (_cmd, args, input) => {
      calls.push({ args, ...(input !== undefined ? { input } : {}) });
      const a = [...args];
      if (a[0] === "secret" && a[1] === "list") {
        const e = a.includes("--env") ? a[a.indexOf("--env") + 1]! : null;
        return { ok: true, out: (e ? envs[e]?.secrets ?? [] : have).join("\n") };
      }
      if (a[0] === "api" && a[1] === "repos/o/r") return { ok: true, out: "main" };
      if (a[0] === "api" && a[1]?.startsWith("repos/o/r/environments/")) {
        const name = a[1].split("/")[4]!;
        if (a[1].endsWith("/deployment-branch-policies")) return { ok: true, out: (envs[name]?.branches ?? []).join("\n") };
        return envs[name] ? { ok: true, out: String(envs[name].custom) } : { ok: false, out: "gh: Not Found (HTTP 404)" };
      }
      return failSet ? { ok: false, out: "HTTP 403" } : { ok: true, out: "" };
    },
  };
  return { shell, calls };
}

describe("dna secrets", () => {
  it("없는 비밀만 환경 변수 값으로 넣고(표준 입력), 있는 것은 두고, 값이 없는 것은 알린다", async () => {
    const g = gh(["DNA_GIT_TOKEN"]);
    const r = await putSecrets(g.shell, "o/r", ["DOCS_KEY", "DNA_GIT_TOKEN", "NEURON_APP_KEY"], { DOCS_KEY: "k", DNA_GIT_TOKEN: "t" });
    expect(r).toMatchObject({ ok: true, set: ["DOCS_KEY"], kept: ["DNA_GIT_TOKEN"], missing: ["NEURON_APP_KEY"] });
    const sets = g.calls.filter((c) => c.args[1] === "set");
    expect(sets).toEqual([{ args: ["secret", "set", "DOCS_KEY", "--repo", "o/r"], input: "k" }]);
    // 값은 명령 줄에 실리지 않는다
    expect(g.calls.flatMap((c) => c.args)).not.toContain("k");
  });
  it("App 번호는 비밀이 아니라 dna가 정본을 쥐고, 환경 변수 없이 넣는다", async () => {
    const g = gh([]);
    expect(await putSecrets(g.shell, "o/r", ["NEURON_APP_ID"], {})).toMatchObject({ set: ["NEURON_APP_ID"], missing: [] });
    expect(g.calls.find((c) => c.args[1] === "set")?.input).toBe(NEURON_APP!.id);
  });
  it("App 비밀은 저장소 비밀이 아니라 환경 neuron-app에 넣고, 넣기 전에 환경을 만들어 기본 가지 하나로 묶는다", async () => {
    const g = gh([]);
    const r = await putSecrets(g.shell, "o/r", ["NEURON_APP_ID", "NEURON_APP_KEY", "X"], { NEURON_APP_KEY: "pem", X: "v" });
    expect(r).toMatchObject({ ok: true, set: ["NEURON_APP_ID", "NEURON_APP_KEY", "X"], missing: [], environments: [{ name: NEURON_APP!.environment, branch: "main", bound: true, others: [] }] });
    const at = (pred: (c: Call) => boolean) => g.calls.findIndex(pred);
    const put = at((c) => c.args.includes("PUT"));
    expect(JSON.parse(g.calls[put]!.input!)).toEqual({ deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } });
    const branch = at((c) => c.args.includes("POST"));
    expect(g.calls[branch]!.args).toEqual(["api", "-X", "POST", "repos/o/r/environments/neuron-app/deployment-branch-policies", "-f", "name=main", "-f", "type=branch"]);
    const key = at((c) => c.args[2] === "NEURON_APP_KEY");
    expect(g.calls[key]).toEqual({ args: ["secret", "set", "NEURON_APP_KEY", "--repo", "o/r", "--env", "neuron-app"], input: "pem" });
    expect(put).toBeLessThan(branch);
    expect(branch).toBeLessThan(key);
    expect(g.calls.find((c) => c.args[2] === "X")?.args).toEqual(["secret", "set", "X", "--repo", "o/r"]);
  });
  it("이미 묶인 환경은 건드리지 않고, 기본 가지 밖의 가지 규칙은 지우지 않고 알린다", async () => {
    const ok = gh([], false, { "neuron-app": { secrets: ["NEURON_APP_ID", "NEURON_APP_KEY"], custom: true, branches: ["main"] } });
    const r = await putSecrets(ok.shell, "o/r", ["NEURON_APP_ID", "NEURON_APP_KEY"], {});
    expect(r).toMatchObject({ ok: true, set: [], kept: ["NEURON_APP_ID", "NEURON_APP_KEY"], environments: [{ bound: false, others: [] }] });
    expect(ok.calls.some((c) => c.args.includes("PUT") || c.args.includes("POST"))).toBe(false);
    const wide = await putSecrets(gh([], false, { "neuron-app": { secrets: [], custom: true, branches: ["main", "dev"] } }).shell, "o/r", ["NEURON_APP_ID"], {});
    expect(wide.ok && secretsIncomplete(wide)).toBe(true);
    expect(wide.ok && secretsLine("o/r", wide)).toContain("가지 규칙 dev");
    // 가지 규칙 없이 열린 환경(모든 가지가 연다)은 묶는다
    const open = gh([], false, { "neuron-app": { secrets: [], custom: false, branches: [] } });
    expect(await putSecrets(open.shell, "o/r", ["NEURON_APP_ID"], {})).toMatchObject({ environments: [{ bound: true }] });
  });
  it("--force면 있는 것도 바꾼다", async () => {
    const g = gh(["DNA_GIT_TOKEN"]);
    expect(await putSecrets(g.shell, "o/r", ["DNA_GIT_TOKEN"], { DNA_GIT_TOKEN: "t2" }, true)).toMatchObject({ set: ["DNA_GIT_TOKEN"] });
  });
  it("자리가 세션에 준 표(조직 값 standIn 모양)는 Actions에 넣지 않고, 끝나지 않은 것으로 알린다", async () => {
    // 표는 자리 창구를 거칠 때만 진짜 값이 된다: Actions에 들어가면 CI가 표로 돌다 막힌다(2026-11-19 전화 대화 18ea66c5cc701122bdb5 차례 4)
    const g = gh([]);
    const r = await putSecrets(g.shell, "o/r", ["DOCS_KEY", "NEURON_NPM_TOKEN"], { DOCS_KEY: "mbd_aB3-x_DOCS_KEY", NEURON_NPM_TOKEN: "real" });
    expect(r).toMatchObject({ ok: true, set: ["NEURON_NPM_TOKEN"], standIns: ["DOCS_KEY"], missing: [] });
    expect(g.calls.filter((c) => c.args[1] === "set").map((c) => c.args[2])).toEqual(["NEURON_NPM_TOKEN"]);
    if (!r.ok) throw new Error("ok여야 해요");
    expect(secretsIncomplete(r)).toBe(true);
    expect(secretsLine("o/r", r)).toContain("표라서 넣지 않았어요: DOCS_KEY");
  });
  it("표인지는 조직 값 모양과 값 전체가 맞을 때만이고, 모양이 없는 조직은 아무 값도 표가 아니다", () => {
    expect(isStandIn("mbd_aB3-x")).toBe(true);
    expect(isStandIn("xmbd_aB3")).toBe(false);
    expect(isStandIn("mbd_a b")).toBe(false);
    expect(isStandIn("mbd_aB3", undefined)).toBe(true); // 기본은 이 실행의 조직 값
    expect(isStandIn("tok_1", "tok_[0-9]+|x")).toBe(true);
    expect(isStandIn("tok_1x", "tok_[0-9]+|x")).toBe(false);
    expect(isStandIn("mbd_aB3", "")).toBe(false);
  });
  it("넣기가 실패하면 멈추고 알린다", async () => {
    expect(await putSecrets(gh([], true).shell, "o/r", ["X"], { X: "v" })).toMatchObject({ ok: false });
  });
  it("넣을 이름은 선언에서 나온다: check가 바라는 비밀 + dna를 받는 토큰(CI의 check를 켠 저장소만)", () => {
    const facts = { docs: {}, docErrors: {}, files: {}, remote: {}, secrets: {}, tools: {} } as unknown as Facts;
    const c = (ci: NeuronConfig["ci"]): NeuronConfig => ({ project: { name: "x" }, ...(ci ? { ci } : {}), metrics: {} }) as NeuronConfig;
    expect(compose(c({ provider: "github", check: true }), facts).secrets).toEqual(["NEURON_NPM_TOKEN"]);
    expect(compose(c({ provider: "github" }), facts).secrets).toEqual([]);
    expect(compose(c(undefined), facts).secrets).toEqual([]);
  });
});
