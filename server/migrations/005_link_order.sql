-- 관계 줄의 차례(걸음 2 새 그리기): 원천의 관계 칸은 가리킨 것들의 차례도 사실이다(그린 글의 "구체화하는 원칙" 차례 등).
-- 항목에서 나가는 줄을 통째로 쓸 때 준 차례(0부터)를 둔다. 더하기만 하고(빈 값 허용), 이 칸이 빈 옛 줄은 이름·가리킨 id 차례로 읽힌다.
alter table links add column if not exists position integer;
