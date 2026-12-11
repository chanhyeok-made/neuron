-- 사람 초대(걸음 5b): 초대 하나는 사실로 둔다(누가·어떤 계정 이름·어떤 역할로·언제까지, 받았으면 언제 어느 번호가, 거뒀으면 언제).
-- "열려 있나"는 저장하지 않고 이 사실과 지금 시각에서 계산한다. 초대 글(원문)은 만들 때 한 번만 돌려주고 해시만 둔다.
-- 받는 사람은 아직 조직이 없어서, 들고 온 초대 글의 해시 하나로 제 줄만 보는 길을 열쇠처럼 둔다(neuron.invite).
create table if not exists invites (
  org_id text not null references orgs(id),
  id text not null,
  token_hash text not null unique,
  who text not null,
  role text not null check (role in ('owner', 'admin', 'edit', 'read')),
  by text,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by text,
  revoked_at timestamptz,
  primary key (org_id, id)
);

alter table invites enable row level security;
alter table invites force row level security;
drop policy if exists invite_own on invites;
create policy invite_own on invites
  using (org_id = current_setting('neuron.org', true) or token_hash = current_setting('neuron.invite', true))
  with check (org_id = current_setting('neuron.org', true));

grant select, insert, update on invites to neuron_app;
