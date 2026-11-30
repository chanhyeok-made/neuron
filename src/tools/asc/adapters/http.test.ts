import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ascHttp } from "./http";

/** 가짜 ASC: 길마다 답(상태·몸)을 정하고, 정하지 않은 GET 목록 길은 빈 목록 */
function fakeAsc(clip: { status: number; body: unknown }) {
  const dir = mkdtempSync(join(tmpdir(), "asc-"));
  const keyPath = join(dir, "key.p8");
  writeFileSync(keyPath, generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }));
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal("fetch", async (url: string) => {
    const path = new URL(url).pathname;
    if (path === "/v1/apps/A/appStoreVersions") return json(200, { data: [{ id: "V", type: "appStoreVersions", attributes: { versionString: "1.0", appStoreState: "PREPARE_FOR_SUBMISSION" } }] });
    if (path === "/v1/apps/A") return json(200, { data: { id: "A", type: "apps", attributes: { primaryLocale: "ko" } } });
    if (path === "/v1/appStoreVersions/V/build") return json(200, { data: null });
    if (path === "/v1/appStoreVersions/V/appClipDefaultExperience") return json(clip.status, clip.body);
    return json(200, { data: [] });
  });
  return ascHttp({ issuer: "i", keyId: "k", keyPath });
}

describe("ascHttp snapshot의 App Clip(F2)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("404는 App Clip 없음(null)", async () => {
    const s = await fakeAsc({ status: 404, body: { errors: [{ code: "NOT_FOUND", detail: "없음" }] } }).snapshot("A", "ios", "1.0", { appClip: true });
    expect(s?.appClip).toBeNull();
  });

  it("권한 실패(403)는 없음으로 바꾸지 않고 그대로 실패한다", async () => {
    const asc = fakeAsc({ status: 403, body: { errors: [{ code: "FORBIDDEN", detail: "권한 없음" }] } });
    await expect(asc.snapshot("A", "ios", "1.0", { appClip: true })).rejects.toThrow(/403 FORBIDDEN/);
  });

  it("있으면 문구 목록", async () => {
    const s = await fakeAsc({ status: 200, body: { data: { id: "E", type: "appClipDefaultExperiences" } } }).snapshot("A", "ios", "1.0", { appClip: true });
    expect(s?.appClip).toEqual({ locales: [] });
  });
});
