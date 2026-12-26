/**
 * 조각 gzip: 큰 JSON 배열 글을 조각마다 따로 압축해 두고, 한 gzip(멤버 하나)으로 잇는다. 바뀐 조각만 다시 압축한다.
 * 조각마다 raw deflate를 동기 맞춤(Z_SYNC_FLUSH)으로 끝내면 끝 블록 표시가 없어 그대로 이어 붙일 수 있고, 끝에 Z_FINISH 조각을 단다(pigz와 같은 방법).
 * 조각은 앞 조각을 사전으로 쓰지 않아 몸이 조금 커지지만, 받는 쪽은 보통 gzip 하나로 읽는다(여러 멤버를 못 읽는 받는 쪽도 된다).
 * 세기 6: 바깥 전송 값이 압축 CPU보다 훨씬 크다(같은 목록이 1일 때 3.45MB, 6이면 2.76MB, 통째로 0.2초. 바뀐 조각만 다시 압축한다. 2026-12-26).
 * 까닭: GET /v1/items 몸은 10MB라 항목을 쓸 때마다 통째로 다시 압축하면, 세션이 함께 뜨며 쓰고 읽는 때에 압축이 CPU를 먹어 같은 때의 다른 길까지
 * 1초를 넘었다(운영 2026-12-16 00:00Z 묶음: items·links·PUT memory 모두 머리 1~3초)
 */
import { constants, crc32, deflateRaw } from "node:zlib";
import { promisify } from "node:util";

const deflateRawAsync = promisify(deflateRaw);
/** 조각: key가 같으면 text도 같다(부르는 쪽이 약속한다). 압축 사본은 key로 찾는다 */
export type Part = { readonly key: string; readonly text: string };
type Packed = { z: Buffer; crcText: string };

/** 압축 사본을 남길 짓기 수 */
const KEEP_BUILDS = 16;
const HEADER = Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff]);

/** deflate는 바꿔 끼울 수 있다(시험이 압축 수를 센다) */
export function gzipParts(deflate: (text: string, finish: boolean) => Promise<Buffer> = (text, finish) =>
  deflateRawAsync(text, { level: 6, finishFlush: finish ? constants.Z_FINISH : constants.Z_SYNC_FLUSH })) {
  /** 압축 사본은 최근 KEEP_BUILDS번의 짓기에서 쓴 것만 둔다: 조직·종류 묶음마다 짓기가 섞여 오니(전체와 문서 종류만 등) 한 번만 두면 서로 밀어낸다 */
  const packed = new Map<string, { p: Promise<Packed>; at: number }>();
  let builds = 0;
  const pack = (key: string, text: string, finish: boolean) => {
    const k = `${finish ? "F" : "S"}${key}`;
    const hit = packed.get(k);
    if (hit) { hit.at = builds; return hit.p; }
    const p = deflate(text, finish).then((z) => ({ z, crcText: text }));
    p.catch(() => { if (packed.get(k)?.p === p) packed.delete(k); });
    packed.set(k, { p, at: builds });
    return p;
  };
  return {
    /** head + parts(쉼표로 이음) + tail의 gzip. 빈 조각은 건너뛴다 */
    async gzip(head: string, parts: readonly Part[], tail: string): Promise<Buffer> {
      builds++;
      for (const [k, v] of packed) if (builds - v.at > KEEP_BUILDS) packed.delete(k);
      const all: { key: string; text: string }[] = [{ key: `h${head}`, text: head }];
      let first = true;
      for (const p of parts) {
        if (!p.text) continue;
        all.push(first ? { key: `p${p.key}`, text: p.text } : { key: `c${p.key}`, text: `,${p.text}` });
        first = false;
      }
      const out = await Promise.all([...all.map((a) => pack(a.key, a.text, false)), pack(`t${tail}`, tail, true)]);
      let crc = 0, size = 0;
      for (const o of out) { crc = crc32(o.crcText, crc); size += Buffer.byteLength(o.crcText); }
      const trailer = Buffer.alloc(8);
      trailer.writeUInt32LE(crc >>> 0, 0);
      trailer.writeUInt32LE(size >>> 0, 4);
      return Buffer.concat([HEADER, ...out.map((o) => o.z), trailer]);
    },
    size: () => packed.size,
  };
}
