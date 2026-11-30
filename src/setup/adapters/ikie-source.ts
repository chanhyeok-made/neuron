/**
 * 부분 쓰기 포트(PartWrites)의 ikie 어댑터: ikie 공개 API(IkieApi)로 행·칸·선택지를 쓴다. 프로젝트 DB의 뜻(칸·차례·부분 찾기)은 part-store 하나가 맡는다(7c에 옮겼다)
 * @intent principle:code.ports-adapters@1 principle:code.one-engine@1
 */
import { type DocSource, type FieldDef, type PartId, partStore, type PartStoreSettings, type PartWrites, type SourceStore } from "../../frame";
import type { IkieApi, IkieFieldInput } from "./ikie-setup";

/** 칸 정의 → ikie 칸 입력. 관계는 가리키는 데이터베이스 id로(자기 자신은 self, 다른 부분은 target이 찾은 자리), 대상 없는 관계는 null */
export function ikieField(f: FieldDef, self: string, target: (part: PartId) => string | null = () => null): IkieFieldInput {
  if (f.type === "relation") return { name: f.name, type: "relation", target: f.to === "self" ? self : f.to ? target(f.to) : null };
  return { name: f.name, type: f.type, ...(f.required ? { required: true } : {}), ...(f.unique ? { unique: true } : {}), ...(f.noDecrease ? { noDecrease: true } : {}), ...(f.options ? { options: f.options.map((name) => ({ name })) } : {}) };
}

export const ikiePartWrites = (api: IkieApi): PartWrites => ({
  addRow: (parent, row) => api.createDoc({ title: row.title, body: row.body, parentId: parent, ...(row.values ? { values: row.values } : {}) }),
  setValues: (row, values) => api.setValues(row, values),
  saveFields: (ref, fields, target) => api.saveFields(ref, fields.map((f) => ikieField(f, ref, target))),
  addOptions: (ref, field, names) => api.addOptions(ref, field, names),
});

/** 프로젝트 DB를 ikie로: 공통 프로젝트 DB(part-store)에 ikie 쓰기를 붙인다 */
export const ikieSource = (settings: PartStoreSettings, api: IkieApi, read: DocSource): SourceStore => partStore(settings, ikiePartWrites(api), read);
