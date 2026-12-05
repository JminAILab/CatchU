// 기본 요약의 되풀이 조각 빼기(#698, src/ai-generation/copied-tail.ts). 기대 결과는 #698 완료 기준 1~7에서 가져왔다.
// 응답 모양은 2026-12-04에 합성 발행본으로 받아 둔 응답(바꿔 쓴 문장 뒤에 인용이 붙은 원문 조각이 따로 온 꼴)을 본떴다.
// 글은 모두 지어낸 글이다. 실제 Claude를 부르지 않는다.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { toProviderResponse } = require('../../dist/ai-generation/claude-citation-client');
const { createCheckedAiGenerationGate } = require('../../dist/ai-generation/checked-gate');
const { joinResponseLines } = require('../../dist/ai-generation/response-items');
const { FAKE_KEY, source, request, blockCitation, fragment, messageBody, jsonResponse, recordingFetch, captureLogs } = require('../u2/gate-fixtures.cjs');

const ORDER_LINE = '주문이 2만 건을 넘자 목록의 뒤쪽 페이지가 3초 넘게 걸렸습니다.';
const PR_LINE = 'PR 제목: "주문 목록 조회를 커서 방식으로 바꾼다"';
const cite = (text, start = 0) => [blockCitation(0, start, start + 1, text)];

/**
 * 기본 요약처럼 되풀이 조각 빼기를 켜고 줄로 잇는다. [줄 글, 그 줄의 인용 수].
 * nextLine은 인용한 줄의 다음 줄이고, 인용한 줄은 인용 글 한 줄로 둔다(게이트는 둘 다 인용 문서로 채운다).
 */
const joined = (content, dropCopiedTails = true, nextLine = null) =>
  joinResponseLines(toProviderResponse(messageBody(content)), { dropCopiedTails, citedLinesOf: (citation) => ({ lines: [citation.citedText ?? ''], next: nextLine }) })
    .map((line) => [line.text, line.citations.length]);

test('완료 기준 1·2: 바꿔 쓴 문장 뒤에 따로 온 원문 조각은 글에서 빠지고, 인용은 그 줄에 남는다', () => {
  assert.deepEqual(joined([
    fragment(`- 작성자는 "${ORDER_LINE}"라고 적었다. `), fragment(ORDER_LINE, cite(ORDER_LINE)),
    fragment('\n- 기록된 PR 제목에 "주문 목록 조회를 커서 방식으로 바꾼다"가 있다. '), fragment(PR_LINE, cite(PR_LINE)),
  ]), [[`- 작성자는 "${ORDER_LINE}"라고 적었다.`, 1], ['- 기록된 PR 제목에 "주문 목록 조회를 커서 방식으로 바꾼다"가 있다.', 1]]);
});

test('켜지 않으면(질의응답·JD·U1 경로) 조각을 그대로 잇는다', () => {
  const content = [fragment(`- 작성자는 "${ORDER_LINE}"라고 적었다. `), fragment(ORDER_LINE, cite(ORDER_LINE))];
  assert.deepEqual(joined(content, false), [[`- 작성자는 "${ORDER_LINE}"라고 적었다. ${ORDER_LINE}`, 1]]);
});

test('원문 조각 뒤의 부호도 함께 빠지고, 원문의 떨어진 두 곳을 조각 둘로 옮긴 글도 뺀다(완료 기준 3)', () => {
  const second = '결제사가 같은 알림을 두 번 보내 포인트가 두 번 쌓인 일이 있었습니다.';
  assert.deepEqual(joined([
    fragment('- 작성자는 목록이 3초 넘게 걸렸고 포인트가 두 번 쌓인 일이 있었다고 적었다. '),
    fragment(`"${ORDER_LINE}`, cite(ORDER_LINE)), fragment('" '), fragment(second, cite(second, 1)), fragment('.'),
  ]), [['- 작성자는 목록이 3초 넘게 걸렸고 포인트가 두 번 쌓인 일이 있었다고 적었다.', 2]]);
  // 인용 둘이 한 조각에 붙고, 여러 줄 인용 글(줄바꿈 없이 이어 옴)을 공백을 넣어 옮겨도 같다
  assert.deepEqual(joined([
    fragment('- 작성자는 배포 스크립트를 고치고 테스트를 더했다고 적었다. '),
    fragment('배포 스크립트 수정 테스트 추가', [blockCitation(0, 1, 3, '배포 스크립트 수정테스트 추가')]),
  ]), [['- 작성자는 배포 스크립트를 고치고 테스트를 더했다고 적었다.', 1]]);
});

test('인용한 줄의 둘째 문장이나 따옴표로 여는 줄을 첫머리부터 옮긴 조각도 빼고, 문장 가운데부터 옮긴 조각은 그대로다', () => {
  const photo = '휴대폰으로 찍은 사진을 그대로 올리면 업로드가 자주 실패했습니다. 브라우저에서 먼저 크기를 줄여 보내도록 고쳤습니다.';
  const second = '브라우저에서 먼저 크기를 줄여 보내도록 고쳤습니다.';
  assert.deepEqual(joined([fragment('- 작성자는 브라우저에서 사진 크기를 줄여 보내도록 고쳤다고 적었다. '), fragment(second, cite(photo))]),
    [['- 작성자는 브라우저에서 사진 크기를 줄여 보내도록 고쳤다고 적었다.', 1]]);
  // 둘째 문장의 가운데부터 옮겼다
  const middle = '먼저 크기를 줄여 보내도록 고쳤습니다.';
  assert.deepEqual(joined([fragment('- 작성자는 사진 크기를 줄여 보내도록 고쳤다고 적었다. '), fragment(middle, cite(photo))]),
    [[`- 작성자는 사진 크기를 줄여 보내도록 고쳤다고 적었다. ${middle}`, 1]]);
  // 인용한 줄이 여는 따옴표로 시작한다
  const quoted = '"주문 목록이 느리다"는 문의가 하루 열 건 넘게 왔습니다.';
  assert.deepEqual(joined([fragment('- 작성자는 주문 목록이 느리다는 문의가 하루 열 건 넘게 왔다고 적었다. '), fragment(quoted, cite(quoted))]),
    [['- 작성자는 주문 목록이 느리다는 문의가 하루 열 건 넘게 왔다고 적었다.', 1]]);
});

test('항목 전체가 원문이거나 남는 앞 글이 10자 미만이면 그대로다(완료 기준 4). 옮긴 조각이 10자 미만이어도 그대로다', () => {
  assert.deepEqual(joined([fragment('- '), fragment(ORDER_LINE, cite(ORDER_LINE))]), [[`- ${ORDER_LINE}`, 1]]);
  // 남는 앞 글: 9자는 그대로, 꼭 10자는 뺀다
  const line = '목록 조회가 3초 걸렸습니다.';
  const [nine, ten] = ['목록 조회 3초.', '목록 조회가 3초.'];
  assert.deepEqual([nine.length, ten.length], [9, 10]);
  assert.deepEqual(joined([fragment(`- ${nine} `), fragment(line, cite(line))]), [[`- ${nine} ${line}`, 1]]);
  assert.deepEqual(joined([fragment(`- ${ten} `), fragment(line, cite(line))]), [[`- ${ten}`, 1]]);
  // 옮긴 조각(따옴표·끝 부호를 뗀 글): 9자는 그대로, 꼭 10자는 뺀다
  const paid = '결제 서버 장애 대응 완료';
  const head = '- 작성자는 결제 서버 장애 대응을 맡았다. ';
  const [copy9, copy10] = ['결제 서버 장애대', '결제 서버 장애 대'];
  assert.deepEqual([copy9.length, copy10.length], [9, 10]);
  assert.deepEqual(joined([fragment(head), fragment(copy9, cite(paid))]), [[`${head}${copy9}`, 1]]);
  assert.deepEqual(joined([fragment(head), fragment(copy10, cite(paid))]), [[head.trimEnd(), 1]]);
});

test('빼면 한 문장이 끊기는 항목은 그대로다(완료 기준 5)', () => {
  // 원문 조각이 문장 가운데에 있다(앞 글의 따옴표 안)
  const inside = [fragment('- 작성자는 "'), fragment(ORDER_LINE, cite(ORDER_LINE)), fragment('"라고 적었다.')];
  assert.deepEqual(joined(inside), [[`- 작성자는 "${ORDER_LINE}"라고 적었다.`, 1]]);
  // 앞 글이 문장을 맺지 않았다: PDF에서 줄이 바뀐 문장의 뒤 줄을 인용했다(「우간다」에서 자르면 리뷰가 든 꼴이 된다)
  const wrapped = '현지 교사 교육과 봉사 활동을 이끌었습니다.';
  assert.deepEqual(joined([fragment('- 작성자는 교육 봉사단 단원으로 우간다 '), fragment(wrapped, cite(wrapped, 1))]),
    [[`- 작성자는 교육 봉사단 단원으로 우간다 ${wrapped}`, 1]]);
  // 인용한 줄의 가운데부터 옮겼다
  const line = '저는 우간다에서 교육 프로그램을 운영했습니다.';
  assert.deepEqual(joined([fragment('- 작성자는 우간다에서 교육 프로그램을 운영했다고 적었다. '), fragment('교육 프로그램을 운영했습니다.', cite(line))]),
    [['- 작성자는 우간다에서 교육 프로그램을 운영했다고 적었다. 교육 프로그램을 운영했습니다.', 1]]);
  // 앞 글의 곧은 큰따옴표가 열린 채다
  assert.deepEqual(joined([fragment('- 작성자는 "목록이 3초 넘게 걸렸다. '), fragment(ORDER_LINE, cite(ORDER_LINE))]),
    [[`- 작성자는 "목록이 3초 넘게 걸렸다. ${ORDER_LINE}`, 1]]);
});

test('인용이 바꿔 쓴 문장에 붙었거나 인용 없는 항목(완료 기준 6), 되풀이가 아닌 원문 조각은 그대로다', () => {
  const paraphrase = '주문 목록 조회를 커서 방식으로 바꾸는 변경이 병합되었다';
  assert.deepEqual(joined([fragment('- '), fragment(paraphrase, cite(PR_LINE)), fragment('.')]), [[`- ${paraphrase}.`, 1]]);
  assert.deepEqual(joined([fragment('- 작성자는 꾸준히 협업했다고 적었다. 주문 서버 장애 대응을 맡았습니다.')]),
    [['- 작성자는 꾸준히 협업했다고 적었다. 주문 서버 장애 대응을 맡았습니다.', 0]]);
  // 틀 낱말 「작성자」만 겹친다: 앞 글이 같은 말을 하지 않았으니 원문 조각이 요약의 내용이다
  const line = '주문 서버 장애 대응을 맡았습니다.';
  assert.deepEqual(joined([fragment('- 작성자는 다음 경험을 적었다. '), fragment(line, cite(line))]), [[`- 작성자는 다음 경험을 적었다. ${line}`, 1]]);
  // 인용 글이 없으면(블록 범위가 아닌 인용 등) 견줄 수 없어 그대로다
  assert.deepEqual(joined([fragment(`- 작성자는 "${ORDER_LINE}"라고 적었다. `), fragment(ORDER_LINE, [{ ...blockCitation(0, 0, 1), cited_text: null }])]),
    [[`- 작성자는 "${ORDER_LINE}"라고 적었다. ${ORDER_LINE}`, 1]]);
});

test('한 조각이 줄을 넘으면 원문을 옮긴 줄만 고치고 다음 항목과 인용 수는 그대로다', () => {
  assert.deepEqual(joined([
    fragment(`- 작성자는 "${ORDER_LINE}"라고 적었다. `), fragment(`${ORDER_LINE}\n- 작성자는 꾸준히 협업했다`, cite(ORDER_LINE)),
  ]), [[`- 작성자는 "${ORDER_LINE}"라고 적었다.`, 1], ['- 작성자는 꾸준히 협업했다', 0]]);
});

test('인용한 줄이 목록 기호로 시작하면 기호 뒤부터 옮긴 조각도 뺀다', () => {
  for (const marker of ['- ', '• ', '(1) ', '① ', '1) ']) {
    const listed = `${marker}주문 서버 장애 대응을 맡아 복구 시간을 줄였습니다.`;
    assert.deepEqual(joined([fragment('- 작성자는 주문 서버 장애 대응을 맡아 복구 시간을 줄였다고 적었다. '), fragment('주문 서버 장애 대응을 맡아 복구 시간을 줄였습니다.', cite(listed))]),
      [['- 작성자는 주문 서버 장애 대응을 맡아 복구 시간을 줄였다고 적었다.', 1]], marker);
  }
});

// PDF에서 문장 가운데서 줄이 바뀐 원문(지어낸 글). 모델이 첫 줄만 인용하고 문장은 다음 줄까지 옮길 때가 있다.
const WRAP_LINE = '이 구조로 바꾼 뒤 배송 조회 API 평균 응답 시간이 800ms에서 120ms로 줄었고,';
const WRAP_NEXT = '같은 기간 오류율도 2.1%에서 0.3%로 낮아졌습니다. 이후 팀원과 장애 대응 문서를 정리했습니다.';
const WRAP_HEAD = '- 작성자는 배송 조회 API 응답 시간이 800ms에서 120ms로, 오류율이 2.1%에서 0.3%로 낮아졌다고 적었다.';
const WRAP_COPY = `${WRAP_LINE} 같은 기간 오류율도 2.1%에서 0.3%로 낮아졌습니다.`;

test('인용한 줄이 문장 가운데서 끝나면 다음 줄의 첫 문장 끝까지 옮긴 조각도 빼고, 그 너머까지 옮겼거나 다음 줄이 다른 항목이면 그대로다', () => {
  assert.deepEqual(joined([fragment(`${WRAP_HEAD} `), fragment(WRAP_COPY, cite(WRAP_LINE))], true, WRAP_NEXT), [[WRAP_HEAD, 1]]);
  // 다음 줄의 첫 문장 가운데까지 옮겼어도 뺀다
  const partial = `${WRAP_LINE} 같은 기간 오류율도 2.1%에서 0.3%로`;
  assert.deepEqual(joined([fragment(`${WRAP_HEAD} `), fragment(partial, cite(WRAP_LINE))], true, WRAP_NEXT), [[WRAP_HEAD, 1]]);
  // 다음 줄의 둘째 문장까지 옮겼다: 인용 상자에 보이지 않는 글이 더 사라지므로 그대로다
  const beyond = `${WRAP_COPY} 이후 팀원과`;
  assert.deepEqual(joined([fragment(`${WRAP_HEAD} `), fragment(beyond, cite(WRAP_LINE))], true, WRAP_NEXT), [[`${WRAP_HEAD} ${beyond}`, 1]]);
  // 다음 줄을 모르면(줄이 없음, 빈 줄 뒤, 다른 쪽) 그대로다
  assert.deepEqual(joined([fragment(`${WRAP_HEAD} `), fragment(WRAP_COPY, cite(WRAP_LINE))], true, null), [[`${WRAP_HEAD} ${WRAP_COPY}`, 1]]);
  // 인용한 줄이 문장을 맺었다(「.」, 「…줄였습니다」처럼 어미로 끝남): 다음 줄은 다른 문장이다
  for (const closed of ['이 구조로 바꾼 뒤 배송 조회 API 평균 응답 시간이 800ms에서 120ms로 줄었습니다.', '이 구조로 바꾼 뒤 배송 조회 API 평균 응답 시간을 800ms에서 120ms로 줄였습니다']) {
    const copy = `${closed} 같은 기간 오류율도 2.1%에서 0.3%로 낮아졌습니다.`;
    assert.deepEqual(joined([fragment(`${WRAP_HEAD} `), fragment(copy, cite(closed))], true, WRAP_NEXT), [[`${WRAP_HEAD} ${copy}`, 1]], closed);
  }
  // 다음 줄이 목록 기호·항목 번호로 시작한다
  for (const listed of ['- 같은 기간 오류율도 2.1%에서 0.3%로 낮아졌습니다.', '2) 같은 기간 오류율도 2.1%에서 0.3%로 낮아졌습니다.']) {
    const copy = `${WRAP_LINE} ${listed}`;
    assert.deepEqual(joined([fragment(`${WRAP_HEAD} `), fragment(copy, cite(WRAP_LINE))], true, listed), [[`${WRAP_HEAD} ${copy}`, 1]], listed);
  }
});

function gateWith(responses) {
  const recorder = recordingFetch(responses);
  return createCheckedAiGenerationGate({ apiKey: FAKE_KEY, fetch: recorder.fetch });
}

test('게이트: 기본 요약만 원문 조각을 빼고 인용 상자의 원문(quote)은 그대로 두며, 질의응답은 그대로다(완료 기준 2·7)', async (t) => {
  captureLogs(t);
  const content = [fragment(`- 작성자는 "${ORDER_LINE}"라고 적었다. `), fragment(ORDER_LINE, cite(ORDER_LINE))];
  const sources = [source({ sourceId: 'mat-1', sourceKind: 'AUTHOR_MATERIAL', text: `${ORDER_LINE}\n커서 방식으로 바꿨습니다.` })];
  const summary = await gateWith([jsonResponse(messageBody(content))]).generate(request({ feature: 'BASE_SUMMARY', sources }));
  assert.deepEqual(summary.items.map((item) => [item.kind, item.text, item.citations.map((citation) => citation.quote)]),
    [['CITED', `작성자는 "${ORDER_LINE}"라고 적었다.`, [ORDER_LINE]]]);
  const qna = await gateWith([jsonResponse(messageBody(content))]).generate(request({ feature: 'QNA', sources, userText: '어떤 문제가 있었나요?' }));
  assert.deepEqual(qna.items.map((item) => item.text), [`작성자는 "${ORDER_LINE}"라고 적었다. ${ORDER_LINE}`]);
});

test('게이트: 다음 줄은 인용 문서에서 원문에 빈 줄 없이 이어진 줄만 보고, 인용 상자는 인용한 줄만 보인다', async (t) => {
  captureLogs(t);
  const content = [fragment(`${WRAP_HEAD} `), fragment(WRAP_COPY, cite(WRAP_LINE))];
  const summary = (text) => gateWith([jsonResponse(messageBody(content))])
    .generate(request({ feature: 'BASE_SUMMARY', sources: [source({ sourceId: 'pdf-3', sourceKind: 'AUTHOR_MATERIAL', text })] }));
  const joinedLines = await summary(`${WRAP_LINE}\r\n${WRAP_NEXT}`);
  assert.deepEqual(joinedLines.items.map((item) => [item.text, item.citations.map((citation) => citation.quote)]),
    [[WRAP_HEAD.slice(2), [WRAP_LINE]]]);
  const blankBetween = await summary(`${WRAP_LINE}\n\n${WRAP_NEXT}`);
  assert.deepEqual(blankBetween.items.map((item) => item.text), [`${WRAP_HEAD.slice(2)} ${WRAP_COPY}`]);
});

test('게이트: 여러 줄을 인용했으면 마침표 없이 끝난 줄 다음 줄의 첫머리부터 옮긴 조각도 빼고, 다음 줄 첫 문장 끝 뒤의 닫는 괄호까지 본다', async (t) => {
  captureLogs(t);
  const summary = (text, content) => gateWith([jsonResponse(messageBody(content))])
    .generate(request({ feature: 'BASE_SUMMARY', sources: [source({ sourceId: 'pdf-1', sourceKind: 'AUTHOR_MATERIAL', text })] }));
  // 이력서 줄처럼 마침표 없이 끝난 첫 줄 뒤, 둘째 줄의 처음부터 옮겼다
  const resume = ['2021~2023 결제 서비스 백엔드 개발', '주문 API 설계와 결제 연동을 맡아 결제 실패율을 낮췄습니다.'];
  const head = '- 작성자는 주문 API 설계와 결제 연동을 맡아 결제 실패율을 낮췄다고 적었다.';
  const second = await summary(resume.join('\n'), [fragment(`${head} `), fragment(resume[1], [blockCitation(0, 0, 2, resume.join(''))])]);
  assert.deepEqual(second.items.map((item) => [item.text, item.citations.map((citation) => citation.quote)]), [[head.slice(2), [resume.join('\n')]]]);
  // 둘째 줄의 가운데부터 옮겼으면 그대로다
  const middle = '결제 연동을 맡아 결제 실패율을 낮췄습니다.';
  const kept = await summary(resume.join('\n'), [fragment(`${head} `), fragment(middle, [blockCitation(0, 0, 2, resume.join(''))])]);
  assert.deepEqual(kept.items.map((item) => item.text), [`${head.slice(2)} ${middle}`]);
  // 다음 줄의 첫 문장이 괄호 안에서 끝났다: 닫는 괄호까지가 첫 문장이다
  const pdf = ['결제 서버를 나눈 뒤 주문 API 평균 응답 시간을 800ms에서 120ms로', '단축 완료.) 오류율도 2.1%에서 0.3%로 낮아졌습니다.'];
  const copied = `${pdf[0]} 단축 완료.)`;
  const pdfHead = '- 작성자는 결제 서버를 나눠 주문 API 평균 응답 시간을 120ms로 단축했다고 적었다.';
  const closed = await summary(pdf.join('\n'), [fragment(`${pdfHead} `), fragment(copied, [blockCitation(0, 0, 1, pdf[0])])]);
  assert.deepEqual(closed.items.map((item) => item.text), [pdfHead.slice(2)]);
});
