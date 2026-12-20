/** 기존 원천 포트/프로젝트 행 풀이를 쓴다. 사본·목록 get의 미조회 fallback을 지나지 않는다.
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import type { PlacesIssue } from "../../contracts/places";
import type { ReadFailure } from "../../contracts/source";
import type { PlacesObservation } from "../domain/trusted-places";
import type { DocSource } from "../ports";
import { projectsOfRows, retiredOfRows, retiredProject } from "./source-projects";

const unread = (r: ReadFailure, projectId?: string): PlacesIssue => ({ code: r.cause === "network" ? "source-unavailable" : "not-found-or-denied", reason: r.error, ...(projectId ? { projectId } : {}) });
/** factory는 관측마다 새 연결을 준다(키 정보의 실행 내 cache도 다음 관측으로 가져가지 않는다). */
export function sourcePlaces(freshSource: () => DocSource | null, list: string): (ids: readonly string[]) => Promise<PlacesObservation> {
  return async (ids) => {
    const source = freshSource();
    if (!source) return { ok: false, issues: [{ code: "source-unavailable", reason: "현재 원천 키가 없어요. 다른 권한으로 돌아가지 않아요." }] };
    const start = await source.stamps?.([list]);
    const read = await source.read(list, { fresh: true });
    if (!read.ok) return { ok: false, issues: [unread(read)] };
    if (!read.rows) return { ok: false, issues: [{ code: "source-unavailable", reason: "원천 프로젝트 목록의 행을 받지 못했어요" }] };
    const all = projectsOfRows(read.rows), retired = retiredOfRows(read.rows), projects: Extract<PlacesObservation, { ok: true }>["projects"] = [], issues: PlacesIssue[] = [];
    for (const id of ids) {
      const ps = all.filter((p) => p.id === id);
      if (retired.has(id)) { issues.push({ code: "not-found-or-denied", projectId: id, reason: retiredProject(id) }); continue; }
      if (ps.length !== 1 || !ps[0]!.name) {
        issues.push({ code: ps.length > 1 ? "conflict" : "not-found-or-denied", projectId: id, reason: "원천 목록에서 유일한 이름/home을 확인하지 못했어요" }); continue;
      }
      const p = ps[0]!;
      const home = await source.read(p.home, { fresh: true, rows: false });
      if (!home.ok) { issues.push(unread(home, id)); continue; }
      const meta = (await source.stamps?.([p.home]))?.get(p.home);
      const space = meta?.space !== undefined ? meta.space : await source.space?.(p.home);
      if (typeof space !== "string" || !space.trim()) {
        issues.push({ code: "space-unknown", projectId: id, reason: space === null ? "원천이 공간 없음을 확인했어요. 공간 기반 검사를 보존할 수 없어요." : "home의 원천 공간을 확인하지 못했어요. 빈 공간으로 대신하지 않아요." }); continue;
      }
      projects.push({ id, project: p.name, home: p.home, space, ...(meta?.stamp ? { stamp: meta.stamp } : {}) });
    }
    const end = await source.stamps?.([list]);
    const first = start?.get(list)?.stamp, last = end?.get(list)?.stamp;
    if (first && first !== last) issues.push({ code: "snapshot-changed", reason: "원천 목록을 읽는 동안 표가 바뀌었거나 확인할 수 없게 됐어요" });
    return issues.length ? { ok: false, issues } : { ok: true, ...(last ? { listStamp: last } : {}), projects };
  };
}
