import { DemoPointer, RecordIcon, RepositoryAreaHead, WindowChrome } from "./demo-parts";

/**
 * 대표 자동 시연. 일곱 장면을 세 번 재생한 뒤 세 화면 요약(data-summary)을 남긴다. 장면 전환과 포인터는 playback/hero-player.ts가 움직인다.
 * 둘째·셋째 장면은 내 자산 「저장소 관리」의 「등록된 저장소」 행에서 분석을 요청하고 같은 행에서 결과를 본다(글자는 앱과 같다).
 * 동의 모달의 분석 안내는 고지 본문 첫 줄의 첫 문장만 옮기고 「⋯」로 줄였음을 보인다.
 * 화면 속 버튼·입력·탭은 그림이다(span). 누를 수 없고 어떤 요청도 보내지 않는다.
 * data-target·data-from·data-until 같은 속성은 playback/scene-renderer.ts가 읽는 시간표다.
 */
export function HeroDemo() {
  return (
    <section aria-label="대표 자동 시연" className="demo14 hero14 demo16" data-player="hero">
      <p className="brief-note27">이해를 돕기 위한 가상 예시입니다</p>
      <div className="stage14">
        <div aria-hidden="true" className="frame14" data-scene="0">
          <div className="app-window">
            <WindowChrome>
              GitHub 기록
            </WindowChrome>
            <div className="app-content">
              <h3>GitHub 작업 기록</h3>
              <div className="row-meta">
                <span>한 저장소 · 내가 기여한 기록</span>
                <span className="badge">공개 저장소</span>
              </div>
              <h3 className="repo-heading">sample-project</h3>
              <div className="work-row" data-read-from="700" data-read-until="2600">
                <RecordIcon label="변경 기록" />
                <div>
                  <b>요청 처리 로직 수정</b>
                  <div className="file-line">request-handler.ts</div>
                </div>
                <span className="commit">a1b2c3</span>
              </div>
              <div className="work-row" data-read-from="2800" data-read-until="5200">
                <RecordIcon label="변경 기록" />
                <div>
                  <b>중복 요청 테스트 수정</b>
                  <div className="file-line">request-handler.test.ts</div>
                </div>
                <span className="commit">d4e5f6</span>
              </div>
              <p className="note-strip">GitHub에 남긴 작업 기록에서 시작합니다.</p>
            </div>
          </div>
        </div>
        <div aria-hidden="true" className="frame14" data-scene="1">
          <div className="app-window">
            <WindowChrome>
              CatchU · 내 자산
            </WindowChrome>
            <div className="app-content rm-screen">
              <div className="rm-area">
                <RepositoryAreaHead />
                <div className="rm-row">
                  <b className="rm-name">sample-project</b>
                  <span className="rm-badge">○ 분석 전</span>
                  <span className="rm-actions">
                    <span className="secondary16" data-target="request">분석 요청</span>
                  </span>
                </div>
              </div>
              <div className="rm-dialog rm-keep" data-from="2450">
                <div className="rm-dialog-head">
                  <b>분석 요청</b>
                  <span className="rm-close">×</span>
                </div>
                <p className="rm-target">
                  <span data-until="6450">{"분석할 저장소: "}</span>
                  <span data-from="6450" data-until="7000">{"요청 중인 저장소: "}</span>
                  <span data-from="7000">{"저장소: "}</span>
                  <strong>sample-project</strong>
                </p>
                <div className="rm-states">
                  <div className="rm-keep" data-until="7000">
                    <div className="rm-notice">
                      <b>분석 안내</b>
                      <div className="rm-notice-text">
                        <p>{"이 동의는 지금 요청하는 분석 한 번에만 쓰입니다.\u00a0⋯"}</p>
                      </div>
                    </div>
                    <p className="rm-consent">[동의하고 분석 요청]을 누르면 위 안내에 동의하고 이 저장소의 분석을 요청합니다. 이 동의는 이번 요청에만 쓰입니다.</p>
                    <span className="action16" data-disable-after="6450" data-target="consent-request">
                      <span data-until="6450">동의하고 분석 요청</span>
                      <span data-from="6450">요청 중…</span>
                    </span>
                  </div>
                  <div className="rm-message rm-keep" data-from="7000">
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
        <div aria-hidden="true" className="frame14" data-scene="2">
          <div className="app-window">
            <WindowChrome>
              CatchU · 내 자산
            </WindowChrome>
            <div className="app-content">
              <div className="rm-area">
                <RepositoryAreaHead />
                <div className="rm-row">
                  <b className="rm-name">sample-project</b>
                  <span className="rm-badge" data-until="3800">… 분석 중</span>
                  <span className="rm-badge rm-success" data-from="3800">✓ 성공</span>
                  <span className="rm-actions">
                    <span className="rm-link rm-keep" data-from="3800" data-target="show-catches">캐치카드 보기</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div aria-hidden="true" className="frame14" data-scene="3">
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
              <p>상세 보기를 눌러 설명과 근거를 살펴보세요.</p>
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
                  <span className="detail-label22 detail-action28" data-target="detail-open">상세 보기 ›</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div aria-hidden="true" className="frame14" data-scene="4">
          <div className="app-window fact-detail33">
            <WindowChrome>
              CatchU · 캐치카드 상세
            </WindowChrome>
            <div className="app-content">
              <h3>request-handler.ts 코드 수정</h3>
              <div className="row-meta">
                <span className="badge">캐치카드</span>
                <span className="badge">미공개</span>
              </div>
              <div className="fact" data-read-from="500" data-read-until="2800">
                <span className="inline-label">기록에서 확인한 내용</span>
                <p>요청 처리 파일과 테스트 파일의 변경이 기록돼 있습니다.</p>
              </div>
              <div className="note-strip">한 저장소에서 내가 기여한 코드 변경을 작업 단위로 묶었습니다.</div>
              <div className="panel-title evidence-title">근거 기록</div>
              <div className="evidence-row" data-read-from="2900" data-read-until="4700">
                <div>
                  <b>요청 처리 변경 커밋</b>
                  <div className="file-line">request-handler.ts · a1b2c3</div>
                </div>
                <span className="source-open49">원본 근거 열기 ↗</span>
              </div>
              <div className="evidence-row" data-read-from="4800" data-read-until="6600">
                <div>
                  <b>관련 테스트</b>
                  <div className="file-line">request-handler.test.ts · d4e5f6</div>
                </div>
                <span className="source-open49">원본 근거 열기 ↗</span>
              </div>
              <p className="source-note49">원본 근거 열기는 GitHub를 새 탭으로 엽니다.</p>
            </div>
          </div>
        </div>
        <div aria-hidden="true" className="frame14" data-scene="5">
          <div className="app-window">
            <WindowChrome>
              CatchU · 공개 선택
            </WindowChrome>
            <div className="app-content">
              <h3>request-handler.ts 코드 수정</h3>
              <div className="catch-block">
                <div className="fact" data-read-from="400" data-read-until="3200">
                  <span className="inline-label">기록에서 확인한 내용</span>
                  <p>요청 처리 파일과 테스트 파일의 변경이 기록돼 있습니다.</p>
                </div>
                <div className="row-meta catch-meta">
                  <span>근거 2개</span>
                  <span>한 저장소 · 내가 기여한 기록</span>
                </div>
              </div>
              <div className="public-block">
                <div className="panel-title">공개 선택</div>
                <p data-until="5900">작업 사실과 나의 기여가 맞는지 본 뒤 공개하세요. 공개하기 전에는 나만 봅니다.</p>
                <p data-from="5900">공개한 캐치카드만 발행 · 언제든 다시 숨기기</p>
                <span className="switch-row">
                  <span className="switch-target" data-cursor-anchor="center" data-target="publish-switch">
                    <span className="switch-track" data-until="5900" />
                    <span className="switch-track on" data-from="5900" />
                  </span>
                  <span data-until="5900">미공개</span>
                  <span data-from="5900">공개 설정</span>
                </span>
              </div>
            </div>
          </div>
        </div>
        <div aria-hidden="true" className="frame14" data-scene="6">
          <div className="app-window">
            <WindowChrome>
              CatchU · 링크 공유
            </WindowChrome>
            <div className="app-content">
              <h3>공개한 캐치카드를 링크로 공유</h3>
              <div className="app-panel">
                <div className="panel-title">발행할 자료</div>
                <p>request-handler.ts 코드 수정 · 공개 캐치카드</p>
              </div>
              <div className="share-step49" data-from="0" data-until="1500">
                <span className="action16" data-target="issue">발행</span>
              </div>
              <div className="share-step49" data-from="1500">
                <span className="badge green">발행됨</span>
                <div className="url16">https://catchu.dev/s/[예시 토큰]</div>
                <span className="action16" data-target="copy">URL 복사</span>
                <div data-from="4050">
                  <div className="copied16">URL을 복사했습니다.</div>
                </div>
              </div>
              <div className="note-strip">선택한 자료는 발행 시점의 사본으로 공유됩니다.</div>
            </div>
          </div>
        </div>
        <div className="summary14" data-summary="">
          <div className="summary-trio">
            <div className="app-window summary-records33">
              <WindowChrome>
                01 · 작업 기록 연결·분석
              </WindowChrome>
              <div className="app-content mini-product22">
                <div className="mini-head22">
                  <b>sample-project</b>
                  <span className="badge">공개 저장소</span>
                </div>
                <p className="mini-caption22">한 저장소에서 내가 기여한 기록</p>
                <div className="records-scroll33" tabIndex={0} role="region" aria-label="sample-project 작업 기록 6개">
                  <div className="mini-record22 related-record33">
                    <RecordIcon />
                    <div>
                      <b>요청 처리 로직 수정</b>
                      <span>request-handler.ts · a1b2c3</span>
                    </div>
                  </div>
                  <div className="mini-record22 related-record33">
                    <RecordIcon />
                    <div>
                      <b>중복 요청 테스트 수정</b>
                      <span>request-handler.test.ts · d4e5f6</span>
                    </div>
                  </div>
                  <div className="mini-record22">
                    <RecordIcon />
                    <div>
                      <b>오류 응답 처리 보완</b>
                      <span>error-handler.ts · e7f8a9</span>
                    </div>
                  </div>
                  <div className="mini-record22">
                    <RecordIcon />
                    <div>
                      <b>입력값 검증 추가</b>
                      <span>request-validator.ts · b2c3d4</span>
                    </div>
                  </div>
                  <div className="mini-record22">
                    <RecordIcon />
                    <div>
                      <b>빈 입력 테스트 추가</b>
                      <span>request-validator.test.ts · c5d6e7</span>
                    </div>
                  </div>
                  <div className="mini-record22">
                    <RecordIcon />
                    <div>
                      <b>API 실행 안내 수정</b>
                      <span>README.md · f8a9b0</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="app-window">
              <WindowChrome>
                02 · 캐치카드와 근거 확인
              </WindowChrome>
              <div className="app-content mini-product22">
                <b className="mini-catch-title22">request-handler.ts 코드 수정</b>
                <p className="mini-fact22">요청 처리 파일과 테스트 파일의 변경이 기록돼 있습니다.</p>
                <div className="mini-evidence22">
                  <b>요청 처리 변경 커밋</b>
                  <span>request-handler.ts · a1b2c3</span>
                </div>
                <div className="mini-evidence22">
                  <b>관련 테스트</b>
                  <span>request-handler.test.ts · d4e5f6</span>
                </div>
                <p className="mini-caption22 mini-definition22">한 저장소의 내 코드 변경을 작업 단위로 묶었습니다. 원본은 GitHub 새 탭에서 엽니다.</p>
              </div>
            </div>
            <div className="app-window summary-share49">
              <WindowChrome>
                03 · 공개 선택·링크 공유
              </WindowChrome>
              <div className="app-content mini-product22">
                <b className="mini-catch-title22">request-handler.ts 코드 수정</b>
                <p className="mini-state49">
                  <span className="badge green">공개</span>
                </p>
                <p className="mini-fact22">내용이 맞는 캐치카드만 직접 선택해 공개했습니다.</p>
                <div className="mini-evidence22">
                  <b>공유 링크</b>
                  <span>https://catchu.dev/s/[예시 토큰]</span>
                </div>
                <p className="mini-caption22 mini-definition22">선택한 자료는 발행 시점의 사본으로 공유됩니다.</p>
              </div>
            </div>
          </div>
        </div>
        <DemoPointer />
      </div>
      <p className="caption14" data-caption="">GitHub에 남긴 작업 기록에서 시작합니다.</p>
      <span className="sr-only14">무음 자동 시연. 모션 감소 설정에서는 정적 요약을 제공합니다.</span>
    </section>
  );
}
