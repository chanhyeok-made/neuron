-- 문 열쇠: 문서 하나에 새 행 더하기와 그 문서·바로 아래 행 읽기만 되는 열쇠(바깥 서비스가 제보 같은 열린 문에 쓴다). 더하기만 한다(여러 번 돌려도 같다)
alter table keys add column if not exists door text;
