/**
 * 시험용 가짜 조립: 우리 층(src/our)도 구현 예도 가져오지 않고 틀의 문(src/frame.ts)이 내는 계약만으로 짓는다.
 * "틀만으로 선다"의 증거: 다른 조립을 가진 쪽이 이 저장소의 코드를 고치지 않고 이 모양만 주면 틀이 선다(조정 전화 대화 db1ba94f22412fb1663d 차례 28)
 * 원천 종류는 "plain" 하나(바깥 없음), 전화기·키 받는 곳·재기의 환경 변수 이름은 FAKE_로 시작해 우리 구현의 이름과 섞이지 않는다
 * @intent rule:dna.abstract-first@1 principle:code.ports-adapters@1
 */
import type { Assembly } from "../frame";

/** 부르면 안 되는 구현: 틀이 이 시험의 명령에서 부르면 이름을 대고 멈춘다 */
const never = (what: string) => (): never => {
  throw new Error(`가짜 조립의 ${what}를 불렀어요`);
};

export const FAKE_PHONE_ENV = { url: "FAKE_URL", number: "FAKE_NUMBER", key: "FAKE_KEY", phone: "FAKE_PHONE", conv: "FAKE_CONV", assertionUrl: "FAKE_ASSERTION_URL", assertionKey: "FAKE_ASSERTION_KEY" } as const;

export const FAKE_ASSEMBLY: Assembly = {
  sources: {
    default: "plain",
    trusted: [],
    kinds: {
      plain: {
        kind: {
          label: "plain",
          resolve: (d) => ({ ok: true, source: { ...d, kind: "plain", origin: String(d.origin ?? "/plain") } }),
          originEnvOf: () => null,
          trustProblems: () => [],
          box: (home) => ({ ref: home.proposals, keyRef: home.proposals, part: true }),
        },
        wire: { label: "plain" } as never,
        probe: { label: "plain" } as never,
        adapter: never("원천 어댑터"),
        admin: never("세우기 어댑터"),
        store: never("프로젝트 DB"),
        proposals: never("제안함"),
      },
    },
  },
  metrics: {
    wire: { bodiesOf: () => [], requestOf: never("재기 요청"), batchMax: 1, env: { key: "FAKE_METRIC_KEY", host: "FAKE_METRIC_HOST", queryKey: "FAKE_METRIC_QUERY" }, uses: [] },
    query: never("재기 묻기"),
    queryKeySay: "가짜 읽기 키",
  },
  phone: {
    env: FAKE_PHONE_ENV,
    open: (env) => {
      const { assertionUrl: _u, assertionKey: _k, ...line } = FAKE_PHONE_ENV;
      const missing = Object.values(line).filter((n) => !env[n]);
      return missing.length ? { ok: false, missing: `없는 환경 변수 ${missing.join("·")}` } : never("전화기")();
    },
  },
  harnesses: { probes: [], scripts: [], agents: {} as Assembly["harnesses"]["agents"] },
  openWork: { tool: "fake-open-work", guide: null },
  keySink: { env: "FAKE_KEY_SINK" },
};

/** 가짜 입구가 줄 조직 기본값(값을 주지 않은 설치의 조직): 모양은 docs/new-org.md */
export const FAKE_ORG = {
  name: "acme",
  registry: { scope: "@acme", url: "https://npm.acme.test/dna/", downloadHost: "dl.acme.test", tokenEnv: "ACME_NPM_TOKEN", readVault: "acme-npm-read" },
  repo: "acme-corp/acme-dna",
  app: { name: "acme-dna-update", id: "777", actor: 4242, keyVault: "acme-app-key", environment: "acme-app" },
  people: { approver: "영희", coordinator: "acme-coord" },
  phone: { owner: "aaaaaaaaaaaaaaaa", receiversKeyVault: "acme-receivers", receiversKeySecret: "ACME_RECEIVERS_KEY", services: {} },
  metrics: { host: "https://metrics.acme.test", key: "acme-ingest" },
  home: {
    meta: { doc: "acme-meta" },
    principles: [{ topic: "principles-data", doc: "acme-data" }],
    proposals: "acme-proposals", calendar: "acme-calendar", space: "acme-space", feedback: "acme-feedback", products: "acme-products", projects: "acme-projects",
  },
};
