import { DemoPointer, RepositoryAreaHead, WindowChrome } from "./demo-parts";

/**
 * 기능 1 스크롤 시연(「등록된 저장소」 행의 분석 요청 → 동의 모달 → 같은 행의 분석 상태 → 캐치카드 목록).
 * 저장소 관리 요소의 글자는 앱(features/repository-management/, analysis-request/)과 같다. 저장소를 고르는 단계는 없다.
 * 동의 모달의 분석 안내는 고지 본문 두 줄의 첫 문장만 옮기고 「⋯」로 줄였음을 보인다.
 * 화면 속 버튼·입력·탭은 그림이다(span). 누를 수 없고 어떤 요청도 보내지 않는다.
 * data-target·data-from·data-until 같은 속성은 playback/scene-renderer.ts가 읽는 시간표다.
 * rm-keep은 감춰진 동안에도 자리를 지켜(보이지만 않음) 모달이 열리거나 상태가 바뀌어도 창 크기가 그대로다.
 */
export function RecordsDemo() {
  return (
    <section aria-label="기능 01 스크롤 시연" className="demo14 demo16 scroll-demo36" data-player="records">
      <div className="stage14">
        <div aria-hidden="true" className="frame14" data-scene="0">
          <div className="app-window">
            <WindowChrome>
              CatchU · 내 자산
            </WindowChrome>
            <div className="app-content rm-screen">
              <div className="rm-area">
                <RepositoryAreaHead refresh={<span className="secondary16">상태 새로고침</span>} />
                <div className="rm-row">
                  <b className="rm-name">sample-project</b>
                  <span className="rm-badge">○ 분석 전</span>
                  <span className="rm-actions">
                    <span className="secondary16" data-target="request">분석 요청</span>
                  </span>
                </div>
              </div>
              <div className="rm-dialog rm-keep" data-from="2050">
                <div className="rm-dialog-head">
                  <b>분석 요청</b>
                  <span className="rm-close">×</span>
                </div>
                <p className="rm-target">
                  <span data-until="12500">{"분석할 저장소: "}</span>
                  <span data-from="12500" data-until="13500">{"요청 중인 저장소: "}</span>
                  <span data-from="13500">{"저장소: "}</span>
                  <strong>sample-project</strong>
                </p>
                <div className="rm-states">
                  <div className="rm-keep" data-until="13500">
                    <div className="rm-notice">
                      <b>분석 안내</b>
                      <div className="rm-notice-text">
                        <p>{"이 동의는 지금 요청하는 분석 한 번에만 쓰입니다.\u00a0⋯"}</p>
                        <p>{"읽은 기록에서 본인 작업을 묶고 근거 링크를 붙여 캐치카드로 만듭니다.\u00a0⋯"}</p>
                      </div>
                    </div>
                    <p className="rm-consent">[동의하고 분석 요청]을 누르면 위 안내에 동의하고 이 저장소의 분석을 요청합니다. 이 동의는 이번 요청에만 쓰입니다.</p>
                    <span className="action16" data-disable-after="12500" data-target="consent-request">
                      <span data-until="12500">동의하고 분석 요청</span>
                      <span data-from="12500">요청 중…</span>
                    </span>
                  </div>
                  <div className="rm-message rm-keep" data-from="13500">
                    <p>분석 요청을 접수했습니다. 분석이 끝난 것은 아닙니다.</p>
                  </div>
                </div>
                <div className="rm-dialog-foot">
                  <span className="secondary16">닫기</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div aria-hidden="true" className="frame14" data-scene="1">
          <div className="app-window">
            <WindowChrome>
              CatchU · 내 자산
            </WindowChrome>
            <div className="app-content">
              <div className="rm-area">
                <RepositoryAreaHead refresh={<span className="secondary16" data-target="refresh-status">상태 새로고침</span>} />
                <p className="rm-reload rm-keep" data-from="4200" data-until="4900">저장소 상태를 다시 불러오고 있습니다.</p>
                <div className="rm-row">
                  <b className="rm-name">sample-project</b>
                  <span className="rm-badge" data-until="4900">… 분석 중</span>
                  <span className="rm-badge rm-success" data-from="4900">✓ 성공</span>
                  <span className="rm-actions">
                    <span className="rm-link rm-keep" data-from="4900" data-target="show-catches">캐치카드 보기</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div aria-hidden="true" className="frame14" data-scene="2">
          <div className="app-window">
            <WindowChrome>
              CatchU · 내 자산
            </WindowChrome>
            <div className="app-content">
              <h3>내 캐치카드</h3>
              <div className="row-meta">
                <span>저장소 · sample-project</span>
                <span>1개의 캐치카드</span>
              </div>
              <p>카드를 눌러 설명과 근거를 자세히 살펴보세요.</p>
              <div className="app-panel">
                <div className="row-meta">
                  <b>sample-project</b>
                  <span className="badge">미공개</span>
                </div>
                <h3>
                  <span className="title-action18">request-handler.ts 코드 수정</span>
                </h3>
                <p>요청 처리 파일과 테스트 파일의 변경이 기록돼 있습니다.</p>
                <div className="row-meta">
                  <span>근거 2개</span>
                  <span>상세 보기 ↗</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="summary14" data-summary="">
          <div className="app-window">
            <WindowChrome>
              CatchU · 내 자산
            </WindowChrome>
            <div className="app-content">
              <h3>내 캐치카드</h3>
              <div className="row-meta">
                <span>저장소 · sample-project</span>
                <span>1개의 캐치카드</span>
              </div>
              <p>카드를 눌러 설명과 근거를 자세히 살펴보세요.</p>
              <div className="app-panel">
                <div className="row-meta">
                  <b>sample-project</b>
                  <span className="badge">미공개</span>
                </div>
                <h3>
                  <span className="title-action18">request-handler.ts 코드 수정</span>
                </h3>
                <p>요청 처리 파일과 테스트 파일의 변경이 기록돼 있습니다.</p>
                <div className="row-meta">
                  <span>근거 2개</span>
                  <span>상세 보기 ↗</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <DemoPointer />
      </div>
      <p className="caption14" data-caption="">관련 기록을 가리켜 확인합니다</p>
      <span className="sr-only14">무음 스크롤 시연. 모션 감소 설정에서는 정적 요약을 제공합니다.</span>
    </section>
  );
}
