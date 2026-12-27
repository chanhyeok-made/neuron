/** AscPort를 App Store Connect REST API로(fetch, ES256 JWT는 node:crypto). 키는 조립 지점이 넘기고 여기서 환경 변수를 읽지 않는다. 키·토큰은 찍지 않는다 */
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { type Build, PLATFORMS, type Platform, RELEASED, type Snapshot, type VersionLocale } from "../domain/model";
import type { AscPort } from "../ports";

export type AscKey = { issuer: string; keyId: string; keyPath: string };
type Res = { id: string; type: string; attributes?: Record<string, any>; relationships?: Record<string, { data?: { id: string } | { id: string }[] | null }> };
type Doc = { data: Res | Res[] | null; included?: Res[] };

const BASE = "https://api.appstoreconnect.apple.com";
const b64 = (x: Buffer | string) => Buffer.from(x).toString("base64url");

/** ASC가 4xx·5xx로 답한 실패: 부르는 쪽이 "없음"(404)과 다른 실패를 status로 가른다(글을 맞대지 않는다) */
export class AscHttpError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; this.name = "AscHttpError"; }
}

export function ascHttp(key: AscKey): AscPort {
  const pem = createPrivateKey(readFileSync(key.keyPath, "utf8"));
  let tok = { t: "", exp: 0 };
  function token() {
    const now = Math.floor(Date.now() / 1000);
    if (now < tok.exp - 60) return tok.t;
    const head = b64(JSON.stringify({ alg: "ES256", kid: key.keyId, typ: "JWT" }));
    const body = b64(JSON.stringify({ iss: key.issuer, iat: now, exp: now + 1100, aud: "appstoreconnect-v1" }));
    const sig = b64(sign("sha256", Buffer.from(`${head}.${body}`), { key: pem, dsaEncoding: "ieee-p1363" }));
    tok = { t: `${head}.${body}.${sig}`, exp: now + 1100 };
    return tok.t;
  }
  async function call(method: string, path: string, body?: unknown, query?: Record<string, string>): Promise<Doc> {
    const url = `${BASE}${path}${query ? `?${new URLSearchParams(query)}` : ""}`;
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(url, { method, headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000) });
      // Apple 쪽 5xx는 잠깐 뒤 다시(POST는 두 번 만들 수 있어 다시 하지 않는다)
      if (r.status >= 500 && method !== "POST" && attempt < 4) { await new Promise((ok) => setTimeout(ok, 4000 * (attempt + 1))); continue; }
      const text = await r.text();
      if (r.status >= 400) {
        let msg = text.slice(0, 300);
        try { msg = (JSON.parse(text).errors ?? []).map((e: { code?: string; detail?: string }) => `${e.code}: ${e.detail}`).join("; "); } catch {}
        throw new AscHttpError(`${method} ${path} → ${r.status} ${msg}`, r.status);
      }
      return text ? (JSON.parse(text) as Doc) : { data: null };
    }
  }
  const get = (path: string, query?: Record<string, string>) => call("GET", path, undefined, query);
  const list = async (path: string, query?: Record<string, string>) => ((await get(path, { limit: "200", ...query })).data as Res[]) ?? [];
  const rel = (r: Res, name: string) => r.relationships?.[name]?.data;

  async function buildOf(id: string): Promise<Build> {
    const d = await get(`/v1/builds/${id}`, { include: "preReleaseVersion" });
    const b = d.data as Res;
    const pre = d.included?.find((x) => x.type === "preReleaseVersions");
    return { id: b.id, number: b.attributes!.version, marketing: pre?.attributes?.version ?? null, state: b.attributes!.processingState, expired: !!b.attributes!.expired };
  }

  return {
    async snapshot(app, platform: Platform, version, opts) {
      const P = PLATFORMS[platform];
      const all = await list(`/v1/apps/${app}/appStoreVersions`, { "filter[platform]": P });
      const v = all.find((x) => x.attributes!.versionString === version);
      if (!v) return null;
      const appRes = (await get(`/v1/apps/${app}`)).data as Res;
      const attached = (await get(`/v1/appStoreVersions/${v.id}/build`)).data as Res | null;
      const locales: VersionLocale[] = [];
      for (const l of await list(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`, { limit: "50" })) {
        const sets: Record<string, { file: string; state: string; errors: string[] }[]> = {};
        for (const s of await list(`/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets`, { limit: "50" })) {
          sets[s.attributes!.screenshotDisplayType] = (await list(`/v1/appScreenshotSets/${s.id}/appScreenshots`, { limit: "50" })).map((x) => {
            const st = x.attributes!.assetDeliveryState ?? {};
            return { file: x.attributes!.fileName, state: st.state ?? "UNKNOWN", errors: (st.errors ?? []).map((e: { description?: string; code?: string }) => e.description ?? e.code ?? "") };
          });
        }
        const a = l.attributes!;
        locales.push({ locale: a.locale, description: a.description ?? "", keywords: a.keywords ?? "", whatsNew: a.whatsNew ?? "", supportUrl: a.supportUrl ?? "", sets });
      }
      const infos = await list(`/v1/apps/${app}/appInfos`);
      const info = infos.find((i) => !["READY_FOR_SALE", "READY_FOR_DISTRIBUTION"].includes(i.attributes!.appStoreState ?? i.attributes!.state)) ?? infos[0];
      const infoLocales = info ? (await list(`/v1/appInfos/${info.id}/appInfoLocalizations`)).map((x) => ({ locale: x.attributes!.locale, name: x.attributes!.name ?? "" })) : [];
      let appClip: Snapshot["appClip"];
      if (opts.appClip && platform === "ios") {
        // 없음(404)만 "App Clip 없음"으로 본다. 권한·서버 실패를 없음으로 바꾸면 검사가 틀린 판정(App Clip 없음)을 낸다(principle:data.fail-loudly)
        const exp = (await get(`/v1/appStoreVersions/${v.id}/appClipDefaultExperience`).catch((e) => { if (e instanceof AscHttpError && e.status === 404) return { data: null }; throw e; })).data as Res | null;
        appClip = exp ? { locales: (await list(`/v1/appClipDefaultExperiences/${exp.id}/appClipDefaultExperienceLocalizations`)).map((x) => x.attributes!.locale) } : null;
      }
      const submissions = [];
      for (const s of await list(`/v1/apps/${app}/reviewSubmissions`, { "filter[platform]": P, limit: "20" })) {
        const items = await list(`/v1/reviewSubmissions/${s.id}/items`, { limit: "50", include: "appStoreVersion" });
        submissions.push({ id: s.id, state: s.attributes!.state, versionIds: items.flatMap((i) => { const d = rel(i, "appStoreVersion"); return d && !Array.isArray(d) ? [d.id] : []; }) });
      }
      return {
        app: { id: app, primaryLocale: appRes.attributes!.primaryLocale },
        platform,
        version: { id: v.id, string: version, state: v.attributes!.appStoreState ?? v.attributes!.appVersionState, releaseType: v.attributes!.releaseType },
        released: all.some((x) => x.id !== v.id && (RELEASED as readonly string[]).includes(x.attributes!.appStoreState)),
        build: attached ? await buildOf(attached.id) : null,
        locales, info: { locales: infoLocales }, appClip, submissions,
      };
    },
    async findBuild(app, platform, number) {
      const b = await list("/v1/builds", { "filter[app]": app, "filter[version]": number, "filter[preReleaseVersion.platform]": PLATFORMS[platform], limit: "5" });
      return b[0] ? buildOf(b[0].id) : null;
    },
    async attachBuild(versionId, buildId) {
      await call("PATCH", `/v1/appStoreVersions/${versionId}/relationships/build`, { data: { type: "builds", id: buildId } });
    },
    async submit(app, platform, versionId) {
      const P = PLATFORMS[platform];
      const open = (await list(`/v1/apps/${app}/reviewSubmissions`, { "filter[platform]": P, "filter[state]": "READY_FOR_REVIEW" }))[0];
      const sub = open ?? ((await call("POST", "/v1/reviewSubmissions", { data: { type: "reviewSubmissions", attributes: { platform: P }, relationships: { app: { data: { type: "apps", id: app } } } } })).data as Res);
      const items = await list(`/v1/reviewSubmissions/${sub.id}/items`, { include: "appStoreVersion" });
      const has = items.some((i) => { const d = rel(i, "appStoreVersion"); return d && !Array.isArray(d) && d.id === versionId; });
      if (items.length && !has) throw new Error(`열린 제출 ${sub.id}에 다른 판이 들어 있어요: ASC에서 비우고 다시 해요`);
      if (!has) await call("POST", "/v1/reviewSubmissionItems", { data: { type: "reviewSubmissionItems", relationships: { reviewSubmission: { data: { type: "reviewSubmissions", id: sub.id } }, appStoreVersion: { data: { type: "appStoreVersions", id: versionId } } } } });
      await call("PATCH", `/v1/reviewSubmissions/${sub.id}`, { data: { type: "reviewSubmissions", id: sub.id, attributes: { submitted: true } } });
    },
    async cancelSubmission(id) {
      await call("PATCH", `/v1/reviewSubmissions/${id}`, { data: { type: "reviewSubmissions", id, attributes: { canceled: true } } });
    },
    async release(versionId) {
      await call("POST", "/v1/appStoreVersionReleaseRequests", { data: { type: "appStoreVersionReleaseRequests", relationships: { appStoreVersion: { data: { type: "appStoreVersions", id: versionId } } } } });
    },
  };
}
