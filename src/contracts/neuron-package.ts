/**
 * 틀 자신의 이름(한 곳): 선언(<제품>.config.*)이 가져오는 이름, 저장소 package.json에 거는 이름, 깔린 자리의 node_modules 이름(name),
 * 그리고 레지스트리에 내는 꾸러미 이름의 제품 몫(product: 범위 아래 `<제품>`·`<제품>-core` 같은 이름이 여기서 나온다).
 * 이름의 정본은 옆 dna-package.json 한 줄이다(입구 bin/alias.mjs도 같은 파일을 읽는다: 로더 훅은 TS를 가져오지 못한다).
 * 우리 층 표(src/our/frame.json)의 남긴 이름 o1(own)이다. 공개 이름을 정하면 그 한 줄만 바꾼다
 * @intent principle:meta.one-source@3 principle:code.api-compat@3
 */
import own from "./neuron-package.json" with { type: "json" };

export const NEURON_PACKAGE: string = own.name;
/** 레지스트리에 내는 꾸러미 이름의 제품 몫: 접미 없는 `<범위>/<제품>`은 깔면 도는 것, 틀만은 `<범위>/<제품>-frame`(꾸러미 표 packages.ts가 이름을 짓는다) */
export const PRODUCT: string = own.product;
/**
 * 옛 제품 이름: 지금 이름으로 내기 전에 난 판을 받을 때(pin.ts LAUNCH_BEFORE·LAUNCH_BIN_BEFORE)와 꾸러미의 옛 명령 이름(package.json bin)에만 쓴다.
 * 옛 이름으로 겹쳐 내기와 깔린 자리의 옛 이름 받기는 2026-12-28에 걷었다(조정 대화 6cd37f173d0708d046e1 차례 34·78)
 */
export const FORMER_PRODUCT: string | null = own.former ?? null;
/**
 * 제품 이름으로 처음 낸 판(since): 이보다 앞 판은 옛 이름(former)으로만 나 있다. 레지스트리에 난 사실이라 겹쳐 내기를 걷어도 남는다:
 * 옛 판을 고정한 부름(NEURON_VERSION)은 옛 이름으로 받는다(pin.ts launchPackageOf, 2026-11-22 깔린 저장소의 검사가 난 적 없는 새 이름의 0.416.0을 받으려 했다, 대화 093e48122cf9ce5c4602)
 */
export const PRODUCT_SINCE: string | null = own.since ?? null;
