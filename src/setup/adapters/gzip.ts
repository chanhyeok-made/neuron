/** 글을 gzip해 base64로(클라우드 설정 스크립트의 씨앗을 줄이는 데 쓴다, 같은 글은 늘 같은 결과) */
import { gzipSync } from "node:zlib";

export const gzip64 = (text: string): string => gzipSync(Buffer.from(text, "utf8"), { level: 9 }).toString("base64");
