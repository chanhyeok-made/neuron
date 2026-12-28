/**
 * 경로 글롭(순수, 한 곳): Claude 규칙 파일의 paths와 같은 문법만(**, *, ?, {a,b}). 계약 경로·맡는 길·경로 규칙이 모두 이 판정을 쓴다.
 * core 꾸러미(dna-core)로 나가서 다른 저장소의 도구도 같은 판정을 가져다 쓴다(principle:code.one-implementation, 2026-11-14)
 * @intent rule:neuron.checks-guard@1 principle:code.one-implementation@1
 */

/** 글롭 → 정규식. **는 폴더를 건너고(0개도), *·?는 한 마디 안에서만 */
export function globRegex(glob: string): RegExp {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i]!;
    if (ch === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") { i++; out += "(?:.*/)?"; } else out += ".*";
    } else if (ch === "*") out += "[^/]*";
    else if (ch === "?") out += "[^/]";
    else if (ch === "{") { const end = glob.indexOf("}", i); if (end < 0) { out += "\\{"; continue; } out += `(?:${glob.slice(i + 1, end).split(",").map((s) => s.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*")).join("|")})`; i = end; }
    else out += ch.replace(/[.+^$()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

/** 이 파일이 글롭에 맞나(폴더 글롭 "a/b"는 그 아래 파일도 맞는다). globHits와 같은 판정 */
export function globMatches(glob: string): (file: string) => boolean {
  const g = glob.replace(/^\.\//, "").replace(/\/$/, "");
  const re = globRegex(g);
  const under = /[*?{]/.test(g) ? null : `${g}/`;
  return (f) => re.test(f) || (under !== null && f.startsWith(under));
}

/** 이 글롭에 맞는 파일이 있나(폴더 글롭 "a/b"는 그 아래 파일도 맞는다) */
export function globHits(glob: string, files: readonly string[]): boolean {
  return files.some(globMatches(glob));
}
