/** 색인: 에이전트가 늘 받는 줄. 첫 길(서버가 정한 me.first)·찾기·종류 거르기·표 */
import { Button } from "@astryxdesign/core/Button";
import { useEffect } from "react";
import { enc, get, type Me } from "../api";
import { Empty, Grid, Head, IdLink, say, useNarrow, useQuery } from "../ui";
import { FIRST } from "../words";

type Line = { id: string; kind: string; line?: string; rev: number; state?: string };
export type IndexData = { lines: Line[]; me: Me; kind?: string };
export async function loadIndex(kind?: string): Promise<IndexData> {
  // 첫 길의 체크는 색인을 열 때마다 새로 읽는다(그사이 에이전트가 항목을 올렸을 수 있다)
  const [ix, me] = await Promise.all([get<{ lines: Line[] }>("/v1/index"), get<Me>("/v1/me")]);
  return { lines: ix.lines, me, kind };
}

/**
 * 시작하기: 진행 막대 + "n / m" + 번호 줄. 구조는 21st 찾기에서 고른 체크리스트(29505 Welcome Checklist Card,
 * 29442 Onboarding Checklist)에서 가져오고, 모양은 Emer 토큰·brander 방향 v1로 지었다(코드는 받지 않았다: 그날 받기 한도가 찼다).
 * 다음에 할 줄(아직인 첫 줄)만 하는 길을 굵게 보인다
 */
function FirstPath({ me, folded }: { me: Me; folded: boolean }) {
  const steps = me.first, done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done)?.id;
  const count = `${done} / ${steps.length}`;
  const bar = (
    <div className="first-bar" role="progressbar" aria-label="시작하기 진행" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-valuetext={`${steps.length}개 가운데 ${done}개 했어요`}>
      <span style={{ inlineSize: `${(done / steps.length) * 100}%` }} />
    </div>
  );
  const list = (
    <ol className="first" aria-label="시작하기">
      {steps.map((s, i) => {
        const f = FIRST[s.id] || { name: s.id, how: "" };
        // 하는 길은 서버가 그 일을 허락했을 때만 그린다(사람 초대·에이전트 잇기는 me.give)
        const can = f.href && !s.done && me.give.length;
        const cls = s.done ? "done" : s.id === next ? "now" : undefined;
        return (
          <li key={s.id} className={cls}>
            <span className="mark" aria-hidden="true">{s.done ? "✓" : i + 1}</span>
            <div>
              <b>{f.name}<span className="sr">{s.done ? " (했어요)" : " (아직)"}</span></b>
              <p>{f.how}</p>
              {can ? <a className="go-link" href={f.href}>{f.go}</a> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
  // 폰에서는 한 줄 요약으로 접어 표 아래에 둔다(찾기와 표가 첫 화면에 오게)
  if (folded) return <details className="first-path folded"><summary>시작하기 <span className="first-n">{count}</span></summary>{bar}{list}</details>;
  return (
    <section className="first-path" aria-labelledby="first-h">
      <div className="first-top">
        <h2 id="first-h">시작하기</h2>
        <span className="first-n">{count} 했어요</span>
      </div>
      {bar}
      {list}
    </section>
  );
}

export function IndexView({ data }: { data: IndexData }) {
  const { lines: all, me, kind } = data;
  // 찾는 말은 머리줄의 찾기 칸 하나에서 온다
  const q = useQuery(), narrow = useNarrow();
  const first = me.first.some((s) => !s.done) ? <FirstPath me={me} folded={narrow} /> : null;
  const kinds = [...new Set(all.map((l) => l.kind))].sort();
  const lines = kind ? all.filter((l) => l.kind === kind) : all;
  const needle = q.trim().toLowerCase();
  const shown = needle ? lines.filter((l) => (l.id + " " + (l.line || "")).toLowerCase().includes(needle)) : lines;
  useEffect(() => say(shown.length + "줄 보임"), [shown.length]);
  const chip = (label: string, n: number, href: string, on: boolean) => (
    <a key={href} href={href} className="chip" aria-current={on ? "true" : undefined}>{label}<span className="n">{n}</span></a>
  );
  return (
    <>
      <Head title="색인" sub="에이전트가 늘 받는 줄이에요. 줄을 누르면 본문과 관계를 봐요."
        actions={me.propose ? <Button label="더하기" variant="secondary" href={"#/new" + (kind ? "/" + enc(kind) : "")} /> : null} />
      {narrow ? null : first}
      {all.length ? (
        <div className="tools">
          <nav className="filters" aria-label="종류">
            {chip("모두", all.length, "#/index", !kind)}
            {kinds.map((k) => chip(k, all.filter((l) => l.kind === k).length, "#/index/" + enc(k), k === kind))}
          </nav>
        </div>
      ) : null}
      {shown.length ? (
        <Grid caption="색인" rows={shown} rowKey={(l) => l.id} cols={[
          { name: "id", key: true, get: (l) => <IdLink id={l.id} /> },
          { name: "종류", get: (l) => <span className="kind">{l.kind}</span> },
          { name: "한 줄", get: (l) => l.line },
          { name: "판", num: true, get: (l) => l.rev },
          ...(lines.some((l) => l.state) ? [{ name: "상태", get: (l: Line) => l.state }] : []),
        ]} phone={(l) => (
          <>
            <a className="lead mono" href={"#/item/" + enc(l.id)}>{l.id}</a>
            {l.line ? <span>{l.line}</span> : null}
            <small>판 {l.rev}{l.state ? " · " + l.state : ""}</small>
          </>
        )} />
      ) : all.length
        ? <Empty title="맞는 줄이 없어요" why="찾는 말이나 종류를 바꿔 보세요." />
        : <Empty title="아직 항목이 없어요" why="시작하기를 마치면 원칙·규칙·메모리가 여기에 줄로 보여요." />}
      {narrow ? first : null}
    </>
  );
}
