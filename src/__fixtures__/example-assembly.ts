/**
 * 시험 조립(공개 트리의 시험 받침): 공개 트리에 있는 구현 예를 모두 끼우고 중립 조직 값(example-org.json)을 기본값으로 둔다.
 * 틀의 시험은 이 조립으로 돈다(vitest 설정의 test-setup.ts): 우리 층(src/our)이 빠진 공개 트리에서도 같은 시험이 선다.
 * 구현 예를 잇는 조각(재기·전화기·하네스)은 보기 문의 조립(src/example/assembly.ts)과 같은 것을 쓰고, 원천 표(구현 예 원천 종류를 모두 끼우고 기본 ikie)와 열린 일만 시험용이다.
 * 고른 값이 아니다: 우리 조직의 조립(src/our/assembly.ts)은 따로 고르고, 이 파일을 가져오지 않는다. 구현 예 없이 서는지는 fake-assembly.ts가 본다
 * @intent principle:meta.layers@4 rule:dna.abstract-first@1
 */
import { type Assembly, defineConfigWith, FILE_SOURCE, type InstalledSource, type InstalledSources, setupSourceLookups, sourceProposals, SQL_SOURCE } from "../frame";
import { AGENTS, HARNESS_PROBES, HARNESS_SCRIPTS, METRICS, PHONE } from "../example/assembly";
import { httpDocSource, httpProposals } from "../setup/adapters/ikie-http";
import { httpIkieApi, ikieAdmin, IKIE_KEY_BODIES } from "../setup/adapters/ikie-setup";
import { ikieSource } from "../setup/adapters/ikie-source";
import { IKIE_WORKLOG } from "../setup/adapters/ikie-worklog";
import { NOTION_SOURCE } from "../setup/adapters/notion-source";
import { SEAT_KEY_SINK } from "../setup/adapters/seat-key-sink";
import { IKIE_KEY_PROBE } from "../source/adapters/ikie-key";
import { IKIE_KIND, IKIE_ORIGIN } from "../source/adapters/ikie-kind";
import { IKIE_WIRE } from "../source/adapters/ikie-wire";

export { AGENTS, HARNESS_PROBES, HARNESS_SCRIPTS } from "../example/assembly";

/** 원천 종류 ikie의 칸 한 줄 */
export const IKIE_SOURCE: InstalledSource = {
  kind: IKIE_KIND, wire: IKIE_WIRE, probe: IKIE_KEY_PROBE,
  adapter: (c, at) => httpDocSource(c, at.origin, at.key),
  admin: (at) => ikieAdmin(httpIkieApi(at.origin, at.key)),
  store: (at, home, read) => ikieSource({ home }, httpIkieApi(at.origin, at.key), read),
  proposals: (at, box, source) => (box.part ? sourceProposals(source) : httpProposals(at.origin, at.key)),
  keyBodies: IKIE_KEY_BODIES,
  worklog: IKIE_WORKLOG,
};

export const EXAMPLE_SOURCES: InstalledSources = {
  default: "ikie",
  trusted: [IKIE_ORIGIN],
  kinds: {
    ikie: IKIE_SOURCE,
    file: FILE_SOURCE,
    sql: SQL_SOURCE,
    notion: NOTION_SOURCE,
  },
};

export const {
  SOURCE_KINDS, kindName, sourceKindOf, sourceWireOf, keyProbeOf, sourceOriginEnv, sourceOriginOf, proposalBoxOf, keyNameOf, setupKeyEnvOfKind, withFormerSetupKey, workToolOfKind,
  sourceAdapterOf, sourceAdminOf, sourceStoreOf, keyBodiesOf, proposalsOf, worklogToolOf,
} = setupSourceLookups(EXAMPLE_SOURCES);

export const EXAMPLE_OPEN_WORK = {
  tool: "open-work",
  guide: { title: "열린 일(open-work)", body: "- 일을 시작하거나 이어 하기 전에 open-work의 `read_me`로 내 열린 일을 읽어요." },
};

export const EXAMPLE_ASSEMBLY: Assembly = {
  sources: EXAMPLE_SOURCES,
  metrics: METRICS,
  phone: PHONE,
  harnesses: { probes: HARNESS_PROBES, scripts: HARNESS_SCRIPTS, agents: AGENTS },
  openWork: EXAMPLE_OPEN_WORK,
  keySink: SEAT_KEY_SINK,
};

/** 선언 파일의 문(시험 조립의 원천 표로 푼다): 우리 꾸러미의 defineConfig와 같은 모양 */
export const defineConfig = defineConfigWith({ sources: EXAMPLE_SOURCES });
