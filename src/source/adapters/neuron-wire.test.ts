import { describe, expect, it } from "vitest";
import { neuronAnswerOf } from "./neuron-wire";

describe("neuron 원천 길의 답 읽기", () => {
  it("실패 답의 여러 줄 본문(배포 중 앞단의 502 HTML)은 오류 글에 한 줄로 접어 싣고, 원문은 text에 둔다", () => {
    const html = "<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n</body>\r\n</html>\r\n";
    const a = neuronAnswerOf(502, html);
    expect(a.error).toBe("HTTP 502: <html> <head><title>502 Bad Gateway</title></head> <body> <center><h1>502 Bad Gateway</h1></center> </body> </html>");
    expect(a.text).toBe(html);
  });
});
