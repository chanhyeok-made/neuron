/**
 * 제안 목록·제안 하나·사건. 동작·차례·표를 사람 말로 그리기만 한다: 누구 차례인지, 내가 표를 낼 수 있는지(you)는 서버가 정한다.
 * @intent principle:code.server-judges@1
 */
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState } from "react";
import { call, enc, get } from "../api";
import { Empty, Grid, H2, Head, IdLink, Mono, Muted, Raw, Tag, Val, When, say } from "../ui";
import { BUILTIN_LINE, DECIDE, EVENT, FIELD, NOBODY, ORIGIN, SOLO, TURN, stepText, waitingText, what, type PolicyLine, type Proposal, type Turn } from "../words";
import { PolicyTable } from "./policy";

type Row = { proposal: Proposal; turn: Turn; you: { vote: boolean } };
export const loadProposals = () => get<{ proposals: Row[] }>("/v1/proposals");

export function ProposalsView({ data }: { data: { proposals: Row[] } }) {
  const all = data.proposals;
  // 내 차례(서버가 정한 you.vote)를 먼저, 나머지는 아래
  const mine = all.filter((x) => x.you.vote), rest = all.filter((x) => !x.you.vote);
  const grid = (caption: string, rows: Row[]) => (
    <Grid caption={caption} rows={rows} rowKey={(x) => x.proposal.id} cols={[
      { name: "무엇을", key: true, get: (x) => <a href={"#/proposal/" + enc(x.proposal.id)}>{what(x.proposal)}</a> },
      ...(rows.some((x) => x.you.vote) ? [{ name: "차례", get: (x: Row) => (x.you.vote ? <Tag label="내 차례" tone="mine" /> : null) }] : []),
      { name: "누가", get: (x) => <Mono>{x.proposal.by}</Mono> },
      { name: "누구 차례", get: (x) => waitingText(x.turn) },
      { name: "낸 때", get: (x) => <When v={x.proposal.createdAt} /> },
    ]} phone={(x) => (
      <>
        <a className="lead" href={"#/proposal/" + enc(x.proposal.id)}>{what(x.proposal)}</a>
        {x.you.vote ? <Tag label="내 차례" tone="mine" /> : null}
        <small>{x.proposal.by} · {waitingText(x.turn)} · <When v={x.proposal.createdAt} /></small>
      </>
    )} />
  );
  return (
    <>
      <Head title="제안" sub="원천을 바꾸려는 열린 제안이에요. 내가 정할 것부터 보여요. 끝난 제안은 사건에 남아요." />
      {all.length ? (
        <>
          <h2>내 차례 {mine.length}</h2>
          {mine.length ? grid("내 차례", mine) : <p className="muted">지금 내가 정할 제안이 없어요.</p>}
          {rest.length ? <><h2>다른 제안 {rest.length}</h2>{grid("다른 제안", rest)}</> : null}
        </>
      ) : <Empty title="열린 제안이 없어요" why="색인에서 항목을 고치거나 더하면 제안이 되고, 여기에서 승인자가 받거나 돌려보내요." />}
    </>
  );
}

type Vote = { stage: number; who: string; decision: "approve" | "reject"; onBehalf?: boolean; why?: string; at: string };
type You = { vote: boolean; onBehalf?: boolean; why?: string };
type CurItem = { line?: string; kind: string; body?: Record<string, unknown> };
export type ProposalData = { p: Proposal; t: Turn; you: You; votes: Vote[]; cur: CurItem | null; pol: { lines: PolicyLine[] } | null };
export async function loadProposal(id: string): Promise<ProposalData> {
  const g = await get<{ proposal: Proposal; turn: Turn; you: You; votes: Vote[] }>("/v1/proposals/" + enc(id));
  const p = g.proposal, t = g.turn;
  const target = p.payload.item ? p.payload.item.id : p.payload.id;
  // 기다리는 제안만 지금 것과 견준다(끝난 제안은 이미 바뀌었다)
  const open = t.state === "waiting";
  const [cur, pol] = await Promise.all([
    open && target ? get<{ item: CurItem }>("/v1/items/" + enc(target)).then((r) => r.item, () => null) : null,
    open && p.action === "policy" ? get<{ lines: PolicyLine[] }>("/v1/policy" + (p.scope ? "?scope=" + enc(p.scope) : "")).catch(() => null) : null,
  ]);
  return { p, t, you: g.you, votes: g.votes, cur, pol };
}

/** 바뀌는 것: 항목은 칸마다 지금·제안(기다리는 동안만 지금이 있다), 정책은 줄 표 둘, 나머지는 한 문장 */
function Change({ p, cur, pol }: { p: Proposal; cur: CurItem | null; pol: { lines: PolicyLine[] } | null }) {
  const d = p.payload;
  if (d.item) {
    const now: Record<string, unknown> = cur ? { "한 줄": cur.line, "종류": cur.kind, ...cur.body } : {};
    const next: Record<string, unknown> = { "한 줄": d.item.line ?? "", "종류": d.item.kind, ...(d.item.body || {}) };
    const keys = [...new Set([...Object.keys(next), ...Object.keys(now)])];
    const same = (k: string) => JSON.stringify(now[k]) === JSON.stringify(next[k]);
    const rows = keys.map((k) => ({ k, changed: !cur || !same(k) }));
    // 기다리는 동안(지금이 있을 때)은 바뀐 칸만 펴고, 안 바뀐 칸은 접어 둔다
    const grid = (caption: string, rs: typeof rows) => (
      <Grid caption={caption} rows={rs} rowKey={(r) => r.k} cols={[
        { name: "칸", key: true, get: (r) => <FieldName k={r.k} /> },
        ...(cur ? [{ name: "지금", get: (r: { k: string }) => (r.k in now ? <Val v={now[r.k]} /> : null) }] : []),
        { name: cur ? "제안" : "제안한 값", get: (r) => (r.k in next ? <Val v={next[r.k]} /> : <Muted>지움</Muted>) },
      ]} />
    );
    const changed = rows.filter((r) => r.changed), kept = rows.filter((r) => !r.changed);
    return (
      <>
        {changed.length ? grid("바뀌는 것", changed) : <p className="muted">바뀌는 칸이 없어요.</p>}
        {kept.length ? <details className="kept"><summary>안 바뀐 칸 {kept.length}</summary>{grid("안 바뀐 칸", kept)}</details> : null}
        {d.from ? <p>합쳐서 버리는 것: {d.from.join(", ")}</p> : null}
      </>
    );
  }
  if (p.action === "policy") return <><p className="muted">제안한 정책</p><PolicyTable lines={d.lines} caption="제안한 정책" />{pol ? <><p className="muted">지금 정책</p><PolicyTable lines={pol.lines} caption="지금 정책" /></> : null}</>;
  const sentence = ({ retire: "이 항목을 버려요(지우지 않고 버림 상태로)", enable: "이 항목을 켜요", promote: "이 항목을 " + (d.to || "조직") + " 범위로 올려요" } as Record<string, string>)[p.action];
  return <p>{sentence || p.action} {d.id ? <IdLink id={d.id} /> : null}</p>;
}

/** 칸 이름: 흔한 칸은 사람 말을 앞에, 실제 칸 이름은 작게 뒤에 */
const FieldName = ({ k }: { k: string }) => (FIELD[k] ? <>{FIELD[k]} <Mono>{k}</Mono></> : <>{k}</>);

/** 차례: 몇째 단계, 누가 몇 명, 받은 표, 기다리는 사람, 기한. 승인할 사람이 없으면 길을 알려 준다 */
function TurnBox({ p, t }: { p: Proposal; t: Turn }) {
  if (t.state === "blocked") return <p className="bad">{t.reason}</p>;
  if (t.state !== "waiting") return <p>{(TURN[t.state] || [t.state])[0]} · <When v={t.at} /></p>;
  const steps = p.line ? p.line.steps.length : 0;
  const people = <a href="#/people">사람 보기</a>;
  return (
    <>
      <dl className="kv">
        <div><dt>단계</dt><dd>{t.stage + 1} / {steps}{p.line ? (BUILTIN_LINE[p.line.id] ? <> ({BUILTIN_LINE[p.line.id]})</> : <> (정책 줄 <Mono>{p.line.id}</Mono>)</>) : null}</dd></div>
        <div><dt>누가 승인</dt><dd>{stepText({ approvers: t.approvers, need: t.need })}</dd></div>
        <div><dt>받은 표</dt><dd>{t.have.length ? t.have.join(", ") : "아직 없음"}</dd></div>
        <div><dt>기다리는 사람</dt><dd>{t.waitingOn.length ? t.waitingOn.join(", ") + (t.solo ? " (혼자 정함)" : "") : NOBODY}</dd></div>
        {t.due ? <div><dt>기한</dt><dd><When v={t.due} />{t.overdue ? " · 지났어요" : ""}</dd></div> : null}
      </dl>
      {t.solo ? <p className="muted go">{SOLO}. 사건 기록에 혼자 정함으로 남고, 사람을 초대하거나 관리 역할의 에이전트를 이으면 그쪽이 승인해요. {people}</p>
        : t.waitingOn.length ? null : <p className="muted go">제안한 쪽은 자기 제안을 승인하지 못해요. 사람을 초대하거나 관리 역할의 에이전트를 이어 승인하게 해요. {people}</p>}
    </>
  );
}

/** 받음·돌려보냄: 서버가 허락한 것(you)만 그린다. 승인자가 아니어도 조직 주인이면 대신 정한다(기록에 남는다) */
function Decide({ id, you, t, done }: { id: string; you: You; t: Turn; done: () => void }) {
  const [why, setWhy] = useState(""), [behalf, setBehalf] = useState(!you.vote);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  if (t.state !== "waiting") return null;
  if (!you.vote && !you.onBehalf) return you.why ? <p className="muted">{you.why}</p> : null;
  const go = (decision: "approve" | "reject") => async () => {
    const w = why.trim();
    if (decision === "reject" && !w) { setErr("돌려보낼 때는 까닭을 적어 주세요."); return; }
    setBusy(true); setErr("");
    try {
      await call("POST", "/v1/proposals/" + enc(id) + "/votes", { decision, ...(w ? { why: w } : {}), onBehalf: !!(you.onBehalf && behalf) });
      say(DECIDE[decision] + "을 냈어요");
      done();
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  };
  return (
    <section className="decide" aria-labelledby="decide-h">
      <h2 id="decide-h">{you.vote ? "내 차례" : "조직 주인으로 정하기"}</h2>
      <TextInput label="까닭" value={why} onChange={setWhy} placeholder="까닭(돌려보낼 때는 꼭)" autoComplete="off" width="100%" />
      {you.onBehalf ? <CheckboxInput label="조직 주인으로 대신 정해요(이 단계를 한 번에 정하고 기록에 남아요)" value={behalf} onChange={setBehalf} isDisabled={!you.vote} /> : null}
      <div className="acts">
        <Button label="받음" variant="primary" isDisabled={busy} onClick={go("approve")} />
        <Button label="돌려보냄" variant="secondary" isDisabled={busy} onClick={go("reject")} />
      </div>
      {err ? <p className="bad" role="alert">{err}</p> : null}
    </section>
  );
}

export function ProposalView({ data, reload }: { data: ProposalData; reload: () => void }) {
  const { p, t, you, votes, cur, pol } = data;
  const [stateName, tone] = TURN[t.state] || [t.state, undefined];
  // 내가 정할 차례(서버가 정한 you.vote)면 빨강 표지 하나: 빨강은 '나를 기다림'에만 쓴다
  const mine = t.state === "waiting" && you.vote;
  return (
    <>
      <Head title={what(p)} crumbs={[["제안", "#/proposals"]]}
        meta={<>{mine ? <Tag label="내 차례" tone="mine" /> : <Tag label={stateName} tone={tone} />}<span>누가 {p.by}</span><span>{ORIGIN[p.origin.kind] || p.origin.kind}</span><When v={p.createdAt} /><Mono>{p.id}</Mono></>} />
      <h2>바뀌는 것</h2>
      <Change p={p} cur={cur} pol={pol} />
      <h2>차례</h2>
      <TurnBox p={p} t={t} />
      <Decide id={p.id} you={you} t={t} done={reload} />
      <H2 n={votes.length}>표</H2>
      {votes.length ? (
        <Grid caption="표" rows={votes} rowKey={(_, i) => String(i)} cols={[
          { name: "단계", num: true, get: (v) => v.stage + 1 },
          { name: "누가", get: (v) => <Mono>{v.who}</Mono> },
          { name: "결정", get: (v) => <Tag label={DECIDE[v.decision] + (v.onBehalf ? " · 주인이 대신" : "")} tone={v.decision === "approve" ? "ok" : "bad"} /> },
          { name: "까닭", get: (v) => v.why },
          { name: "때", get: (v) => <When v={v.at} /> },
        ]} />
      ) : null}
      <p className="go"><a href={"#/events/" + enc(p.id)}>이 제안의 사건 보기</a></p>
      <Raw v={p} />
    </>
  );
}

type Ev = { seq: number; kind: string; proposal?: string; stage: number | null; at: string };
export const loadEvents = (proposal?: string) => get<{ events: Ev[] }>("/v1/events" + (proposal ? "?proposal=" + enc(proposal) : ""));
export function EventsView({ data, proposal }: { data: { events: Ev[] }; proposal?: string }) {
  const { events } = data;
  return (
    <>
      <Head title="사건" crumbs={proposal ? [["제안", "#/proposals"], [proposal, "#/proposal/" + enc(proposal)]] : undefined}
        sub={proposal ? "제안 " + proposal + "에 일어난 일이에요." : "제안과 판정에 일어난 일을 차례대로 남겨요."} />
      {events.length ? (
        <Grid caption="사건" rows={events} rowKey={(e) => String(e.seq)} cols={[
          { name: "차례", num: true, key: true, get: (e) => e.seq },
          { name: "일", get: (e) => { const [l, tone] = EVENT[e.kind] || [e.kind, undefined]; return <Tag label={l} tone={tone} />; } },
          { name: "제안", get: (e) => (e.proposal ? <a className="mono" href={"#/proposal/" + enc(e.proposal)}>{e.proposal}</a> : null) },
          { name: "단계", num: true, get: (e) => (e.stage === null ? null : e.stage + 1) },
          { name: "때", get: (e) => <When v={e.at} /> },
        ]} />
      ) : <Empty title="사건이 없어요" why="제안이 생기고 표가 오가면 여기에 쌓여요." />}
    </>
  );
}
