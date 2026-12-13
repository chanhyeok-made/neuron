-- 수명 쓸기(걸음 7b): 쓸기는 조직을 모르고 들어와 버리기 제안을 켠 조직을 찾는다. 그래서 조직의 수명 항목(lifecycle:memory) 한 줄만 모든 조직에 읽기로 연다
-- (몸은 수명 일수와 제안 켬뿐이다). 다른 항목은 그대로 제 조직만 읽는다. 쓸기가 조직을 고른 뒤의 읽기·제안은 그 조직으로 한다
drop policy if exists lifecycle_sweep on items;
create policy lifecycle_sweep on items for select using (kind = 'lifecycle' and id = 'lifecycle:memory');
