-- 관계 줄(설계 판 2 1절): 항목 사이의 이름 붙은 줄. 어디서(항목)·관계 이름·어디로(id)와, 기대는 판(to_rev, 없으면 판을 따지지 않음).
-- 어디로는 이 조직에 없는 id여도 된다(다른 사본·공개 묶음의 의도를 가리킨다). 어디서는 이 조직의 항목이어야 한다.
create table if not exists links (
  org_id text not null references orgs(id),
  from_id text not null,
  name text not null,
  to_id text not null,
  to_rev integer,
  primary key (org_id, from_id, name, to_id),
  foreign key (org_id, from_id) references items(org_id, id)
);

alter table links enable row level security;
alter table links force row level security;
drop policy if exists org_own on links;
create policy org_own on links using (org_id = current_setting('neuron.org', true)) with check (org_id = current_setting('neuron.org', true));

grant select, insert, update, delete on links to neuron_app;
