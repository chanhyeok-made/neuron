-- 주입 요청 세기(걸음 5d): 그리기(POST /v1/renders)를 받은 날마다 조직의 요청 수를 하나 둔다. 플랜 한도의 "주입 요청 수"는 최근 30일 합이다.
-- 요청 하나마다 줄을 두지 않고 날마다 하나로 모은다(세션마다 부르는 길이라 줄이 끝없이 늘지 않게). 지난 날 줄은 다시 바뀌지 않는다.
create table if not exists render_days (
  org_id text not null references orgs(id),
  day date not null,
  n integer not null default 0,
  primary key (org_id, day)
);

alter table render_days enable row level security;
alter table render_days force row level security;
drop policy if exists org_own on render_days;
create policy org_own on render_days using (org_id = current_setting('neuron.org', true)) with check (org_id = current_setting('neuron.org', true));

grant select, insert, update on render_days to neuron_app;
