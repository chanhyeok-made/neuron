/**
 * 주인 지도에서 neuron만의 값(순수): neuron이 주인인 표의 자리, 표를 모를 때 묻는 곳(조직의 조정), 고친 뒤 사본이 나가는 길.
 * 칸·읽는 계약·판정은 따로 선 단위 src/directory 한 곳이다(조직 값과 neuron의 다른 층을 모른다). 여기는 그 단위에 조직 값을 건넨다
 * @intent concept:product@2 principle:meta.layers@4
 */
import type { AskHint } from "../directory";
import { NEURON_CLI } from "./cli";
import { ORG } from "./org";
import { PRODUCT } from "./neuron-package";

/** neuron이 주인인 제품 표(neuron 프로젝트 원천의 .dna 아래): 선언 없는 자리도 이 표를 고친다(`neuron products set`). neuron 저장소의 선언 products.table과 같다 */
export const NEURON_PRODUCT_TABLE = ORG.home.products;

/** `neuron owner`가 표를 모를 때·표가 틀렸을 때 가리키는 곳과 찾기 명령 */
export const OWNER_HINT: AskHint = { none: `주인을 모르면 조정(${ORG.people.coordinator})에게 물어요. 표에 없는 제품이면 표에 더해 달라고 부탁해요`, cli: `${NEURON_CLI} owner <말>` };

/** 고친 뒤 사본이 나가는 길(명령의 답에 그대로 싣는다): 원천이 표가 바뀐 것을 보고 neuron 저장소의 products-copy 워크플로를 깨우면(2026-11-18부터, 그 전은 20분 예약) 원천 표로 사본을 만들어 PR을 열고, 초록이면 스스로 합쳐 새 판으로 낸다. 깨움이 안 오면 6시간 예약이 잡는다 */
export const PRODUCT_PUBLISH_NOTE = `원천 표는 바로 바뀌었어요. 다른 저장소의 \`owner\` 답은 사본이 새 판으로 나가야 바뀌어요: ${PRODUCT} 저장소의 표가 바뀌면 products-copy 워크플로가 몇 분 안에 사본 PR을 열고, 검사가 초록이면 스스로 합쳐 새 판으로 내요. 그 PR이 빨강이면(표가 틀림 등) ${PRODUCT} 제품의 주인(\`owner ${PRODUCT}\`으로 찾아요)에게 전화로 알려요`;
