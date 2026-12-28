/**
 * 저장소마다 검사 바닥이 있나(쓰임새, neuron repos, 읽기만): 프로젝트 목록(원천)의 저장소 칸을 따라 그 저장소의 기본 가지 선언을 읽어, 검사 바닥 선언이 있나를 한 표로 낸다.
 * 조정이 저장소마다 파일을 긁지 않고, 목록에 저장소가 더해지면 따로 적지 않아도 표에 든다(정본은 목록 하나). 선언을 대신 넣거나 막지 않는다: 보이기만 한다.
 * 가르기와 표는 순수 층(domain/repo-floor)이 하고, 여기는 읽기만 한다. 못 읽으면 못 읽었다고 그 까닭과 함께 낸다(짐작하지 않는다).
 * 부탁: 조정 전화 대화 baf58cc13ed2699fddc3 차례 1(2026-11-21)
 * @intent principle:meta.check-over-memory@2 principle:meta.one-source@3 principle:data.fail-loudly@1
 */
import type { ProjectStore } from "../../contracts/project";
import { DECLARATION_FILES } from "../../contracts/declaration";
import type { Result } from "../../contracts/source";
import { FLOOR_JSON, floorOfDeclaration, floorOfJson, type RepoFloor, type ReposView } from "../domain/repo-floor";
import type { RepoFiles } from "../ports";

export { renderRepos, type RepoFloor, type RepoRow, type ReposView } from "../domain/repo-floor";

/** 저장소 하나: 선언 파일을 찾는 차례대로(neuron 선언 → floor.json) 처음 있는 것으로 가른다 */
export async function repoFloor(files: RepoFiles, repo: string): Promise<RepoFloor> {
  for (const file of DECLARATION_FILES) {
    const r = await files.read(repo, file);
    if (!r.ok) return { kind: "unread", error: r.error };
    if (r.text !== null) return floorOfDeclaration(file, r.text);
  }
  const j = await files.read(repo, FLOOR_JSON);
  if (!j.ok) return { kind: "unread", error: j.error };
  return j.text === null ? { kind: "no-declaration" } : floorOfJson(j.text);
}

export async function reposFloor(projects: ProjectStore, files: RepoFiles): Promise<Result<ReposView>> {
  if (!projects.all) return { ok: false, error: "이 원천은 프로젝트 목록 전체를 주지 않아요" };
  const all = await projects.all();
  if (!all.ok) return all;
  const withRepo = all.projects.filter((p) => p.repo);
  const repos = await Promise.all(withRepo.map(async (p) => ({ project: p.name, repo: p.repo!, floor: await repoFloor(files, p.repo!) })));
  return { ok: true, repos, noRepo: all.projects.filter((p) => !p.repo).map((p) => p.name) };
}
