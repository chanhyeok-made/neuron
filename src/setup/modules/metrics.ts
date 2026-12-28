/**
 * 규칙 효과 재기: 보내는 일은 src/metrics가 하고, 이 모듈은 보낼 곳(재기 싱크)을 클라우드 환경에서 열게 하고 옛 칸을 지우라고 알린다.
 * 넣기 키는 코드에 있어(공개해도 되는 ingest 키, 조직 값 metrics, metrics/domain/wire METRIC_SINK) 저장소 비밀이 필요 없다.
 * 교정 묻기 훅은 없앴다(2026-11-05: 돌아보기는 일하는 중이 아니라 나중에 몰아서). 예전 판이 깐 훅 파일은 지운다.
 * @intent rule:neuron.checks-guard@1 rule:neuron.context-size@1 principle:code.api-compat@3
 */
import { METRIC_SINK } from "../../metrics/domain/wire";
import { type NeuronConfig, metricsOf } from "../domain/config";
import type { NeuronModule } from "../domain/module";
import { PLACE_DIR } from "../../contracts/place";

export const CORRECTION_FILE = `${PLACE_DIR}/metrics/correction.mjs`;

export const metricsModule: NeuronModule = {
  id: "metrics",
  enabled: (c: NeuronConfig) => !!c.metrics,
  problems: () => [],
  wants: () => ({ secrets: [] }),
  // 조직 값에 재기 싱크(보낼 곳)가 없으면 재기를 켠 선언은 문에서 멈춘다(setup/modules/org orgGaps): 열 주소가 없다
  requires: () => (METRIC_SINK.host ? [{ feature: "측정", kind: "host", host: new URL(METRIC_SINK.host).host, places: ["cloud"] }] : []),
  contribute(c) {
    // 옛 칸은 막지 않는다(이식한 저장소의 check가 새 판을 받자마자 붉어지지 않게): 켬으로 읽고, 지우라고만 알린다
    const needs = metricsOf(c)!.legacy ? [{ by: "metrics", who: "agent" as const, say: "선언의 `metrics.posthog`는 0.301.0부터 쓰지 않아요(재기는 조직 값의 재기 싱크로만 가요): `metrics: {}`로 바꿔요" }] : [];
    return {
      needs,
      edits: [{ path: CORRECTION_FILE, by: "metrics", what: "예전 교정 묻기 훅(없앰)", remove: true, next: () => "" }],
    };
  },
};
