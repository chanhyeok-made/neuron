/**
 * 틀 자신의 이름(한 곳): 선언(<제품>.config.*)이 가져오는 이름, 저장소 package.json에 거는 이름, 깔린 자리의 node_modules 이름(name),
 * 그리고 레지스트리에 내는 꾸러미 이름의 제품 몫(product: 범위 아래 `<제품>`·`<제품>-core` 같은 이름이 여기서 나온다).
 * 이름의 정본은 옆 dna-package.json 한 줄이다(입구 bin/alias.mjs도 같은 파일을 읽는다: 로더 훅은 TS를 가져오지 못한다).
 * 우리 층 표(src/our/frame.json)의 남긴 이름 o1(own)이다. 공개 이름을 정하면 그 한 줄만 바꾼다
 * @intent principle:meta.one-source@3 principle:code.api-compat@3
 */
import own from "./dna-package.json" with { type: "json" };

export const DNA_PACKAGE: string = own.name;
/** 레지스트리에 내는 꾸러미 이름의 제품 몫: 접미 없는 `<범위>/<제품>`은 깔면 도는 것, 틀만은 `<범위>/<제품>-frame`(꾸러미 표 packages.ts가 이름을 짓는다) */
export const PRODUCT: string = own.product;
/**
 * 옛 제품 이름: 같은 판을 옛 이름으로도 내고(CI publish), 깔린 자리의 옛 이름을 함께 받고(실행기·자리), 맞출 때 옛 이름 의존성을 새 이름의 별칭으로 바꾼다(update).
 * 깔린 저장소가 손대지 않고 새 이름으로 넘어가게 하는 동안만 둔다(조정 대화 6cd37f173d0708d046e1 차례 34)
 */
export const FORMER_PRODUCT: string | null = own.former ?? null;
/**
 * 제품 이름으로 처음 낸 판(since): 이보다 앞 판은 옛 이름(former)으로만 나 있다. 레지스트리에 난 사실이라 겹쳐 내기를 걷어도 남는다:
 * 옛 판을 고정한 부름(DNA_VERSION)은 옛 이름으로 받는다(pin.ts launchPackageOf, 2026-11-22 깔린 저장소의 검사가 난 적 없는 새 이름의 0.416.0을 받으려 했다, 대화 093e48122cf9ce5c4602)
 */
export const PRODUCT_SINCE: string | null = own.since ?? null;
// @until 2026-12-31 옛 이름 겹쳐 내기(ci.yml)·옛 이름 받기(pin.ts FORMER_LAUNCH_PACKAGE·INSTALLED_NAMES·PINNED_DEPENDENCIES의 옛 이름 칸, copy.ts)를 걷는다: 깔린 저장소가 모두 새 이름으로 옮긴 것을 dna repos로 본 뒤. former·since와 옛 판 받기(launchPackageOf)는 남긴다
