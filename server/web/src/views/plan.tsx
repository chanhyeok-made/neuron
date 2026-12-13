/** 플랜: 칸마다 쓴 양·한도·닿았나(서버가 정한 me.plan). 한도에 닿아도 알리기만 하고 쓰기를 막지 않는다 */
import { Banner } from "@astryxdesign/core/Banner";
import type { Me } from "../api";
import { Grid, Head, Muted, Tag } from "../ui";
import { lineName, lineUnit } from "../words";

const n = (v: number | null, unit: string) => (v === null ? <Muted>한도 없음</Muted> : v.toLocaleString("ko-KR") + unit);
export function PlanView({ me }: { me: Me }) {
  const p = me.plan;
  return (
    <>
      <Head title="플랜" sub={p.known ? p.name + " 플랜이에요. 한도에 닿으면 알리기만 하고 쓰기를 막지 않아요." : undefined} />
      {p.known ? null : <div role="alert"><Banner status="error" title={"이 조직의 플랜(" + p.id + ")을 서버가 몰라요"} description="한도를 셀 수 없어 쓴 양만 보여요." /></div>}
      <Grid caption="플랜 쓴 양" rows={p.lines} rowKey={(l) => l.id} cols={[
        { name: "칸", key: true, get: (l) => <b>{lineName(l.id)}</b> },
        { name: "쓴 양", num: true, get: (l) => n(l.used, lineUnit(l.id)) },
        { name: "한도", num: true, get: (l) => n(l.limit, lineUnit(l.id)) },
        { name: "상태", get: (l) => (l.reached ? <Tag label="닿음" tone="warn" /> : l.limit === null ? null : <Tag label="여유" />) },
      ]} />
      <p className="muted">플랜을 바꾸는 길은 아직 웹에 없어요. 바꿀 일이 있으면 운영에 부탁해요.</p>
    </>
  );
}
