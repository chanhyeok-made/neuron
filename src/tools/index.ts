/**
 * 플랫폼 도구 목록(값만). 도구는 일을 하는 명령이고(세우기처럼 저장소 설정을 만들지 않는다) 세우기도, 다른 도구도 가져오지 않는다.
 * 도구 하나는 tools/<id>/에 같은 층(domain 순수 판단 · ports · use-cases · adapters)으로 두고 index.ts에서 spec과 run(포트, 설정)을 낸다.
 * 어댑터는 조립 지점(app.ts)이 붙인다
 */
import type { ToolSpec } from "../contracts/tool";
import { ascSpec } from "./asc";

export const TOOLS: readonly ToolSpec[] = [ascSpec];
