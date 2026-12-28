/**
 * 에이전트 허락: 원천의 허락 데이터베이스(.dna 안)를 읽어 에이전트 권한 목록을 세운다. 선언하면 neuron이 권한 목록 전체의 주인이다(원천 행 + neuron 명령).
 * check에서는 원천을 빼(pin) 저장소 파일 그대로 본다: 원천 행을 고친 순간 모든 PR이 막히지 않게, 새 행은 apply(새 판 받기)가 들여온다
 */
import { isSourceRef } from "../../contracts/source";
import { permissionsSchemaProblems, readPermissions } from "../../contracts/permissions";
import type { NeuronModule, Need } from "../domain/module";
import { notDatabase } from "../domain/source-shape";


export const permissionsModule: NeuronModule = {
  id: "permissions",
  enabled: (c) => !!c.permissions,
  problems: (c) => [...(isSourceRef(c.permissions!.doc) ? [] : ["permissions.doc은 원천의 허락 데이터베이스 id예요"]), ...(c.intent?.source ? [] : ["permissions는 원천을 읽는 곳(intent.source)이 있어야 해요"])],
  wants: (c) => (c.intent?.source ? { docs: [{ source: c.intent.source, ids: [c.permissions!.doc] }] } : {}),
  contribute(c, f) {
    const id = c.permissions!.doc;
    const d = f.docs?.[id];
    const needs: Need[] = [];
    if (!d) {
      if (f.docErrors?.[id]) needs.push({ by: "permissions", who: "agent", say: `허락 원천(${id})을 읽지 못했어요(${f.docErrors[id]}): 권한 목록은 그대로 둬요` });
      return { needs };
    }
    const shape = notDatabase("허락 원천", id, d);
    if (shape) return { needs: [{ by: "permissions", who: "agent", say: shape }] };
    const p = readPermissions(d.rows ?? []);
    for (const x of [...permissionsSchemaProblems(d.fields!), ...p.problems]) needs.push({ by: "permissions", who: "agent", say: `허락 원천(${id}): ${x}` });
    return { needs, setup: { permissions: { allow: p.allow, deny: p.deny, ask: p.ask } } };
  },
  pin: (c, f) => {
    const docs = { ...f.docs };
    delete docs[c.permissions!.doc];
    return { ...f, docs };
  },
};
