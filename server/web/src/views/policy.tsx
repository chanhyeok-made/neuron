/**
 * 정책: 어떤 바꿈이 어떤 승인 단계를 거치나(사람 말)와 고치기 제안. 단계가 하나 이하인 줄만 웹에서 승인자·수를 고르고,
 * 나머지 줄은 그대로 두고 함께 낸다. 받을지는 지금 정책의 "정책 고치기" 줄이 정한다(서버).
 * @intent principle:code.server-judges@1
 */
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Selector } from "@astryxdesign/core/Selector";
import { useState, type FormEvent } from "react";
import { call, enc, get, type Me } from "../api";
import { Empty, Grid, Head, Mono, Raw } from "../ui";
import { THEN, matchText, span, stepText, type Approvers, type PolicyLine, type Step } from "../words";

export const StepsText = ({ steps }: { steps: Step[] }) =>
  !steps.length ? <>승인 없이 바로</> : steps.length === 1 ? <>{stepText(steps[0]!)}</> : <ol className="vals">{steps.map((s, i) => <li key={i}>{stepText(s)}</li>)}</ol>;

export const PolicyTable = ({ lines, caption = "정책" }: { lines: PolicyLine[]; caption?: string }) => (
  <Grid caption={caption} rows={lines} rowKey={(l) => l.id} cols={[
    { name: "어떤 바꿈", key: true, get: (l) => matchText(l.match) },
    { name: "누가 승인", get: (l) => <StepsText steps={l.steps} /> },
    { name: "줄", get: (l) => <Mono>{l.id}</Mono> },
  ]} />
);

const WHO_PICK: Record<string, string> = { none: "승인 없이 바로", admin: "관리·주인", owner: "주인", person: "아무 사람", agent: "아무 에이전트", scope: "범위 주인" };
const pickOf = (l: PolicyLine): string | null => {
  if (!l.steps.length) return "none";
  if (l.steps.length > 1) return null;
  const a = l.steps[0]!.approvers;
  return a.role || (a.any ? a.any : a.scopeOwner ? "scope" : null);
};
const approversFor = (k: string): Approvers => (k === "admin" || k === "owner" ? { role: k } : k === "person" || k === "agent" ? { any: k } : { scopeOwner: true });

type Pick = { who: string; need: number; all: boolean };
function LineEdit({ l, v, set }: { l: PolicyLine; v: Pick; set: (p: Partial<Pick>) => void }) {
  const none = v.who === "none", dl = l.steps[0]?.deadline;
  return (
    <fieldset className="pline">
      <legend>{matchText(l.match)}</legend>
      <Selector label="누가 승인" value={v.who} onChange={(who) => set({ who })} options={Object.entries(WHO_PICK).map(([value, label]) => ({ value, label }))} />
      <NumberInput label="몇 명" value={v.need} onChange={(need) => set({ need })} min={1} max={20} isIntegerOnly isDisabled={none || v.all} />
      <CheckboxInput label="모두" value={v.all} onChange={(all) => set({ all })} isDisabled={none} />
      {dl ? <small>기한({span(dl.seconds)} 지나면 {THEN[dl.then]})은 그대로 둬요</small> : null}
    </fieldset>
  );
}

function PolicyEditor({ scope, lines }: { scope: string; lines: PolicyLine[] }) {
  const [picks, setPicks] = useState<(Pick | null)[]>(() => lines.map((l) => {
    const who = pickOf(l), s = l.steps[0];
    return who ? { who, need: s && s.need !== "all" ? s.need : 1, all: !!s && s.need === "all" } : null;
  }));
  const [busy, setBusy] = useState(false), [note, setNote] = useState<{ bad: boolean; t: string } | null>(null);
  const read = (l: PolicyLine, p: Pick | null): PolicyLine => {
    if (!p) return l;
    if (p.who === "none") return { ...l, steps: [] };
    if (!p.all && !(Number.isInteger(p.need) && p.need >= 1)) throw new Error(matchText(l.match) + ": 몇 명은 1 이상의 정수예요");
    return { ...l, steps: [{ ...(l.steps[0] || {}), approvers: approversFor(p.who), need: p.all ? "all" : p.need }] };
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setNote({ bad: false, t: "내는 중" }); setBusy(true);
    try {
      const next = lines.map((l, i) => read(l, picks[i] ?? null));
      if (JSON.stringify(next) === JSON.stringify(lines)) throw new Error("바꾼 것이 없어요");
      const r = await call("POST", "/v1/proposals", { action: "policy", scope, lines: next, origin: { kind: "hand" } });
      location.hash = "#/proposal/" + enc(r.id);
    } catch (x) { setNote({ bad: true, t: (x as Error).message }); setBusy(false); }
  };
  return (
    <details className="edit">
      <summary>정책 고치기</summary>
      <p className="muted">고친 정책은 제안이 되어 지금 정책의 승인(정책 고치기 줄)을 거쳐요.</p>
      <form className="policy-edit" onSubmit={submit}>
        {lines.map((l, i) => {
          const p = picks[i] ?? null;
          if (!p) return <div className="pline" key={l.id}><b>{matchText(l.match)}</b><p className="muted"><StepsText steps={l.steps} /> · 여러 단계라 웹에서는 그대로 둬요</p></div>;
          return <LineEdit key={l.id} l={l} v={p} set={(d) => setPicks((ps) => ps.map((x, j) => (j === i && x ? { ...x, ...d } : x)))} />;
        })}
        <div className="acts"><Button label="정책 고치기 제안" type="submit" variant="primary" isLoading={busy} /></div>
        {note ? <p role="status" className={note.bad ? "bad" : undefined}>{note.t}</p> : null}
      </form>
    </details>
  );
}

export type PolicyData = { scope?: string; lines: PolicyLine[] };
export const loadPolicy = (scope?: string) => get<PolicyData>("/v1/policy" + (scope ? "?scope=" + enc(scope) : ""));

export function PolicyView({ data, me, scope }: { data: PolicyData; me: Me; scope?: string }) {
  const { lines } = data;
  return (
    <>
      <Head title="정책" sub={(data.scope || "조직") + " 범위에서 어떤 바꿈이 어떤 승인 단계를 거치는지예요. 정책을 고치는 것도 제안이 되어 승인을 거쳐요."} />
      {lines.length ? <PolicyTable lines={lines} /> : <Empty title="정책 줄이 없어요" why="정책이 없으면 기본 승인 길을 따라요." figure="hub" />}
      {me.propose && lines.length ? <PolicyEditor scope={scope || ""} lines={lines} /> : null}
      {lines.length ? <Raw v={lines} /> : null}
    </>
  );
}
