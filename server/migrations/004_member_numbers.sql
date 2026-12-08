-- 전화망 번호로 부르기(걸음 2.5, 에이전트 로그인): 전화망 확인표(assertion)의 sub(번호)가 어느 조직의 어느 구성원인가는 사실로 둔다.
-- 번호 하나가 여러 조직의 구성원일 수 있다(조직마다 한 줄). 확인표에는 조직이 없어서, 번호 하나로 제 줄만 보는 길을 열쇠처럼 둔다(neuron.number).
create table if not exists member_numbers (
  org_id text not null references orgs(id),
  number text not null check (number ~ '^[0-9a-f]{16}$'),
  who text not null,
  primary key (org_id, number),
  unique (org_id, who),
  foreign key (org_id, who) references members(org_id, who)
);

alter table member_numbers enable row level security;
alter table member_numbers force row level security;
drop policy if exists number_own on member_numbers;
create policy number_own on member_numbers
  using (org_id = current_setting('neuron.org', true) or number = current_setting('neuron.number', true))
  with check (org_id = current_setting('neuron.org', true));

grant select, insert, update, delete on member_numbers to neuron_app;
