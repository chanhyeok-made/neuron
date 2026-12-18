-- 데우기 고침: 016의 neuron_item_orgs()는 표 주인으로 돌지만 items는 FORCE 행 보안이라 주인도 org_own(neuron.org)을 따라 0줄을 냈다
-- (운영 2026-12-18 03:00Z 데우기 로그가 조직 0개). 시험(pglite)은 슈퍼유저로 돌아 행 보안을 건너 이 틈을 못 봤다.
-- 표 주인(이 마이그레이션을 돌리는 역할)에게만 items 읽기를 모두 연다. 주인은 이미 FORCE를 끌 수 있어 새로 얻는 힘이 없고,
-- 앱 역할 neuron_app은 그대로 제 조직만 본다. 쓰기·지우기 정책(org_own)은 그대로다.
-- 더하기만 한다(여러 번 돌려도 같다)
drop policy if exists owner_read on items;
create policy owner_read on items for select to current_user using (true);
