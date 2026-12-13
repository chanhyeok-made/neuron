/**
 * 쪽 밖의 상태들: 로그인·열쇠, 조직 고르기, 새 조직 만들기, 초대 받지 못함, 불러오지 못함, 불러오는 중.
 * 어느 것을 그릴지(로그인 길·만들 길·고를 조직)는 서버가 401에 실어 알린다.
 */
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState, type FormEvent, type ReactNode } from "react";
import { KEY, ORG, call, type HttpError, type OrgChoice } from "../api";
import { Figure } from "../ui";

/** 가운데 놓는 한 칸: 그림·제목·글·나머지 */
function Card({ title, children, bad }: { title: string; children: ReactNode; bad?: boolean }) {
  return (
    <section className={bad ? "state bad" : "gate"} role={bad ? "alert" : undefined} aria-labelledby="gate-h">
      {bad ? null : <Figure name="drawer" size={120} />}
      <h1 id="gate-h" tabIndex={-1}>{title}</h1>
      {children}
    </section>
  );
}

export function Gate({ note, login, keyless, open }: { note?: string; login?: string; keyless?: boolean; open: () => void }) {
  const [k, setK] = useState("");
  const submit = (e: FormEvent) => { e.preventDefault(); const v = k.trim(); if (!v) return; sessionStorage.setItem(KEY, v); setK(""); open(); };
  return (
    <Card title={login ? "로그인" : "열쇠로 열기"}>
      <p>{note || (login ? "조직의 원칙·규칙·메모리를 읽는 곳이에요. Emer로 로그인하거나 받은 열쇠를 넣어 열어요." : "조직의 원칙·규칙·메모리를 읽는 곳이에요. 받은 열쇠를 넣어 열어요.")}</p>
      {login ? <div className="acts"><Button label="Emer로 로그인" variant="primary" href={login} width="100%" /></div> : null}
      {login && !keyless ? <p className="or">또는 열쇠로</p> : null}
      {keyless ? null : (
        <form onSubmit={submit}>
          <TextInput type="password" label="열쇠" value={k} onChange={setK} isRequired placeholder="nk_로 시작하는 열쇠" autoComplete="off" hasAutoFocus={!login}
            description="열쇠는 이 탭에만 두고, 탭을 닫거나 '나가기'를 누르면 지워요." width="100%" />
          <Button label="열기" type="submit" variant={login ? "secondary" : "primary"} width="100%" />
        </form>
      )}
    </Card>
  );
}

/** 여러 조직에 든 사람: 서버가 알린 조직들(orgs)에서 하나를 고른다 */
export function Choose({ orgs, open }: { orgs: OrgChoice[]; open: () => void }) {
  return (
    <Card title="어느 조직을 열까요">
      <p>로그인한 계정이 여러 조직에 들어 있어요. 나가기를 누르면 다시 골라요.</p>
      <ul className="orgs">
        {orgs.map((o) => <li key={o.id}><Button label={o.name || o.id} variant="secondary" width="100%" onClick={() => { localStorage.setItem(ORG, o.id); open(); }} /></li>)}
      </ul>
    </Card>
  );
}

/** 로그인했지만 어느 조직에도 없는 번호: 서버가 만들 길(found)을 알렸을 때만. 만들면 그 조직의 주인으로 다시 읽는다 */
export function Found({ path, open }: { path: string; open: () => void }) {
  const [name, setName] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    setBusy(true); setNote("만드는 중");
    try { const b = await call<{ org: string }>("POST", path, { name: n }); localStorage.setItem(ORG, b.org); location.hash = "#/index"; open(); }
    catch (x) { setNote((x as Error).message); setBusy(false); }
  };
  return (
    <Card title="조직이 아직 없어요">
      <p>로그인한 계정이 든 조직이 없어요. 새 조직을 만들면 그 조직의 주인이 되고, 다른 조직의 것은 보이지 않아요. 다른 조직에 들어가려면 그 조직에서 초대를 받아요.</p>
      <form onSubmit={submit}>
        <TextInput label="조직 이름" value={name} onChange={setName} isRequired placeholder="회사·팀 이름" autoComplete="organization" width="100%" />
        <Button label="새 조직 만들기" type="submit" variant="primary" isLoading={busy} width="100%" />
      </form>
      <p role="status">{note}</p>
    </Card>
  );
}

export function InviteFailed({ message, next }: { message: string; next: () => void }) {
  return (
    <Card title="초대를 받지 못했어요" bad>
      <Banner status="error" title={message} />
      <div className="acts"><Button label="계속" variant="primary" onClick={next} /></div>
    </Card>
  );
}

export function Failed({ e, retry }: { e: HttpError; retry: () => void }) {
  const title = e.status === 403 ? "이 열쇠로는 볼 수 없어요" : e.status === 404 ? "찾는 것이 없어요" : "불러오지 못했어요";
  return (
    <Card title={title} bad>
      <p>{e.message + (e.status ? " (" + e.status + ")" : "")}</p>
      <div className="acts"><Button label="다시 하기" variant="primary" onClick={retry} /><Button label="색인으로" variant="secondary" href="#/index" /></div>
    </Card>
  );
}

/** 불러오는 중: 표 모양의 뼈대(화면이 기다리지 않고 바로 모양을 보인다) */
export function Loading() {
  return (
    <div aria-busy="true" className="loading">
      <h1 className="sr">불러오는 중</h1>
      <span className="skel"><Skeleton width={240} height={32} /></span>
      {Array.from({ length: 6 }, (_, i) => (
        <div className="skel-row" key={i}>
          <span className="skel"><Skeleton width="100%" height={16} /></span>
          <span className="skel"><Skeleton width="100%" height={16} /></span>
          <span className="skel"><Skeleton width="100%" height={16} /></span>
        </div>
      ))}
    </div>
  );
}
