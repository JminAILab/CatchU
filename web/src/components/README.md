# 공통 브랜드·타이포·상태 스타일

[#680](https://github.com/JminAILab/CatchU/issues/680)의 첫 적용 범위다. [PR #676의 시안](../../../docs/design/2026-12-02-mobile-proposal/README.md)에서 브랜드 자산과 글꼴을 가져오고 기존 서비스 컴포넌트에 연결한다. 시안의 모의 인증·저장·발행 코드는 사용하지 않는다.

- `app/globals.css`: Paperlogy 400·500·600·700·800과 PC 글자 크기 하한을 정의한다. 라이선스는 `public/fonts/paperlogy/Paperlogy-OFL.txt`다. 로컬 파일을 사용하며 `font-display: swap`으로 다운로드 중에도 기존 대체 글꼴을 표시한다.
- `--font-min`: 760px 이상에서 17px, 그 미만에서 0px다. 각 CSS의 `max(기존 크기, var(--font-min))`가 하한만 올린다. 제목의 큰 크기·굵기·행간은 유지한다. 새 크기를 지정할 때도 이 규칙을 사용한다. 화면별 디자인은 각 기능의 CSS Modules에서 이 정책을 재사용한다.
- `public/brand/`: 파란 도토리·흰 C·투명 배경 로고. 800×177 워드마크, 256×256 심벌, 16·32px 탭 아이콘이다. 머리글·바닥글은 원본 비율로 표시한다. 아이콘 링크의 정본은 `app/layout.tsx`의 `metadata.icons` 한 곳이다. 운영 HTML은 `/brand/catchu-icon-blue-16.png`·`/brand/catchu-icon-blue-32.png`를 참조하며 shortcut도 16px PNG를 사용한다. 자동 아이콘 파일(`app/favicon.ico`·`app/icon.png`)은 두지 않는다.
- `header/`: 기존 링크·수신자 비링크 브랜드·프로필 메뉴 동작을 유지한다. PC 760~900px에서만 메뉴 간격을 줄여 커진 글자가 서로 침범하지 않게 한다.
- `auth/`: Google 전용 4색 G와 흰 버튼은 첫 렌더부터 CSS로 적용한다. 로그인 제어·진행 중 차단·실패 안내의 동작과 의미는 바꾸지 않는다.
- `status/`: 로딩·빈 목록·조회 실패를 구분하는 기존 역할과 재시도 콜백을 유지한다. 오류의 붉은 색과 `role="alert"`, 로딩의 `role="status"`를 보존한다.

소개 화면도 공통 브랜드·글꼴·PC 크기와 Google 버튼을 사용한다. 계정 화면의 PC 카드·입력 배치는 `auth.module.css`의 `.accountPage` 아래에서만 적용한다. 소개 시연 제어·문구, PDF 전용 선택 버튼, 모바일 전용 배치는 바꾸지 않는다. #677의 문구 작업과 중복하지 않는다.

## 로컬 확인

최종 시안 `78231e0`과 병합 서비스의 화면·상태별 차이, 의도적으로 유지한 항목은 [#680 대조표](design-audit-680.md)에 정리한다. PC 공통 색상·헤더 폭과 계정 행동/입력 스타일을 보완하며, 모바일 값·실제 인증/저장 계약은 유지한다. 실제 검증 판본과 결과는 해당 후속 PR에 기록한다.

`web/`에서 `npm ci`, `npm run dev`를 실행한다. `/`와 `/login`은 서비스 화면이며 `/preview/common`은 실제 공통 컴포넌트에 모의 상태·콜백을 넣은 개발 전용 화면이다. 이 미리보기는 배포 빌드에서 404다.

제품의 Google 버튼은 `.env.example`의 `NEXT_PUBLIC_AUTH_SESSION_INTEGRATION=true` 설정을 사용한다. 외부 OAuth·실제 계정 검증과, 로컬 API 미실행으로 확인하는 연결 실패 안내를 구분한다. 검증 결과·명령·판본·미검증 환경은 적용 PR에 기록한다. Mac Safari와 실제 휴대 기기 검증을 화면 폭 검사로 대신하지 않는다.
