/** 색인: 에이전트가 늘 받는 줄. 첫 길(서버가 정한 me.first)·찾기·종류 거르기·표 */
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useEffect, useState } from "react";
import { enc, get, type Me } from "../api";
import { Empty, Grid, Head, IdLink, Tag, say } from "../ui";
import { FIRST } from "../words";

type Line = { id: string; kind: string; line?: string; rev: number; state?: string };
export type IndexData = { lines: Line[]; me: Me; kind?: string };
export async function loadIndex(kind?: string): Promise<IndexData> {
  // 첫 길의 체크는 색인을 열 때마다 새로 읽는다(그사이 에이전트가 항목을 올렸을 수 있다)
  const [ix, me] = await Promise.all([get<{ lines: Line[] }>("/v1/index"), get<Me>("/v1/me")]);
  return { lines: ix.lines, me, kind };
}

function FirstPath({ me }: { me: Me }) {
  const steps = me.first, left = steps.filter((s) => !s.done).length;
  return (
    <section className="first-path" aria-labelledby="first-h">
      <h2 id="first-h">시작하기 · {steps.length - left}/{steps.length}</h2>
      <ol className="first" aria-label="시작하기">
        {steps.map((s) => {
          const f = FIRST[s.id] || { name: s.id, how: "" };
          // 하는 길은 서버가 그 일을 허락했을 때만 그린다(사람 초대·에이전트 잇기는 me.give)
          const can = f.href && !s.done && me.give.length;
          return (
            <li key={s.id} className={s.done ? "done" : undefined}>
              <span className="mark" aria-hidden="true">{s.done ? "✓" : ""}</span>
              <div>
                <b>{f.name}<span className="sr">{s.done ? " (했어요)" : " (아직)"}</span></b>
                <p>{f.how}</p>
                {can ? <a className="go-link" href={f.href}>{f.go} ›</a> : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function IndexView({ data }: { data: IndexData }) {
  const { lines: all, me, kind } = data;
  const [q, setQ] = useState("");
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
      {me.first.some((s) => !s.done) ? <FirstPath me={me} /> : null}
      {all.length ? (
        <div className="tools">
          <div className="find"><TextInput type="search" label="찾기" isLabelHidden value={q} onChange={setQ} placeholder="id나 한 줄로 찾기" startIcon="search" autoComplete="off" width="100%" /></div>
          <nav className="filters" aria-label="종류">
            {chip("모두", all.length, "#/index", !kind)}
            {kinds.map((k) => chip(k, all.filter((l) => l.kind === k).length, "#/index/" + enc(k), k === kind))}
          </nav>
        </div>
      ) : null}
      {shown.length ? (
        <Grid caption="색인" rows={shown} rowKey={(l) => l.id} cols={[
          { name: "id", key: true, get: (l) => <IdLink id={l.id} /> },
          { name: "종류", get: (l) => <Tag label={l.kind} /> },
          { name: "한 줄", get: (l) => l.line },
          { name: "판", num: true, get: (l) => l.rev },
          ...(lines.some((l) => l.state) ? [{ name: "상태", get: (l: Line) => l.state }] : []),
        ]} />
      ) : all.length
        ? <Empty title="맞는 줄이 없어요" why="찾는 말이나 종류를 바꿔 보세요." figure="query" />
        : <Empty title="아직 항목이 없어요" why="위의 시작하기를 마치면 원칙·규칙·메모리가 여기에 줄로 보여요." figure="drawer" />}
    </>
  );
}
