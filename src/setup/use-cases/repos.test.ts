/** 저장소마다 검사 바닥이 있나: 목록의 저장소 칸을 따라 선언을 읽고, 못 읽거나 가를 수 없으면 그렇다고 */
import { describe, expect, it } from "vitest";
import type { ProjectStore } from "../../contracts/project";
import type { RepoFiles } from "../ports";
import { renderRepos, reposFloor } from "./repos";

const projects = (rows: { name: string; repo?: string }[]): ProjectStore => ({
  get: async () => ({ ok: false, error: "x" }),
  byHome: async () => ({ ok: true }),
  all: async () => ({ ok: true, projects: rows.map((r, i) => ({ id: `p${i}`, home: `h${i}`, ...r })) }),
});
const files = (repos: Record<string, Record<string, string> | "hidden">): RepoFiles => ({
  read: async (repo, path) => {
    const r = repos[repo];
    if (r === "hidden" || !r) return { ok: false, error: `저장소 ${repo}를 볼 수 없어요` };
    return { ok: true, text: r[path] ?? null };
  },
});

describe("reposFloor", () => {
  it("있음·없음·선언 파일 없음·floor.json·못 읽음을 저장소마다 가르고, 저장소 없는 프로젝트는 따로 센다", async () => {
    const r = await reposFloor(
      projects([{ name: "a", repo: "o/a" }, { name: "b", repo: "o/b" }, { name: "c", repo: "o/c" }, { name: "d", repo: "o/d" }, { name: "e", repo: "o/e" }, { name: "f" }]),
      files({
        "o/a": { "neuron.config.ts": `export default defineConfig({ project: {}, floor: { checks: { test: { run: "t", paths: [] } } } });` },
        "o/b": { "neuron.config.mts": `export default defineConfig({ project: {} });` },
        "o/c": {},
        "o/d": { "floor.json": `{ "checks": { "lint": {}, "test": {} } }` },
        "o/e": "hidden",
      }),
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.repos.map((x) => [x.project, x.floor.kind])).toEqual([["a", "declared"], ["b", "missing"], ["c", "no-declaration"], ["d", "declared"], ["e", "unread"]]);
    expect(r.noRepo).toEqual(["f"]);
    const text = renderRepos(r);
    expect(text).toContain("- a(o/a) · neuron.config.ts · 검사 1개: test");
    expect(text).toContain("- d(o/d) · floor.json · 검사 2개: lint, test");
    expect(text).toContain("- b(o/b) · neuron.config.mts");
    expect(text).toContain("저장소 5개 가운데 검사 바닥 있음 2, 없음 2, 모름 1");
  });
});
