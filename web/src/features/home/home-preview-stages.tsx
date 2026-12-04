import { Ico } from "./home-icons";

/**
 * 홈 기능 미리보기의 그림(시안 2026-12-02의 홈 시연 장면). 모두 조작되지 않는 그림이고 예시 글자다.
 * 실제 자료·API를 읽지 않는다. 움직임은 `home-pc.module.css`의 `data-a` 규칙이 맡는다.
 * 틀(이름·설명·재생 단추)은 `home-previews.tsx`가 그린다.
 */

export function NotesStage() {
  return (
    <>
      <div className="hd-folder s-notes">
        <span className="hd-ftab">
          <Ico name="folder" />sample/demo-api</span>
        <div className="hd-notes">
          <span className="cn n1" data-tone="pub" data-a="lift">
            <span className="cn-in">
              <span className="hd-nt">결제 중복 방지</span>
              <span className="as-badges">
                <span className="cb">
                  <Ico name="world" />공개 설정</span>
              </span>
            </span>
          </span>
          <span className="cn" data-tone="pri">
            <span className="cn-in">
              <span className="hd-nt">쿠폰 중복 사용 방지</span>
              <span className="as-badges">
                <span className="cb">
                  <Ico name="lock" />미공개</span>
              </span>
            </span>
          </span>
          <span className="cn" data-tone="pub">
            <span className="cn-in">
              <span className="hd-nt">주문 상태 동기화</span>
              <span className="as-badges">
                <span className="cb">
                  <Ico name="world" />공개 설정</span>
                <span className="cb warn mismatch">
                  <Ico name="alert-triangle" />불일치 표시됨</span>
              </span>
            </span>
          </span>
          <span className="cn" data-tone="pub">
            <span className="cn-in">
              <span className="hd-nt">중복 행 제거 검사 추가</span>
              <span className="as-badges">
                <span className="cb">
                  <Ico name="world" />공개 설정</span>
              </span>
            </span>
          </span>
          <span className="cn" data-tone="pri">
            <span className="cn-in">
              <span className="hd-nt">테스트 자동화</span>
              <span className="as-badges">
                <span className="cb">
                  <Ico name="lock" />미공개</span>
              </span>
            </span>
          </span>
          <span className="cn" data-tone="pub">
            <span className="cn-in">
              <span className="hd-nt">로그인 실패 안내 문구 통일</span>
              <span className="as-badges">
                <span className="cb">
                  <Ico name="world" />공개 설정</span>
              </span>
            </span>
          </span>
        </div>
        <span className="hd-cursor" data-a="cur1">
          <Ico name="pointer" />
        </span>
      </div>
      </>
  );
}

export function DetailStage() {
  return (
    <>
      <div className="hd-win">
        <span className="hd-ttl">결제 중복 방지</span>
        <span className="hd-row">
          <span className="hd-lbl">근거</span>
          <span className="hd-eg">시연용 예시</span>
        </span>
        <span className="hd-ev">
          <span>같은 주문의 결제 요청이 반복되면 기존 처리 결과를 반환하도록 수정했습니다.</span>
          <span>중복 요청 시 결제가 한 번만 처리되는지 확인하는 테스트를 추가했습니다.</span>
        </span>
        <span className="hd-row">
          <span className="hd-lbl">공개 선택</span>
          <span className="hd-switch sp" />
        </span>
      </div>
      </>
  );
}

export function DescriptionStage() {
  return (
    <>
      <div className="hd-win">
        <span className="hd-lbl">작성자 설명</span>
        <span className="hd-field">같은 결제가 두 번 접수되지 않게 요청 식별값을 먼저 확인했습니다.</span>
        <span className="hd-btn pri">저장</span>
      </div>
      </>
  );
}

export function TextStage() {
  return (
    <>
      <div className="hd-win">
        <span className="hd-lbl">제목</span>
        <span className="hd-field">프로젝트 회고</span>
        <span className="hd-lbl">본문</span>
        <span className="hd-field" style={{ minHeight: 66 }}>
          <span className="hd-type" data-a="t1">결제 흐름을 맡아 중복 접수를 막았습니다.</span>
          <span className="hd-type" data-a="t2">배운 점과 아쉬운 점을 정리했습니다.<span className="hd-caret" data-a="caret" />
          </span>
        </span>
        <span className="hd-btn pri" data-a="save">저장</span>
      </div>
      </>
  );
}

export function PdfStage() {
  return (
    <>
      <div className="hd-win hd-pdf">
        <span className="hd-drop">
          <Ico name="upload" />PDF 올리기<span className="hd-btn">파일 선택</span>
        </span>
        <span className="hd-row hd-file">
          <Ico name="file-type-pdf" />
          <b>sample.pdf</b>
          <span className="hd-btn sp">
            <Ico name="external-link" />원본 보기</span>
        </span>
      </div>
      </>
  );
}

export function FlowStage() {
  return (
    <>
      <div>
        <div className="hd-steps4">
          <span className="hd-step" data-a="s1">
            <i>1</i>자료 선택</span>
          <span className="hd-step" data-a="s2">
            <i>2</i>순서 변경</span>
          <span className="hd-step" data-a="s3">
            <i>3</i>프리셋 저장</span>
          <span className="hd-step" data-a="s4">
            <i>4</i>발행</span>
        </div>
        <div className="hd-flow">
          <div className="hd-win hd-col" data-a="ringA">
            <span className="hd-lbl">자료 구성하기</span>
            <div className="hd-list">
              <span className="hd-item">
                <span className="hd-chk on" data-a="c1">
                  <Ico name="check" />
                </span>결제 중복 방지<small>캐치카드</small>
              </span>
              <span className="hd-item">
                <span className="hd-chk on" data-a="c2">
                  <Ico name="check" />
                </span>프로젝트 회고<small>텍스트</small>
              </span>
              <span className="hd-item">
                <span className="hd-chk" />sample.pdf<small>PDF</small>
              </span>
            </div>
          </div>
          <Ico name="arrow-right" />
          <div className="hd-win hd-col" data-a="ringB">
            <span className="hd-lbl">담긴 자료와 순서</span>
            <div className="hd-list">
              <span className="hd-slot">
                <span className="hd-num">1</span>
                <span className="hd-item" data-a="r1">프로젝트 회고<Ico name="grip" />
                </span>
              </span>
              <span className="hd-slot">
                <span className="hd-num">2</span>
                <span className="hd-item" data-a="r2">결제 중복 방지<Ico name="grip" />
                </span>
              </span>
            </div>
            <span className="hd-row">
              <span className="hd-btn pri" data-a="sv">저장</span>
              <span className="hd-ok" data-a="svok">저장했습니다.</span>
            </span>
          </div>
          <Ico name="arrow-right" />
          <div className="hd-win hd-col" data-a="ringC">
            <span className="hd-lbl">저장한 프리셋으로 발행</span>
            <span className="hd-btn pri" data-a="pb">발행</span>
            <div className="hd-done" data-a="lk">
              <b>
                <Ico name="circle-check" />발행됨</b>
              <span className="hd-url">https://catchu.example/s/sample<small>검토용 예시 주소</small>
              </span>
              <span className="hd-row">
                <span className="hd-btn" data-a="cp">
                  <Ico name="copy" />URL 복사</span>
                <span className="hd-ok" data-a="cpok">URL을 복사했습니다.</span>
              </span>
            </div>
          </div>
        </div>
      </div>
      </>
  );
}
