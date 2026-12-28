/** 허락 모듈: 원천의 허락 데이터베이스를 읽어 권한 목록의 주인이 된다(원천 행 + neuron 명령), check에서는 원천을 뺀다 */
import { describe, expect, it } from "vitest";
import { readPermissions } from "../../contracts/permissions";
import { permissionsOf } from "../agents/claude";
import type { NeuronConfig } from "../domain/config";
import { emptySetup, mergeSetups } from "../domain/setup";
import { permissionsModule } from "./permissions";

const DOC = "6a1f0c2e-1111-4a4a-8b8b-123456789abc";
const source = { origin: "https://src.test", docPath: "/docs/{id}", header: "x-key", keyEnv: "KEY" };
const c: NeuronConfig = { project: { name: "svc" }, intent: { source, dir: "intents", docs: [], code: { roots: ["src"], test: "\\.test\\.ts$" } }, permissions: { doc: DOC } };
const row = (title: string, rule: string, kind: string) => ({ id: title, title, body: "", revision: 1, values: { 규칙: rule, 종류: kind } });
const facts = (rows: ReturnType<typeof row>[]) => ({ docs: { [DOC]: { revision: 3, body: "", fields: [{ name: "규칙", type: "text", required: true }, { name: "종류", type: "select", required: true, options: ["허락", "막기", "묻기"] }], rows } }, docErrors: {} }) as never;

describe("허락 모듈", () => {
  it("행을 종류마다 모은다(규칙 칸은 한 줄에 하나): 모르는 종류·빈 규칙은 빼지 않고 알린다", () => {
    const p = readPermissions([row("찾아보기", "WebFetch\n WebSearch \n", "허락"), row("되돌리기 안 함", "Bash(git reset --hard:*)", "막기"), row("이상한", "X", "몰라"), row("빈", "", "허락")]);
    expect(p.allow).toEqual(["WebFetch", "WebSearch"]);
    expect(p.deny).toEqual(["Bash(git reset --hard:*)"]);
    expect(p.problems).toHaveLength(2);
  });
  it("원천을 읽으면 권한 목록을 세우고, 못 읽으면 목록을 그대로 두며 알린다", () => {
    const got = permissionsModule.contribute(c, facts([row("찾아보기", "WebFetch", "허락")]));
    expect(got.setup?.permissions).toEqual({ allow: ["WebFetch"], deny: [], ask: [] });
    expect(got.needs).toEqual([]);
    const bad = permissionsModule.contribute(c, { docs: { [DOC]: { revision: 1, body: "", fields: [{ name: "규칙", type: "text" }], rows: [] } }, docErrors: {} } as never);
    expect(bad.needs?.map((n) => n.say).join()).toMatch(/필수를 켜요.*종류/);
    const miss = permissionsModule.contribute(c, { docs: {}, docErrors: { [DOC]: "HTTP 404" } } as never);
    expect(miss.setup).toBeUndefined();
    expect(miss.needs?.[0]?.say).toContain("HTTP 404");
  });
  it("check에서는 원천을 빼 저장소 파일 그대로 본다(원천을 고친 순간 PR이 막히지 않게)", () => {
    const pinned = permissionsModule.pin!(c, facts([]));
    expect((pinned as { docs: Record<string, unknown> }).docs[DOC]).toBeUndefined();
  });
  it("Claude 권한: 원천이 있으면 원천 + dna 명령으로 다시 쓰고(손으로 더한 줄은 사라진다), 없으면 있는 목록에 dna 명령만 더한다", () => {
    const setup = mergeSetups([{ allow: ["npx dna check"] }, { permissions: { allow: ["WebFetch"], deny: ["Bash(git push -f:*)"], ask: [] } }]);
    expect(permissionsOf({ allow: ["손으로"], deny: ["옛것"], defaultMode: "auto" } as never, setup)).toEqual({ defaultMode: "auto", allow: ["WebFetch", "Bash(npx dna check:*)"], deny: ["Bash(git push -f:*)"] });
    expect(permissionsOf({ allow: ["손으로"] }, { ...emptySetup(), allow: ["npx dna check"] })).toEqual({ allow: ["손으로", "Bash(npx dna check:*)"] });
  });
  it("허락 원천은 .dna 안에 있어야 한다(밖이면 알린다)", async () => {
    const { homeProblems } = await import("./intent");
    const home = "0b1c2d3e-0000-4000-8000-000000000001";
    const f = { docs: { [home]: { revision: 1, body: "", children: [] } }, docErrors: {} } as never;
    expect(homeProblems({ ...c, intent: { ...c.intent!, home } }, f).join()).toContain(DOC);
  });
});
