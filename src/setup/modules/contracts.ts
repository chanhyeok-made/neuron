/**
 * 계약 선언: 저장소가 선언의 contracts에 "이 경로는 제품 X의 계약"을 적으면, 꾸러미의 제품 표 기계 사본(intents/products.json)에서 X의 행 id를 찾아
 * .dna/contracts.json을 만든다. 문지기(인프라 주인)는 main의 그 파일을 읽어 계약을 건드린 PR에 X에 기대는 제품의 주인 표시를 받는다(모양은 contracts/product-contracts.ts).
 * 쓰는 제품은 선언에 적지 않는다: 표의 "기대는 제품"이 정본이다. 표에 없는 이름, 이 프로젝트에 속하지 않는 제품, 맞는 파일이 없는 글롭은 막는다
 * @intent concept:product@2 principle:meta.one-source@3 principle:code.decisive-checks@1
 */
import { guideOf } from "../domain/origins";
import { NEURON_CLI } from "../../contracts/cli";
import { CONTRACTS_FILE, contractsDeclProblems, contractsJsonOf, handsOf, pushersDeclProblems, renderJson } from "../../contracts/product-contracts";
import { parseProductsJson, PRODUCTS_JSON } from "../../directory";
import type { NeuronModule } from "../domain/module";

export const contractsModule: NeuronModule = {
  id: "contracts",
  enabled: (c) => !!c.contracts || c.pushers !== undefined,
  problems: (c) => [
    ...(c.contracts ? contractsDeclProblems(c.contracts) : ["pushers는 contracts와 함께 써요: 계약 선언이 없으면 문지기가 막을 것이 없어요"]),
    ...pushersDeclProblems(c.pushers),
  ],
  wants: () => ({ bundled: [PRODUCTS_JSON], dirs: ["."] }),
  contribute(c, f) {
    // 손만 적고 계약이 없으면 problems가 막는다: 만들 파일이 없다
    if (!c.contracts) return {};
    const table = parseProductsJson(f.bundled?.[PRODUCTS_JSON] ?? null);
    if (!table.ok) return { needs: [{ by: "contracts", who: "agent", say: table.error, blocks: true }] };
    const files = (f.listed?.["."] ?? []).filter((p) => p !== CONTRACTS_FILE);
    const r = contractsJsonOf(c.contracts, table.json, c.project.name, files, handsOf(c.pushers));
    if (!r.ok) return { needs: r.problems.map((say) => ({ by: "contracts", who: "agent" as const, say, blocks: true as const })) };
    const lines = r.json.contracts.filter((x) => x.paths.length).map((x) => `- ${x.name}: ${x.paths.map((p) => `\`${p}\``).join(", ")}`);
    // 맡는 길(owns): 바꾸면 그 제품의 주인이 본다. 길 목록은 꾸러미·제품마다 늘어 늘 싣는 글의 상한을 밀므로(제안 4dff3f2f), 늘 싣는 글엔 제품 이름과 정본 파일만 가리킨다
    // @intent principle:meta.lean-context@2 principle:meta.one-source@3
    const owned = r.json.contracts.filter((x) => x.owns?.length).map((x) => x.name);
    return {
      edits: [{ path: CONTRACTS_FILE, by: "contracts", what: `계약 선언 ${r.json.contracts.length}개(제품 표 판 ${table.json.revision}의 행 id로)`, next: () => renderJson(r.json) }],
      // 늘 싣는 글이라 짧게: 어느 경로가 누구의 계약인지와, 그 제품에 기대는 쪽을 찾는 길만
      setup: { sections: [{ id: "contracts", title: "계약 경로", from: guideOf("contracts", "계약 경로"), body: `이 경로는 그 제품의 계약이에요. 바꾸는 PR은 합치기 전에 그 제품에 기대는 쪽의 주인에게 보여 줘요(\`${NEURON_CLI} owner <제품>\`의 "기대는 쪽").\n${lines.join("\n")}${owned.length ? `\n\n맡는 길이 있는 제품: ${owned.join(", ")}. 어느 길이 누구 것인지는 \`${CONTRACTS_FILE}\`의 owns에 있어요("!"는 빼기): 남의 맡는 길을 바꾸는 PR은 합치기 전에 그 제품의 주인에게 보여 줘요.` : ""}` }] },
    };
  },
};
