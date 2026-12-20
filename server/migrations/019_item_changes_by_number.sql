-- 쓴 이 남기기: 확인표로 쓴 바꿈에 그 번호를 남긴다(옛 by 칸은 열쇠 범위 그대로). 더하기만 한다(여러 번 돌려도 같다)
alter table item_changes add column if not exists by_number text;
