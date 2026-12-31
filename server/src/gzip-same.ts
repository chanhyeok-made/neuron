/**
 * 같은 글은 한 번만 압축한다: 큰 답을 여럿이 잇달아 읽으면 부름마다 같은 글을 처음부터 압축했다(제보함 4,402줄 4.6MB의 op=read 하나에서
 * CPU 72ms 가운데 53ms가 압축이라, 몰림 11번이 서로를 밀어 모두 1초를 넘었다. 운영 2026-12-30 17:54Z).
 * 사본은 답의 글 자체로 찾는다: 볼 수 있는 범위·판은 앞에서 이미 정해졌고, 글자 하나만 달라도 새로 압축하니 옛 답이나 남의 답이 나갈 수 없다
 * @intent principle:code.only-changed@1
 */
import { gzip } from "node:zlib";
import { promisify } from "node:util";

/** 이보다 짧은 글은 담지 않는다(글자 수): 압축이 싸다 */
const KEEP_MIN = 65_536;
/** 담아 두는 글자 수의 위: 넘으면 가장 오래 안 쓴 것부터 버린다. 이보다 큰 글은 담지 않는다 */
const KEEP_CHARS = 12_000_000;

/** pack은 바꿔 끼울 수 있다(시험이 압축 수를 센다) */
export function gzipSame(pack: (text: string) => Promise<Buffer> = promisify<string, Buffer>(gzip), maxChars = KEEP_CHARS) {
  const kept = new Map<string, Promise<Buffer>>();
  let chars = 0;
  const drop = (text: string) => { if (kept.delete(text)) chars -= text.length; };
  return (text: string): Promise<Buffer> => {
    if (text.length < KEEP_MIN || text.length > maxChars) return pack(text);
    const p = kept.get(text) ?? pack(text);
    drop(text);
    kept.set(text, p);
    chars += text.length;
    for (const k of kept.keys()) { if (chars <= maxChars) break; drop(k); }
    p.catch(() => { if (kept.get(text) === p) drop(text); });
    return p;
  };
}
