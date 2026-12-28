/**
 * App 열쇠를 읽는 일은 모두 App 환경(기본 가지만)을 선언한다: 판정(쓰는 저장소의 워크플로에 대 보는 것은 그 저장소의 시험)
 * @intent principle:meta.check-over-memory@2
 */
import { describe, expect, it } from "vitest";
import { jobsReadingAppKeyOutsideEnvironment } from "./app-environment";

describe("App 열쇠는 App 환경에서만", () => {
  it("판정: 환경 없이 열쇠를 읽는 일만 잡는다(주석은 보지 않는다)", () => {
    const yml = ["jobs:", "  a:", "    environment: neuron-app", "    steps:", "      - with: { k: ${{ secrets.NEURON_APP_KEY }} }", "  b:", "    steps:", "      # secrets.NEURON_APP_KEY", "  c:", "    steps:", "          private-key: ${{ secrets.NEURON_APP_KEY }}", ""].join("\n");
    expect(jobsReadingAppKeyOutsideEnvironment(yml)).toEqual(["c"]);
  });
});
