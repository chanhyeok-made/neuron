/** 준비 전 조회만 한다. 등록 장벽/활성 참조/자식 수명은 실행 환경의 책임이다.
 * @intent principle:code.ports-adapters@1 principle:data.fail-loudly@1
 */
import type { PlacesInput, PlacesResult } from "../../contracts/places";
import type { SpacedPlace } from "../../contracts/session-config";
import { placesFailure, placesInputOf, placesJudgment, registrationIssues, type PlacesPorts } from "../domain/trusted-places";

export async function resolvePlaces(raw: unknown, root: string, declared: SpacedPlace | undefined, ports: PlacesPorts): Promise<PlacesResult> {
  const parsed = placesInputOf(raw);
  if ("ok" in parsed) return parsed;
  if (ports.expectedProjectId && parsed.own.projectId !== ports.expectedProjectId) return placesFailure([{ code: "drift", reason: "세션 설정의 projectId와 own.projectId가 달라요" }]);
  let input: PlacesInput;
  try {
    input = { ...parsed, own: { ...parsed.own, root: ports.canonicalRoot(parsed.own.root, true) },
      registrations: parsed.registrations.map((r) => ({ ...r, root: ports.canonicalRoot(r.root, true) })),
      previous: parsed.previous.map((r) => ({ ...r, root: ports.canonicalRoot(r.root, false) })),
      resolutions: parsed.resolutions.map((r) => ({ ...r, root: ports.canonicalRoot(r.root, r.decision === "registered") })),
    };
    if (input.own.root !== ports.canonicalRoot(root, true)) return placesFailure([{ code: "root-binding-missing", reason: "own.root가 명령을 준비하는 실제 자리와 달라요" }]);
  } catch (e) { return placesFailure([{ code: "root-binding-missing", reason: e instanceof Error ? e.message : String(e) }]); }
  const invalid = registrationIssues(input);
  if (invalid.length) return placesFailure(invalid);
  const bindings = [input.own, ...input.registrations.filter((p) => p.root !== input.own.root)];
  const ids = [...new Set(bindings.map((p) => p.projectId))].sort(), startedAt = ports.now();
  try {
    const before = await ports.observe(ids);
    if (!before.ok) return placesFailure(before.issues);
    const places = bindings.map((r) => {
      const ps = before.projects.filter((p) => p.id === r.projectId);
      if (ps.length !== 1) throw new Error(`원천 정체성이 유일하지 않아요: ${r.projectId}`);
      return { root: r.root, id: r.projectId, project: ps[0]!.project, space: ps[0]!.space };
    });
    const bad = placesJudgment(input, places, declared);
    if (bad) return bad;
    const after = await ports.observe(ids);
    if (!after.ok) return placesFailure(after.issues);
    if (JSON.stringify(before) !== JSON.stringify(after)) return placesFailure([{ code: "snapshot-changed", reason: "관측 중 원천 목록/정체성/공간/표가 바뀌었어요. 새 등록 판으로 다시 준비해요." }]);
    return { version: 1, ok: true, inventory: input.inventory, observed: { startedAt, finishedAt: ports.now() }, places,
      evidence: before.projects.map((p) => ({ projectId: p.id, home: p.home, sourceRef: p.home, ...(p.stamp ? { stamp: p.stamp } : {}) })), differences: input.resolutions };
  } catch (e) { return placesFailure([{ code: "source-unavailable", reason: e instanceof Error ? e.message : String(e) }]); }
}
