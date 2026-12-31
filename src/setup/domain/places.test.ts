import { describe, expect, it } from "vitest";
import { gzip64 } from "../adapters/gzip";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { NeuronConfig } from "./config";
import { cloudSetupText } from "./cloud-boot";
import { requirementsOf } from "../compose";
import { ORG } from "../../contracts/org";
import { HARNESS_SCRIPTS, keyNameOf } from "../../__fixtures__/example-assembly";

/** 꾸러미 받는 주소: 조직 값(registry)에서 */
const NPM_HOST = new URL(ORG.registry!.url).host, DL_HOST = ORG.registry!.downloadHost;
import { workToolOf } from "../modules/worklog";
import { cloudEnvOf as fromRequirements, cloudEnvText, deviceEnvText } from "./places";

/** 선언 → 켠 기능의 requires → 클라우드 칸(neuron env와 같은 길) */
const cloudEnvOf = (c: NeuronConfig) => fromRequirements(requirementsOf(c), gzip64, HARNESS_SCRIPTS);

const base = { project: { name: "demo" } } as unknown as NeuronConfig;
const withSource = { ...base, intent: { dir: "intents", docs: [], source: { origin: "https://docs.example", docPath: "/d/{id}", header: "x-docs-key", keyEnv: "DOCS_KEY" } }, metrics: {} } as unknown as NeuronConfig;
/** 이 판 조직 값이 고른 것: 기본 원천 종류의 키 이름(금고 항목)과 재기 호스트 */
const VAULT = keyNameOf(undefined, "demo")!;
const METRICS_HOST = new URL(ORG.metrics!.host).host;

describe("사본 자리: 클라우드 환경", () => {
  it("원천을 쓰면 원천 호스트에 Bearer 머리 하나(Claude 환경은 호스트마다 하나), 꾸러미 토큰, 파일 받는 곳, 재기 호스트를 연다", () => {
    const e = cloudEnvOf(withSource);
    expect([...e.domains].sort()).toEqual([DL_HOST, "docs.example", NPM_HOST, METRICS_HOST].sort());
    expect(e.secrets.find((x) => x.host === "docs.example")).toEqual({ host: "docs.example", vault: VAULT, env: "DOCS_KEY", header: { name: "Authorization", value: `Bearer {{vault:${VAULT}}}` } });
    expect(e.secrets.find((x) => x.host === NPM_HOST)).toMatchObject({ vault: "neuron-npm-read", env: "NEURON_NPM_TOKEN" });
    expect(e.secrets).toHaveLength(2);
    expect(e.values).toEqual([{ env: "NEURON_PROJECT", say: expect.any(String), optional: true }]);
    expect(e.setup).toBe(cloudSetupText(gzip64, HARNESS_SCRIPTS));
  });
  it("원천·재기가 없으면 꾸러미 길만 연다", () => {
    expect(cloudEnvOf(base).domains).toEqual([NPM_HOST, DL_HOST]);
  });
  it("글은 Claude(머리)와 Codex(이름 = 값 → 도메인)로 나눠 적고 금고 이름만 보인다", () => {
    const t = cloudEnvText(cloudEnvOf(withSource));
    expect(t).not.toContain("x-docs-key");
    expect(t).toContain(`  DOCS_KEY = {{vault:${VAULT}}}  → docs.example`);
    expect(t).toContain("  NEURON_PROJECT(선택): ");
  });
  it("작업 기록의 도구 역할은 기기 몫이라 클라우드 환경 칸에 없다(클라우드는 접었고, 꽂는 법은 세션 생성기 몫)", () => {
    expect(cloudEnvOf({ ...withSource, worklog: {} } as NeuronConfig).tools).toEqual([]);
  });
  it("기기 글은 자리마다 prepare·install-hooks 한 줄(Codex 훅 믿기 허락)과 기기에 둘 비밀·도구를 적는다", () => {
    const t = deviceEnvText(requirementsOf({ ...withSource, worklog: {} } as NeuronConfig));
    expect(t).toContain("node .neuron/neuron.mjs prepare && node .neuron/agent.mjs install-hooks");
    expect(t).toContain("  NEURON_NPM_TOKEN: 셸 환경(~/.zshenv 등) = {{vault:neuron-npm-read}}");
    expect(t).toContain(`  도구 역할 ${workToolOf(withSource)}: 세션 생성기가 꽂아요`);
  });
});
