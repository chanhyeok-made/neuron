/** 항목 하나(본문·관계)와 고치기·더하기 제안 칸. 바로 쓰지 않고 제안을 낸다(받을지는 서버의 정책이 정한다) */
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState, type FormEvent } from "react";
import { call, enc, get, type Me } from "../api";
import { H2, Head, Mono, Raw, Tag, Val, useNarrow, useQuery } from "../ui";

type Item = { id: string; kind: string; line?: string; rev: number; scope?: string; body?: Record<string, unknown> };
type Link = { from: string; to: string; name: string; rev?: number | null };
type Line = { id: string; kind: string; line?: string };
export type ItemData = { it: Item; out: Link[]; inn: Link[]; lines: Line[] };
export async function loadItem(id: string): Promise<ItemData> {
  const [g, out, all, ix] = await Promise.all([get<{ item: Item }>("/v1/items/" + enc(id)), get<{ links: Link[] }>("/v1/links/" + enc(id)), get<{ links: Link[] }>("/v1/links"), get<{ lines: Line[] }>("/v1/index")]);
  return { it: g.item, out: out.links, inn: all.links.filter((l) => l.to === id), lines: ix.lines };
}

/** 넓은 화면에서 줄을 열면: 왼쪽에 같은 종류의 색인 줄(연 줄은 선택 면), 오른쪽에 상세(brander 방향 v1) */
function Lines({ lines, open }: { lines: Line[]; open: Item }) {
  const q = useQuery().trim().toLowerCase();
  const shown = lines.filter((l) => l.kind === open.kind && (!q || (l.id + " " + (l.line || "")).toLowerCase().includes(q)));
  return (
    <nav className="lines" aria-label={open.kind + " 줄"}>
      <a className="lines-head" href={"#/index/" + enc(open.kind)}>{open.kind} {shown.length}</a>
      <ul>
        {shown.map((l) => (
          <li key={l.id}><a href={"#/item/" + enc(l.id)} aria-current={l.id === open.id ? "page" : undefined}>
            <span className="mono">{l.id}</span>{l.line ? <span className="line">{l.line}</span> : null}
          </a></li>
        ))}
      </ul>
    </nav>
  );
}

function Rel({ rows, other }: { rows: Link[]; other: (l: Link) => string }) {
  return (
    <ul className="rel">
      {rows.map((l, i) => (
        <li key={i}><a className="row" href={"#/item/" + enc(other(l))}>
          <Tag label={l.name} /><span className="mono id">{other(l)}</span>
          {l.rev === null || l.rev === undefined ? null : <Tag label={"판 " + l.rev} />}
        </a></li>
      ))}
    </ul>
  );
}

function Retire({ id }: { id: string }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const go = async () => {
    setBusy(true); setErr("");
    try { const r = await call("POST", "/v1/proposals", { action: "retire", id, origin: { kind: "hand" } }); location.hash = "#/proposal/" + enc(r.id); }
    catch (x) { setBusy(false); setErr((x as Error).message); }
  };
  return <>{err ? <p className="bad" role="alert">{err}</p> : null}<Button label="버리기 제안" variant="ghost" isLoading={busy} onClick={go} /></>;
}

export function ItemView({ data, me }: { data: ItemData; me: Me }) {
  const { it, out, inn, lines } = data, narrow = useNarrow();
  // 나가는 관계와 같은 값(같은 이름, 값이 모두 그 관계의 끝)은 관계에만 그린다
  const sameAsLinks = (k: string, v: unknown) => Array.isArray(v) && v.length > 0 && v.every((x) => out.some((l) => l.name === k && l.to === x));
  const fields = Object.entries(it.body || {}).filter(([k, v]) => !sameAsLinks(k, v));
  const detail = (
    <>
      <Head title={it.line || it.id} crumbs={[["색인", "#/index"], [it.kind, "#/index/" + enc(it.kind)]]}
        meta={<><Mono>{it.id}</Mono><Tag label={it.kind} /><span className="muted">판 {it.rev}{it.scope ? " · 범위 " + it.scope : ""}</span></>}
        actions={me.propose ? <><Button label="고치기" variant="secondary" href={"#/edit/" + enc(it.id)} />{it.body && it.body.state === "retired" ? null : <Retire id={it.id} />}</> : null} />
      <div className="two">
        <section className="col-main">
          <H2 n={fields.length} counted={false}>본문</H2>
          {fields.length ? <dl className="kv">{fields.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><Val v={v} /></dd></div>)}</dl> : null}
        </section>
        <aside className="col-side">
          <H2 n={out.length}>나가는 관계</H2>
          {out.length ? <Rel rows={out} other={(l) => l.to} /> : null}
          <H2 n={inn.length}>들어오는 관계</H2>
          {inn.length ? <Rel rows={inn} other={(l) => l.from} /> : null}
        </aside>
      </div>
      <Raw v={it} />
    </>
  );
  if (narrow) return detail;
  return <div className="split"><Lines lines={lines} open={it} /><div className="detail">{detail}</div></div>;
}

// 칸 고치기: 글 칸은 글 그대로, 글이 아닌 칸(목록·묶음·수)은 JSON으로. 칸 이름도 고치고 더한다
type Field = { n: number; k: string; v: string; json: boolean };
function readFields(rows: Field[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const r of rows) {
    const k = r.k.trim();
    if (!k) continue;
    if (k in out) throw new Error("칸 이름이 겹쳐요: " + k);
    if (r.json) { try { out[k] = JSON.parse(r.v); } catch { throw new Error(k + " 칸은 JSON이어야 해요"); } }
    else out[k] = r.v;
  }
  return out;
}

export type FormData = { action: "add" | "edit"; id?: string; kind: string; line: string; body: Record<string, unknown>; rev?: number };
export async function loadEdit(id: string): Promise<FormData> {
  const { item: it } = await get<{ item: Item }>("/v1/items/" + enc(id));
  return { action: "edit", id: it.id, kind: it.kind, line: it.line || "", body: it.body || {}, rev: it.rev };
}

export function ItemForm({ data }: { data: FormData }) {
  const adding = data.action === "add";
  const [kind, setKind] = useState(data.kind), [id, setId] = useState(""), [line, setLine] = useState(data.line);
  const [seq, setSeq] = useState(0);
  const [rows, setRows] = useState<Field[]>(() => Object.entries(data.body).map(([k, v], n) => ({ n, k, json: typeof v !== "string", v: typeof v === "string" ? v : JSON.stringify(v, null, 2) })));
  const [busy, setBusy] = useState(false), [note, setNote] = useState<{ bad: boolean; t: string } | null>(null);
  const set = (n: number, p: Partial<Field>) => setRows((rs) => rs.map((r) => (r.n === n ? { ...r, ...p } : r)));
  const more = () => { const n = 1000 + seq; setSeq(seq + 1); setRows((rs) => [...rs, { n, k: "", v: "", json: false }]); setTimeout(() => [...document.querySelectorAll<HTMLInputElement>("form.propose .field input")].pop()?.focus(), 0); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setNote({ bad: false, t: "내는 중" }); setBusy(true);
    try {
      const item = { id: adding ? id.trim() : data.id, kind: adding ? kind.trim() : data.kind, line: line.trim(), body: readFields(rows) };
      const r = await call("POST", "/v1/proposals", { action: data.action, item, origin: { kind: "hand" } });
      location.hash = "#/proposal/" + enc(r.id);
    } catch (x) { setNote({ bad: true, t: (x as Error).message }); setBusy(false); }
  };
  return (
    <>
      <Head title={adding ? "더하기 제안" : "고치기 제안"}
        crumbs={adding ? [["색인", "#/index"]] : [["색인", "#/index"], [data.id!, "#/item/" + enc(data.id!)]]}
        sub={adding ? "새 항목을 더하자고 제안해요. 승인되면 색인에 줄로 생겨요." : data.id + " (판 " + data.rev + ")을 고치자고 제안해요. 승인되면 바뀌어요."} />
      <form className="propose" onSubmit={submit}>
        {adding ? (
          <div className="pair">
            <TextInput label="종류" value={kind} onChange={setKind} isRequired placeholder="예: principle" autoComplete="off" autoCapitalize="none" hasSpellCheck={false} />
            <TextInput label="id" value={id} onChange={setId} isRequired placeholder="예: principle:data.facts-only" description="종류:이름 꼴, 영문 소문자·숫자·. - 로 써요. 한 번 정하면 바꾸지 않아요." autoComplete="off" autoCapitalize="none" hasSpellCheck={false} />
          </div>
        ) : null}
        <TextInput label="한 줄" value={line} onChange={setLine} isRequired placeholder="색인에 보일 한 줄" autoComplete="off" />
        <fieldset className="fields">
          <legend>본문 칸</legend>
          {rows.map((r) => (
            <div className="field" key={r.n}>
              <TextInput label="칸 이름" isLabelHidden value={r.k} onChange={(v) => set(r.n, { k: v })} placeholder="칸 이름" autoComplete="off" hasSpellCheck={false} />
              <TextArea label={(r.k || "새 칸") + " 값" + (r.json ? "(JSON)" : "")} isLabelHidden value={r.v} onChange={(v) => set(r.n, { v })} rows={r.json ? 4 : 2} />
              <Button label="지우기" variant="ghost" tooltip={(r.k || "새 칸") + " 칸 지우기"} onClick={() => setRows((rs) => rs.filter((x) => x.n !== r.n))} />
            </div>
          ))}
          <div className="acts"><Button label="칸 더하기" variant="secondary" onClick={more} /></div>
        </fieldset>
        {note ? (note.bad ? <Banner status="error" title={note.t} /> : <p role="status">{note.t}</p>) : null}
        <div className="acts">
          <Button label="제안하기" type="submit" variant="primary" isLoading={busy} />
          <Button label="그만두기" variant="ghost" href={adding ? "#/index" : "#/item/" + enc(data.id!)} />
        </div>
      </form>
    </>
  );
}
