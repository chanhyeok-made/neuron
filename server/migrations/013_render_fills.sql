-- 그리기 채우기 세기(공개 묶음 3): 그리기를 받을 때마다 사본 파일을 어느 길로 채웠나(package 옛 길만·same·differs·unread)를 날마다 조직마다 센다.
-- 옛 길(서버 꾸러미)을 걷는 조건(모든 조직에 받는 줄, package·differs·unread 0)을 이 줄로 잰다. render_days처럼 날마다 한 줄로 모은다.
create table if not exists render_fills (
  org_id text not null references orgs(id),
  day date not null,
  fill text not null check (fill in ('package', 'same', 'differs', 'unread')),
  n integer not null default 0,
  primary key (org_id, day, fill)
);

alter table render_fills enable row level security;
alter table render_fills force row level security;
drop policy if exists org_own on render_fills;
create policy org_own on render_fills using (org_id = current_setting('neuron.org', true)) with check (org_id = current_setting('neuron.org', true));

grant select, insert, update on render_fills to neuron_app;

-- 조직 지우기가 새 표도 지운다
create or replace function neuron_erase_org() returns integer
language plpgsql security definer set search_path = public as $$
declare
  org text := current_setting('neuron.org', true);
  n integer := 0;
  c integer;
  t text;
begin
  if org is null or org = '' then raise exception 'neuron.org가 정해지지 않았어요'; end if;
  foreach t in array array['render_fills', 'bundle_receipts', 'bundle_items', 'bundle_versions', 'bundles', 'proposal_votes', 'events', 'proposal_due', 'proposals', 'member_numbers', 'roles', 'invites',
    'policy_lines', 'links', 'item_changes', 'items', 'keys', 'render_days', 'members', 'scopes'] loop
    execute format('delete from %I where org_id = $1', t) using org;
    get diagnostics c = row_count;
    n := n + c;
  end loop;
  delete from orgs where id = org;
  get diagnostics c = row_count;
  return n + c;
end $$;
revoke all on function neuron_erase_org() from public;
grant execute on function neuron_erase_org() to neuron_app;
