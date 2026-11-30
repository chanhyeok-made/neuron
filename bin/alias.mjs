// 실행기(.dna/dna.mjs)가 npm exec로 띄운 dna는 저장소에 깔리지 않았을 수 있다: 선언(<제품>.config.ts)의 dna 꾸러미 가져오기가
// 저장소에서 풀리지 않으면 지금 돌고 있는 이 꾸러미로 푼다(풀리면 그대로 둔다). 설계: 도식 "dna 프로젝트와 바인딩" 순서 7c
// 선언은 ESM으로 읽힐 때만 맞다: package.json이 "type": "module"이면 <제품>.config.ts, 아니면(없거나 CJS) <제품>.config.mts(init이 고른다, 도식 8b)
import { readFileSync } from "node:fs";

// 선언이 가져오는 이름은 틀 자신의 이름 한 곳(src/contracts/dna-package.json)에서 짓는다: 옛 별칭(name), 제품 이름(product), 옛 제품 이름(former).
// 범위는 조직 값이라 여기서 모른다: 어느 범위든 "@<범위>/<제품>"이면 이 꾸러미로 푼다(풀리지 않을 때만이라 저장소에 깔린 것을 가리지 않는다)
// @until 2026-12-31 옛 별칭(name)과 옛 제품 이름(former) 받기를 걷는다(contracts/dna-package의 FORMER_PRODUCT와 함께)
const names = JSON.parse(readFileSync(new URL("../src/contracts/dna-package.json", import.meta.url), "utf8"));
const own = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).name;
const products = [names.product, names.former].filter(Boolean);

/** 가져오기 이름이 이 꾸러미의 이름이면 속 경로("" 또는 "/…"), 아니면 null */
function subOf(specifier) {
  const m = /^((?:@[^/]+\/)?[^/]+)(\/.*)?$/.exec(specifier);
  if (!m) return null;
  const [, pkg, sub = ""] = m;
  const bare = pkg.replace(/^@[^/]+\//, "");
  return pkg === names.name || products.includes(bare) ? sub : null;
}

/** 저장소에서 못 푼 가져오기를 이 꾸러미 이름으로 바꾼 것(바꿀 것이 아니면 null) */
export function aliasOf(specifier, error) {
  const sub = subOf(specifier);
  return sub !== null && error?.code === "ERR_MODULE_NOT_FOUND" ? own + sub : null;
}

export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (e) {
    const to = aliasOf(specifier, e);
    if (!to) throw e;
    return next(to, { ...context, parentURL: import.meta.url });
  }
}
