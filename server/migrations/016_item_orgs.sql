-- 데우기: 새 파드는 받기 전에 항목이 있는 조직마다 항목 목록을 지어 둔다(배포 직후 첫 GET /v1/items가 1초를 넘었다, 운영 2026-12-17 16:42Z).
-- 데우기는 조직을 모르고 들어오니, 조직 행 보안을 그대로 두고 이 함수 하나로 항목이 있는 조직 id만 낸다(다른 칸은 내지 않는다).
-- 더하기만 한다(여러 번 돌려도 같다)
create or replace function neuron_item_orgs() returns setof text
language sql stable security definer set search_path = public as $$
  select distinct org_id from items order by org_id
$$;
revoke all on function neuron_item_orgs() from public;
grant execute on function neuron_item_orgs() to neuron_app;
