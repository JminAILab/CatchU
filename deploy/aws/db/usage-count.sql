-- 실제 이용 수 세기(docs/CatchU_측정_숫자.md 5절, #566). 읽기만 한다. db-admin.sh가 RDS 관리자로 한 트랜잭션 안에서 실행한다.
--   bash deploy/aws/scripts/db-admin.sh deploy/aws/db/usage-count.sql
-- 아래 SELECT 넷은 문서 5절의 것 그대로다. 더한 것은 셋이다.
--   1) SET TRANSACTION READ ONLY: 이 실행에서는 어떤 값도 바꿀 수 없게 한다. 바꾸는 문장이 섞여도 실패하고 되돌려진다.
--   2) SET LOCAL ROLE catchu_migrator: 표를 가진 계정으로 읽는다. RDS 관리자는 슈퍼유저가 아니어서 표를 직접 읽을 수
--      있는지 확인된 적이 없다. 관리자가 이 계정으로 바꾸는 것은 roles.sql이 같은 방법으로 이미 한 일이다.
--      LOCAL이라 이 트랜잭션이 끝나면 풀린다.
--   3) \echo: 결과가 어느 조회의 것인지 알아보는 이름표.
-- 결과에는 개수와 분석의 끝난 상태 값만 나온다. 회원을 알아볼 수 있는 값(계정 주소·회원 ID·저장소 이름)은 고르지 않는다.
-- 2026-12-15(한국 시간) EKS 운영 DB에서 실행해 성공했다. 센 값은 문서 5절 「센 값」에 있다.
SET TRANSACTION READ ONLY;
SET LOCAL ROLE catchu_migrator;

\echo '== 1. members'
-- 회원 수(지금 남아 있는 회원)
SELECT count(*) AS members FROM member_account;

\echo '== 2. analysis requests (LIVE) by final state'
-- 실제 분석 수: 끝난 상태별, 분석한 회원 수
SELECT a.processing, count(*) AS requests, count(DISTINCT r.member_id) AS members
  FROM analysis_request r JOIN analysis_attempt a ON a.attempt_id = r.current_attempt_id
 WHERE a.source_mode = 'LIVE' GROUP BY a.processing ORDER BY a.processing;

\echo '== 3. catches'
-- Catch 수와 Catch가 있는 회원 수
SELECT count(*) AS catches, count(DISTINCT owner_id) AS members FROM catch_asset;

\echo '== 4. publications'
-- 발행 수와 발행한 회원 수
SELECT count(*) AS publications, count(DISTINCT member_id) AS members FROM publication;
