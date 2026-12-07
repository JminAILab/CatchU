# Claude 연결 화면 — 12월 intent U6

Claude가 보낸 승인 화면(`/profile/claude/authorize`)과 회원의 연결 관리 화면(`/profile/claude`). 기준: U6 [기능 명세](../../../../aidlc/spaces/default/intents/260925-intent-12/construction/u6-claude-mcp/functional-design/functional-spec.md) W2·W6·S21, [업무 규칙](../../../../aidlc/spaces/default/intents/260925-intent-12/construction/u6-claude-mcp/functional-design/rules.md) BR3·BR7, api [Claude 연결 안내](../../../../api/docs/claude-mcp.md).

| 파일 | 하는 일 |
|---|---|
| `claude-connection.ts` | 문구, 쿼리 읽기, 상태 조회·승인·취소·복사·해제의 요청과 결과 판정. 화면 없는 함수 |
| `use-connection-lookup.ts` | 두 화면이 함께 쓰는 연결 상태 조회. 세션·재조회별로 읽고 이전 세션의 응답은 쓰지 않는다 |
| `claude-authorize-view.tsx` | 승인 화면 표시(상태 없음) |
| `claude-authorize-screen.tsx` | 승인 화면의 쿼리 읽기, 요청과 그 뒤 이동 |
| `claude-connection-view.tsx` | 연결 관리 표시(상태 없음) |
| `claude-connection-panel.tsx` | 연결 관리의 복사, 해제 요청과 그 뒤 처리 |
| `claude-connection.module.css` | 두 화면의 스타일 |

승인 화면:

- 쿼리는 브라우저에서 `window.location.search`로만 읽는다. 필수 값이 없거나 돌아갈 주소가 http(s)가 아니면 요청 없이 오류를 보인다. 그 주소를 믿을지는 api가 다시 확인한다.
- 상태가 `NONE`이면 동의 안내를, 그 밖이면 재승인 안내를 돌아갈 주소의 호스트와 함께 보이고, 둘 다 "직접 시작한 연결이 아니면 취소하세요"를 보인다. Claude가 스스로 적은 `clientName`은 쓰지 않는다. 값은 React 텍스트로만 그린다.
- 상태 조회가 실패하면 동의 여부를 모르는 채 안내를 고르지 않는다. 조회 실패 안내와 [다시 불러오기]만 보이고 승인·취소 버튼을 두지 않는다.
- 승인·취소는 회원 토큰으로 `fetch`하고 응답의 `redirectTo`가 http(s) 주소일 때만 `window.location.assign`으로 이동한다. 쿼리의 주소로 직접 이동하지 않는다. 동의 안내를 보였을 때만 `consent: true`를 보낸다.
- `MCP_CONSENT_REQUIRED`면 동의 안내로 바꾸고 회원이 다시 누르게 한다. 그 밖의 실패는 안내만 보이고 어디로도 이동하지 않으며 자동으로 다시 보내지 않는다. 이동하면 버튼을 막아 둔 채 끝낸다.

연결 관리 화면:

- 복사 주소는 api의 `mcpUrl` 그대로이고 web이 만들지 않는다. 복사 실패도 표시한다.
- [전체 연결 해제] → 확인창 → `DELETE /v1/me/mcp-connection`. 204만 성공이고 성공하면 상태를 다시 읽는다. 실패와 결과 불명은 각각 다른 안내를 보이고 다시 보내지 않는다.
- 해제 버튼은 상태와 상관없이 둔다. `NONE`이어도 승인만 하고 교환하지 않은 코드를 지울 수 있고 반복해도 204다.
- 조회 중과 조회 실패를 `NONE`으로 보이지 않는다.

주소는 `/profile/claude*`이므로 기존 회원 가드가 로그인 뒤 같은 쿼리로 돌려보낸다. 헤더는 web 전체의 보안 헤더를 그대로 쓴다.

## PC 후속 디자인 — #680

PC(760px 이상)에만 최대 720px 카드, 연결 상태/주소 구획과 경고·확인 배경을 적용한다. 관리·승인 화면의 동의 문구, alert/status, 복사·해제·승인 요청과 모바일 배치는 유지한다.

기준은 [디자인 자료](../../../../docs/design/2026-12-02-mobile-proposal/README.md)다. 실제 기기·Mac Safari 검증은 화면 폭 모의 검사와 구분하며 적용 PR에 결과를 남긴다.

## 낭독·초점 보완 — #680

2026-12-07 NVDA 청취에서 복사·해제 안내가 자동으로 들리지 않고 초점이 문서로 빠졌다. 해제 확인은 모달이 아니라 화면 안에 끼워 넣는 상자다.

- 안내는 미리 둔 낭독 자리에 글자만 넣는다: 복사 성공(`role="status"`), 해제 확인 상자(`aria-live="polite"`), 해제 완료(`role="status"`). 자리와 글자를 함께 넣으면 읽히지 않았다. 다시 복사하면 지웠다가 넣는다. 오류는 `role="alert"`로 따로 알린다.
- 확인 상자가 열려도 [전체 연결 해제] 버튼을 그대로 두고 **초점을 옮기지 않는다**. 방금 넣은 [취소]로 초점을 옮겼더니 NVDA의 탐색 위치는 [해제하기]에 있었고, Enter가 탐색 위치의 버튼을 눌러 취소하려던 해제가 실행됐다(12-07 로컬 재현의 이벤트 기록). 초점과 탐색 위치가 같은 버튼에 남으면 Enter는 상자를 닫을 뿐이다. [취소]·[해제하기]는 Tab으로 간다.
- 상자가 닫히면(Esc·[취소]·다시 누르기·해제 성공·실패) 초점을 [전체 연결 해제]로 되돌린다. 이 버튼에 `aria-expanded`는 두지 않는다. 두었을 때 Esc로 닫은 직후 NVDA가 「확장됨」으로 읽었고, 초점을 한 화면 늦게 돌려도 Esc에서는 그대로였다. 열림은 확인 문구의 낭독으로 알린다. 해제에 성공해 상태를 다시 읽는 동안에도 이 구획은 화면에 남긴다.
- 보내는 중에는 확인 상자의 두 버튼을 `disabled`가 아니라 `aria-disabled`로 막고 누름을 무시한다. `disabled`는 방금 누른 버튼의 초점을 문서로 떨어뜨린다.

## 리뷰 보완 — #685

PC 연결 상태는 글자·기호가 있는 둥근 표지로 표시한다. 전체 연결 해제는 제목과 「캐치카드와 자료는 삭제되지 않습니다」 설명이 있는 별도 상자로 구분하며 확인·실행 절차는 유지한다. 760px 미만의 기존 배치는 유지한다.
