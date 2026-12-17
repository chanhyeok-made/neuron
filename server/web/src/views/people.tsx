/**
 * 사람: 구성원(사람·에이전트), 초대, 에이전트 잇기와 열쇠. 줄 수 있는 역할(me.give)과 쓰기의 허락은 서버가 정한다.
 * 에이전트 잇기는 Emer에서 고르기(번호로 묶음, 열쇠 없음)가 앞이고, 이름을 지어 열쇠를 내는 길은 Emer 밖 에이전트의 길로 남는다.
 * Emer 조직에 이은 조직(me.org.emer)은 번호 구성원을 Emer 조직이 관리해서 고르기 대신 그 말을 그린다(서버도 번호 잇기를 막는다).
 * 고를 수 있는 목록·이미 이어진 번호·받으러 갈 길(pick)은 서버가 준다.
 * 만든 초대 링크·열쇠 원문은 이때 한 번만 보인다(서버는 원문을 다시 주지 않는다).
 * @intent principle:code.server-judges@1
 */
import { Button } from "@astryxdesign/core/Button";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState, type FormEvent, type ReactNode } from "react";
import { call, enc, get, type Me } from "../api";
import { Empty, Grid, H2, Head, Mono, Muted, Tag, When, say } from "../ui";
import { INVITE_STATE, KEY_STATE, ROLE, roleName } from "../words";

type Member = { who: string; kind: "person" | "agent"; role?: string; number?: string | null };
type Owned = { number: string; name: string; listed: boolean };
type OwnedData = { agents: Owned[] | null; cut?: number; linked: { number: string; who: string }[]; pick: string | null };
type Invite = { id: string; who: string; role: string; state: string; expiresAt: string };
type Key = { id: string; who: string; createdAt: string; revokedAt: string | null };
export type PeopleData = { members: Member[]; invites: Invite[] | null; keys: Key[] | null; owned: OwnedData | null };
export async function loadPeople(me: Me): Promise<PeopleData> {
  const giving = me.give.length > 0;
  const [m, inv, keys, owned] = await Promise.all([
    get<{ members: Member[] }>("/v1/members"),
    giving ? get<{ invites: Invite[] }>("/v1/invites") : null,
    giving ? get<{ keys: Key[] }>("/v1/keys") : null,
    giving && !me.org.emer ? get<OwnedData>("/v1/agents/owned") : null,
  ]);
  return { members: m.members, invites: inv ? inv.invites : null, keys: keys ? keys.keys : null, owned };
}

/** 보이는 이름에서 구성원 이름 짓기(입력 보조, 고칠 수 있다): 영문 소문자·숫자·. _ - 만 남기고, 남는 게 없으면 번호 앞 여섯 자 */
const whoFrom = (a: Owned) => {
  const w = a.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+|-+$/g, "").slice(0, 60);
  return w || "agent-" + a.number.slice(0, 6);
};
const NEW = "";

/** 고를 에이전트 한 줄: 이미 이어졌으면 누구로 이어졌는지만, 아니면 잇는 곳(새 구성원·열쇠로 이은 것에 합치기)·이름·역할 */
function OwnedRow({ a, me, linked, keyed, onLinked, setOut }: {
  a: Owned; me: Me; linked: OwnedData["linked"]; keyed: Member[]; onLinked: (number: string, m: Member) => void; setOut: (n: ReactNode) => void;
}) {
  const [target, setTarget] = useState(NEW), [who, setWho] = useState(whoFrom(a)), [role, setRole] = useState(me.give[0] || ""), [busy, setBusy] = useState(false);
  const hit = linked.find((l) => l.number === a.number);
  if (hit) return <li><b>{a.name}</b> <Mono>{a.number}</Mono> <Tag label={"이어짐: " + hit.who} /></li>;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await call<{ agent: Member; joined: boolean }>("POST", "/v1/agents", { number: a.number, who: target || who.trim(), role });
      setOut(<p>{r.joined ? `${r.agent.who}에 ${a.name}의 번호를 더해 하나로 합쳤어요` : `${a.name}을(를) ${r.agent.who}로 이었어요. 열쇠 없이 Emer 번호로 들어와요`}</p>);
      onLinked(a.number, r.agent);
    } catch (x) { setOut(<Bad t={(x as Error).message} />); } finally { setBusy(false); }
  };
  return (
    <li>
      <form className="pick" onSubmit={submit}>
        <b>{a.name}</b> <Mono>{a.number}</Mono>{a.listed ? null : <Tag label="서비스" />}
        {keyed.length ? <Selector label="잇는 곳" value={target} onChange={setTarget} options={[{ value: NEW, label: "새 구성원" }, ...keyed.map((m) => ({ value: m.who, label: m.who + "(열쇠로 이은 것)에 합치기" }))]} /> : null}
        {target ? null : <TextInput label="구성원 이름" value={who} onChange={setWho} isRequired autoComplete="off" hasSpellCheck={false} />}
        {target ? null : <Selector label="역할" value={role} onChange={setRole} options={roleOptions(me)} />}
        <Button label="잇기" type="submit" variant="primary" isLoading={busy} />
      </form>
    </li>
  );
}

/** Emer에서 고르기: 한 줄에 하나, 이미 이어진 번호는 누구로 이어졌는지만 보인다 */
function Picking({ me, owned, members, done }: { me: Me; owned: OwnedData; members: Member[]; done: (m: Member) => void }) {
  const [linked, setLinked] = useState(owned.linked), [out, setOut] = useState<ReactNode>(null);
  // 열쇠로 이었던 번호 없는 에이전트: 같은 에이전트면 새로 잇지 않고 번호를 더해 하나로 합친다
  const keyed = members.filter((m) => m.kind === "agent" && !m.number && !linked.some((l) => l.who === m.who) && m.role && me.give.includes(m.role));
  if (!owned.agents) {
    return owned.pick ? (
      <div className="pick-start">
        <p>Emer에 정의해 둔 내 에이전트를 불러와 골라 이어요. 이은 에이전트는 번호로 묶여 열쇠 없이 들어와요.</p>
        <Button label="Emer에서 내 에이전트 불러오기" variant="primary" clickAction={() => { location.href = owned.pick!; }} />
      </div>
    ) : null;
  }
  const rows = owned.agents;
  return (
    <div className="picking">
      {rows.length ? <ul className="owned">{rows.map((a) => <OwnedRow key={a.number} a={a} me={me} linked={linked} keyed={keyed} setOut={setOut}
        onLinked={(number, m) => { setLinked((ls) => [...ls, { number, who: m.who }]); done(m); }} />)}</ul>
        : <Empty title="Emer에 내 에이전트가 없어요" why="Emer에서 에이전트를 만들고 다시 불러오거나, 아래에서 이름을 지어 열쇠로 이어요." />}
      {owned.cut ? <p className="muted">에이전트가 {owned.cut}개라 앞의 {rows.length}개만 보여요.</p> : null}
      <div role="status">{out}</div>
      {owned.pick ? <Button label="목록 다시 불러오기" variant="secondary" size="sm" clickAction={() => { location.href = owned.pick!; }} /> : null}
    </div>
  );
}

function Copy({ text }: { text: string }) {
  const [label, setLabel] = useState("복사");
  return <Button label={label} variant="secondary" size="sm" onClick={async () => { try { await navigator.clipboard.writeText(text); setLabel("복사했어요"); } catch { setLabel("직접 골라 복사해요"); } }} />;
}

/** 에이전트 열쇠 한 번 보여 주기: 에이전트 자리에 넣을 두 줄과 확인 명령 */
function KeyBox({ who, k }: { who: string; k: string }) {
  const env = "NEURON_URL=" + location.origin + "\nNEURON_KEY=" + k;
  return (
    <div className="made">
      <b>{who}의 열쇠</b>
      <pre className="mono">{env}</pre>
      <div className="acts"><Copy text={env} /></div>
      <small>이 열쇠는 지금만 보여요. 에이전트 자리의 환경에 두 줄을 넣고, 확인은 <code className="mono">curl -H "Authorization: Bearer $NEURON_KEY" $NEURON_URL/v1/me</code>로 해요. 새면 아래에서 끊어요.</small>
    </div>
  );
}

const roleOptions = (me: Me) => me.give.map((r) => ({ value: r, label: ROLE[r] || r }));
const Bad = ({ t }: { t: string }) => <p className="bad" role="alert">{t}</p>;

/** 계정 이름·역할을 받는 칸(초대와 에이전트 잇기가 같이 쓴다) */
function WhoRoleForm({ className, whoLabel, placeholder, note, go, me, send }: {
  className: string; whoLabel: string; placeholder: string; note: string; go: string; me: Me; send: (who: string, role: string) => Promise<void>;
}) {
  const [who, setWho] = useState(""), [role, setRole] = useState(me.give[0] || ""), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!who.trim()) return;
    setBusy(true);
    try { await send(who.trim(), role); setWho(""); } finally { setBusy(false); }
  };
  return (
    <form className={className} onSubmit={submit}>
      <TextInput label={whoLabel} value={who} onChange={setWho} isRequired placeholder={placeholder} description={note} autoComplete="off" hasSpellCheck={false} />
      <Selector label="역할" value={role} onChange={setRole} options={roleOptions(me)} />
      <Button label={go} type="submit" variant="primary" isLoading={busy} />
    </form>
  );
}

function Inviting({ me, first }: { me: Me; first: Invite[] }) {
  const [rows, setRows] = useState(first), [out, setOut] = useState<ReactNode>(null);
  const send = async (who: string, role: string) => {
    setOut(<p>만드는 중</p>);
    try {
      const r = await call<{ token: string; invite: Invite }>("POST", "/v1/invites", { who, role });
      const url = location.origin + "/web#invite=" + r.token;
      setOut(
        <div className="made">
          <b>{r.invite.who}에게 보낼 링크</b>
          <code className="mono">{url}</code>
          <div className="acts"><Copy text={url} /></div>
          <small>이 링크는 지금만 보여요. <When v={r.invite.expiresAt} />까지 한 번 쓸 수 있어요. 받은 사람은 Emer로 로그인해 들어와요.</small>
        </div>,
      );
      setRows((rs) => [r.invite, ...rs]);
    } catch (x) { setOut(<Bad t={(x as Error).message} />); }
  };
  const revoke = async (i: Invite) => {
    try { const r = await call<{ invite: Invite }>("DELETE", "/v1/invites/" + enc(i.id)); setRows((rs) => rs.map((x) => (x.id === i.id ? r.invite : x))); say(i.who + " 초대를 거뒀어요"); }
    catch (x) { say((x as Error).message); }
  };
  return (
    <section aria-labelledby="inv-h">
      <h2 id="inv-h">초대</h2>
      <WhoRoleForm className="invite" whoLabel="계정 이름" placeholder="예: minji" go="초대 링크 만들기" me={me} send={send}
        note="영문 소문자·숫자로 시작하고 . _ - 까지 써요. 받은 사람이 이 이름으로 들어와요." />
      <div role="status">{out}</div>
      {rows.length ? (
        <Grid caption="초대" rows={rows} rowKey={(i) => i.id} cols={[
          { name: "계정", key: true, get: (i) => <Mono>{i.who}</Mono> },
          { name: "역할", get: (i) => roleName(i.role) },
          { name: "상태", get: (i) => { const [l, tone] = INVITE_STATE[i.state] || [i.state, undefined]; return <Tag label={l} tone={tone} />; } },
          { name: "기한", get: (i) => <When v={i.expiresAt} /> },
          { name: "다루기", get: (i) => (i.state === "open" ? <Button label="거두기" variant="secondary" size="sm" clickAction={() => revoke(i)} /> : null) },
        ]} />
      ) : <Empty title="보낸 초대가 없어요" why="위에서 계정 이름과 역할을 골라 링크를 만들어 보내요." />}
    </section>
  );
}

function KeyList({ rows, cut }: { rows: Key[]; cut: (k: Key) => Promise<void> }) {
  return rows.length ? (
    <Grid caption="에이전트 열쇠" rows={rows} rowKey={(k) => k.id} cols={[
      { name: "에이전트", key: true, get: (k) => <Mono>{k.who}</Mono> },
      { name: "열쇠", get: (k) => <Mono>{k.id}</Mono> },
      { name: "상태", get: (k) => { const [l, tone] = KEY_STATE[k.revokedAt ? "cut" : "live"]!; return <Tag label={l} tone={tone} />; } },
      { name: "낸 때", get: (k) => <When v={k.createdAt} /> },
      { name: "다루기", get: (k) => (k.revokedAt ? null : <Button label="끊기" variant="secondary" size="sm" clickAction={() => cut(k)} />) },
    ]} />
  ) : <Empty title="낸 열쇠가 없어요" why="위에서 에이전트를 이으면 첫 열쇠가 생겨요." />;
}

export function PeopleView({ data, me }: { data: PeopleData; me: Me }) {
  const { invites } = data;
  const [rows, setRows] = useState(data.members);
  const members = rows;
  const giving = me.give.length > 0;
  const [keys, setKeys] = useState(data.keys || []);
  const [made, setMade] = useState<ReactNode>(null), [agentOut, setAgentOut] = useState<ReactNode>(null);
  const addKey = (id: string, who: string) => setKeys((ks) => [{ id, who, createdAt: new Date().toISOString(), revokedAt: null }, ...ks]);
  // 열쇠 더 내기는 서버가 허락한 역할(me.give)의 에이전트 줄에만 그린다
  const moreKey = (m: Member) => (giving && m.kind === "agent" && m.role && me.give.includes(m.role)
    ? <Button label="열쇠 내기" variant="secondary" size="sm" clickAction={async () => {
      try { const r = await call<{ key: string; keyId: string }>("POST", "/v1/members/" + enc(m.who) + "/keys"); setMade(<KeyBox who={m.who} k={r.key} />); addKey(r.keyId, m.who); }
      catch (x) { setMade(<Bad t={(x as Error).message} />); }
    }} />
    : null);
  const connect = async (who: string, role: string) => {
    setAgentOut(<p>잇는 중</p>);
    try { const r = await call<{ agent: Member; key: string; keyId: string }>("POST", "/v1/agents", { who, role }); setAgentOut(<KeyBox who={r.agent.who} k={r.key} />); addKey(r.keyId, r.agent.who); setRows((ms) => [...ms, { ...r.agent, number: null }]); }
    catch (x) { setAgentOut(<Bad t={(x as Error).message} />); }
  };
  const cut = async (k: Key) => {
    try { const r = await call<{ key: Key }>("DELETE", "/v1/keys/" + enc(k.id)); setKeys((ks) => ks.map((x) => (x.id === k.id ? r.key : x))); say(k.who + "의 열쇠를 끊었어요"); }
    catch (x) { say((x as Error).message); }
  };
  return (
    <>
      <Head title="사람" sub="이 조직의 구성원(사람·에이전트)과 보낸 초대, 에이전트 열쇠예요." />
      <H2 n={members.length}>구성원</H2>
      <Grid caption="구성원" rows={members} rowKey={(m) => m.who} cols={[
        { name: "계정", key: true, get: (m) => <Mono>{m.who}</Mono> },
        { name: "종류", get: (m) => <Tag label={m.kind === "agent" ? "에이전트" : "사람"} /> },
        { name: "역할", get: (m) => roleName(m.role) },
        { name: "번호", get: (m) => (m.number ? <Mono>{m.number}</Mono> : m.kind === "agent" ? <Muted>번호 없음(열쇠)</Muted> : null) },
        ...(giving ? [{ name: "다루기", get: moreKey }] : []),
      ]} />
      <div role="status">{made}</div>
      {invites ? <Inviting me={me} first={invites} /> : <p className="muted">초대와 에이전트 잇기는 조직의 주인·관리만 해요.</p>}
      {giving ? (
        <section aria-labelledby="agent-h">
          <h2 id="agent-h">에이전트 잇기</h2>
          {me.org.emer
            ? <p>이 조직의 구성원은 Emer 조직에서 관리해요. 에이전트를 Emer 조직에 들이면 첫 부르기에 저절로 구성원이 되고, 빼면 다음 부르기에 빠져요.</p>
            : data.owned ? <Picking me={me} owned={data.owned} members={rows} done={(a) => setRows((ms) => [...ms.filter((m) => m.who !== a.who), a])} /> : null}
          <h3>Emer 밖 에이전트: 이름을 지어 열쇠로 잇기</h3>
          <WhoRoleForm className="agent" whoLabel="에이전트 이름" placeholder="예: review-bot" go="에이전트 잇기" me={me} send={connect}
            note="에이전트도 구성원이에요. 열쇠로 이 조직의 원칙을 읽고, 역할만큼 바꿈을 제안해요." />
          <div role="status">{agentOut}</div>
          <KeyList rows={keys} cut={cut} />
        </section>
      ) : null}
    </>
  );
}
