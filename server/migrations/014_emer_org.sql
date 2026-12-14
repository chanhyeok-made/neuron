-- 조직 정본 걸음 4: 조직(구성원·역할)의 정본은 Emer 계정 층(전화망 /org)이고 neuron은 사본을 둔다.
-- 이어진 Emer 조직(emer_org), 사본이 마지막으로 맞춘 판(emer_rev, 비면 아직 읽지 않음), Emer에서 지워진 때(emer_gone_at: 데이터는 지우지 않고 들어오기만 막는다).
-- 더하기만 한다(여러 번 돌려도 같다). Emer 조직 하나에 neuron 조직은 하나다.
alter table orgs add column if not exists emer_org text;
alter table orgs add column if not exists emer_rev bigint;
alter table orgs add column if not exists emer_gone_at timestamptz;
create unique index if not exists orgs_emer_org on orgs(emer_org) where emer_org is not null;

-- 확인표의 orgs 줄은 Emer 조직 id로 온다: 아직 사본에 번호가 없는 조직(Emer에서 새로 든 구성원)을 찾는 길.
-- 조직 행 보안은 정한 조직만 보이게 하므로 이 함수 하나로 Emer id → neuron 조직 id만 낸다(다른 칸은 내지 않는다)
create or replace function neuron_org_of_emer(e text) returns text
language sql stable security definer set search_path = public as $$
  select id from orgs where emer_org = e
$$;
revoke all on function neuron_org_of_emer(text) from public;
grant execute on function neuron_org_of_emer(text) to neuron_app;
