/**
 * 문서 저장 원천(파일·SQL)을 세우는 어댑터(SourceAdmin)와 부분 쓰기(PartWrites): 행마다의 권한이 없는 원천. 집(공간)은 부모 없는 문서, 맨 위 문서는 그 아래 문서다.
 * 읽기·쓰기는 그 종류의 보내기 하나로 한다(원천 포트 store-source·입구 스크립트와 같은 함수). 프로젝트 DB의 뜻은 part-store 하나가 맡는다. 종류는 닿는 길(StoreAt)과 사람 할 일(guide)만 준다
 * @intent rule:neuron.abstract-first@1 principle:code.ports-adapters@1 principle:code.one-engine@1 rule:neuron.one-click@1
 */
import type { AdminView, SourceAdmin } from "../domain/source-schema";
import { storeAsk, storeDone, storeField, storeMade, type StoreAt } from "../../source/adapters/store-source";
import { storeAddCall, storeAddDocCall, storeAddFieldsCall, storeAddOptionsCall, storeAllCall, storeSetCall } from "../../source/adapters/store-wire";
import type { PartWrites } from "./part-store";

export function storeAdmin(s: StoreAt, guide: AdminView["guide"]): SourceAdmin {
  return {
    async standing() {
      // 막을 권한이 없다: 집은 늘 만들 수 있고, 더하기는 원천의 모든 자리에 된다(neuron 제안함도 같은 원천이면 그 안이다)
      const all = await storeAsk(s, storeAllCall());
      if (!all.ok) return all;
      const ids = ((all.json as { ids?: unknown }).ids as string[] | undefined) ?? [];
      const view: AdminView = { work: [], wide: [], home: { made: null, can: true }, adds: ids, guide };
      return { ok: true, view };
    },
    async makeHome(name) { return storeMade(s, await storeAsk(s, storeAddDocCall(null, name, ""))); },
    async addTop(home, title, body) { return storeMade(s, await storeAsk(s, storeAddDocCall(home, title, body))); },
  };
}

export const storePartWrites = (s: StoreAt): PartWrites => ({
  addRow: async (parent, row) => storeMade(s, await storeAsk(s, storeAddCall(parent, row))),
  setValues: async (row, values) => storeDone(await storeAsk(s, storeSetCall(row, values))),
  saveFields: async (ref, fields, target, rows) => storeDone(await storeAsk(s, storeAddFieldsCall(ref, fields.map((f) => storeField(f, ref, f.type === "relation" && f.to && f.to !== "self" ? target(f.to) : null)), rows))),
  addOptions: async (ref, field, names) => storeDone(await storeAsk(s, storeAddOptionsCall(ref, field, names))),
});
