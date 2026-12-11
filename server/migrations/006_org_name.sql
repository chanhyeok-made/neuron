-- 스스로 만든 조직(걸음 5b 첫 조각): 사람이 붙인 이름을 둔다. 더하기만 하고(빈 값 허용), 이름이 빈 옛 조직은 id로 읽힌다.
alter table orgs add column if not exists name text;
