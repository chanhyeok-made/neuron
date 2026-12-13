/**
 * 조직(걸음 9): 내보내기(GET /v1/export를 JSON 파일로 받기)와 지우기(DELETE /v1/org, 조직 id를 다시 적기).
 * 누가 할 수 있는지는 서버가 정한 me.acts만 보고, 쓰기의 허락도 서버가 다시 판정한다.
 * @intent principle:code.server-judges@1 principle:code.same-check@1
 */
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState, type FormEvent } from "react";
import { call, get, type Me } from "../api";
import { Head, say } from "../ui";

function Exporting({ org }: { org: string }) {
  const [busy, setBusy] = useState(false), [bad, setBad] = useState("");
  const go = async () => {
    setBusy(true); setBad("");
    try {
      const data = await get("/v1/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `neuron-${org}-${new Date().toISOString().slice(0, 10)}.json` });
      a.click(); URL.revokeObjectURL(url);
      say("내보낸 파일을 받았어요");
    } catch (x) { setBad((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="export-h">
      <h2 id="export-h">내보내기</h2>
      <p>이 조직의 항목·정책·제안·사건·구성원을 JSON 파일 하나로 받아요. 열쇠·초대 원문의 해시는 담지 않아요.</p>
      <Button label="JSON으로 내보내기" variant="primary" isLoading={busy} clickAction={go} />
      {bad ? <p className="bad" role="alert">{bad}</p> : null}
    </section>
  );
}

function Erasing({ org }: { org: string }) {
  const [confirm, setConfirm] = useState(""), [busy, setBusy] = useState(false), [bad, setBad] = useState(""), [done, setDone] = useState<number | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (confirm !== org) return;
    setBusy(true); setBad("");
    try { const r = await call<{ erased: number }>("DELETE", "/v1/org", { confirm }); setDone(r.erased); say("조직을 지웠어요"); }
    catch (x) { setBad((x as Error).message); } finally { setBusy(false); }
  };
  if (done !== null) return <div role="status"><Banner status="success" title="조직을 지웠어요" description={`행 ${done}개를 지웠어요. 나가서 다시 들어오면 새 조직을 만들 수 있어요.`} /></div>;
  return (
    <section aria-labelledby="erase-h">
      <h2 id="erase-h">조직 지우기</h2>
      <Banner status="warning" title="되돌릴 수 없어요" description="항목·정책·제안·사건·구성원·열쇠가 모두 지워지고, 이 조직의 에이전트 열쇠도 바로 끊겨요. 먼저 내보내기로 받아 두세요." />
      <form className="erase" onSubmit={submit}>
        <TextInput label="지울 조직 id를 그대로 적어요" value={confirm} onChange={setConfirm} isRequired autoComplete="off" hasSpellCheck={false}
          description={"이 조직의 id: " + org} />
        <Button label="조직 지우기" type="submit" variant="destructive" isLoading={busy} isDisabled={confirm !== org} />
      </form>
      {bad ? <p className="bad" role="alert">{bad}</p> : null}
    </section>
  );
}

export function OrgView({ me }: { me: Me }) {
  const { acts, org } = me;
  return (
    <>
      <Head title="조직" sub={(org.name || org.id) + " 조직을 내보내거나 지워요."} />
      {acts.export ? <Exporting org={org.id} /> : <p className="muted">내보내기는 조직 주인만 해요.</p>}
      {acts.erase ? <Erasing org={org.id} /> : <p className="muted">조직 지우기는 조직 주인(사람)만 해요.</p>}
    </>
  );
}
