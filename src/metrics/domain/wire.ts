/**
 * 재기를 보내는 곳(순수): neuron의 모든 이벤트는 재기 싱크의 neuron 프로젝트로만 간다(0.301.0, 2026-11-15 결정: 바깥 분석 도구를 걷고 재기 싱크로 안에 들인다, 전화 대화 79baa2b8be9618cd6a89 차례 18).
 * PostHog는 `$ai_*`를 200으로 받고도 버렸고(11-12 10:39Z부터) 한도·요금이 남의 손에 있었다. 그 전 판이 보낸 것은 PostHog에만 있다.
 * 보낼 주소·키는 조직 값(재기 칸 metrics)에서, 싱크에 보내는 길(MetricWire)은 우리 층의 조립 지점(src/our/metrics.ts)이 고른다: 이 파일은 싱크의 길·몸 모양을 모른다
 * @intent principle:code.one-implementation@1 principle:code.ports-adapters@1
 */
import { ORG } from "../../contracts/org";
import { SHAPE } from "./event";

/**
 * 보낼 곳: neuron 전용 재기 싱크 프로젝트(neuron 01a1d8ba-e548-771e-aa88-ac463d71ddda, 모든 저장소가 같다).
 * key: 그 프로젝트의 ingest 키(넣기만 되는 공개 키라 조직 값에 둔다, 2026-11-14 전화 대화 567b8385779f878dc656 차례 2, 금고의 넣기 키 항목). 환경 변수가 있으면 그것이 먼저다(다른 키·주소로 시험할 때). 그 환경 변수 이름(넣기 키·주소·읽기 키)은 깐 보내는 길(MetricWire.env)이 정한다. 넣기 키로는 읽지 못한다.
 * 0.292.0~0.300.0에는 사람 말 판정(said.*)과 차오름(metrics.backlog)만 재기 싱크로 갔다(조정 2026-11-14 전화 대화 e5f21f218b536416a43c 차례 14, 대화 4cf6401b3251a278e480 차례 2)
 * @intent principle:meta.one-source@3 principle:data.fail-loudly@1
 */
/** host·key는 조직 값 재기 칸이 없으면 null: 재기를 켠 선언은 문에서 멈추고(setup/modules/org orgGaps), 환경 변수로 준 주소·키는 그대로 먼저다 */
export const METRIC_SINK = { host: ORG.metrics?.host ?? null, key: ORG.metrics?.key ?? null } as const;

/**
 * 정해진 키의 수 묶음(counts) 칸: 사건 모양(SHAPE)에서 뽑는다. 맨 위 키만 읽는 싱크는 이 칸을 `칸_키`로 펴서 받는다(MetricWire.bodiesOf의 flat).
 * 이름이 자유로운 묶음(grew)은 펴면 맨 위 키가 끝없이 늘어 넣지 않는다
 */
export const COUNT_FIELDS: readonly string[] = Object.entries(SHAPE.types).filter(([, ty]) => ty.t === "counts").map(([k]) => k);
