// 기본 요약 항목 글의 되풀이된 원문 빼기(#698, src/rag-answer/summary-repeats.ts). 순수 함수 시험이라 DB·게이트를 쓰지 않는다.
// 기대 결과는 이슈 #698 「해결 완료 기준」이다. 자료 원문과 항목 글은 모두 지어낸 글이다.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { dropCopiedSourceText, REPEAT_MIN_LENGTH } = require('../../dist/rag-answer/summary-repeats');

const BODY_ID = 'item-text/body';
const PAGE_ID = 'item-pdf/pages[3]';
/** 텍스트 자료 본문 하나(문단 둘). */
const BODY = '관심 분야는 클라우드와 네트워크 운영입니다. 시스템이 안정적으로 돌아가게 관리하는 일에 관심이 있습니다.\n\n'
  + '대학에서 산업공학을 공부했고, 지금은 보안 교육 과정에 참여하고 있습니다.';
/** PDF 한 쪽. 문장 가운데서 줄이 바뀐다. */
const PAGE = '3.5 구조 개편 \n이 실측에 따라 11월 5일에 분석 그래프에서 위험 재평가 \n단계를 제거했습니다. 새 구조는 근거를 먼저 만듭니다. \n'
  + '후보는 무제안이 늘어 기준선보다 낮아 선별에서 탈락했습니다. \n실험 입력은 모두 합성 사례로 만들었습니다. ';

const source = (sourceId, text) => ({ sourceId, sourceKind: 'AUTHOR_MATERIAL', text,
  location: { publishedItemId: sourceId.split('/')[0], fieldPath: sourceId.split('/')[1], charStart: 0, charEnd: text.length, pdfPage: null },
  catchEvidenceUrls: [] });
const SOURCES = [source(BODY_ID, BODY), source(PAGE_ID, PAGE)];

/** 인용이 붙은 항목 하나(C-01 GatedItem). 인용한 근거를 차례로 준다. */
const cited = (text, ...sourceIds) => ({ kind: 'CITED', text, jdRole: null, citations: sourceIds.map((sourceId) => ({ sourceId,
  quote: '인용 원문', location: { publishedItemId: sourceId.split('/')[0], fieldPath: sourceId.split('/')[1], charStart: 0, charEnd: 5,
    pdfPage: null }, sourceLabel: '작성자 자료 원문' })) });

test('바꿔 쓴 문장 뒤에 인용한 자료 원문을 그대로 다시 붙인 항목은 바꿔 쓴 문장만 남기고 인용은 그대로 둔다', () => {
  const item = cited('작성자는 관심 분야가 클라우드와 네트워크 운영이라고 적었다 관심 분야는 클라우드와 네트워크 운영입니다.', BODY_ID);
  const before = structuredClone(item);
  const result = dropCopiedSourceText(item, SOURCES);
  assert.equal(result.text, '작성자는 관심 분야가 클라우드와 네트워크 운영이라고 적었다');
  assert.deepEqual({ ...result, text: before.text }, before, '글 말고는 바뀌지 않는다(인용·종류)');
  assert.deepEqual(item, before, '받은 항목을 고치지 않는다');
});

test('바꿔 쓴 문장을 마침표로 맺었거나 둘이어도 뒤의 원문만 뺀다', () => {
  assert.equal(dropCopiedSourceText(
    cited('작성자는 관심 분야가 운영이라고 적었습니다. 관심 분야는 클라우드와 네트워크 운영입니다.', BODY_ID), SOURCES).text,
  '작성자는 관심 분야가 운영이라고 적었습니다.');
  assert.equal(dropCopiedSourceText(
    cited('작성자는 산업공학을 공부했다 지금은 보안 교육을 받는다고 적었다 대학에서 산업공학을 공부했고, 지금은 보안 교육 과정에 참여하고 있습니다.',
      BODY_ID), SOURCES).text,
  '작성자는 산업공학을 공부했다 지금은 보안 교육을 받는다고 적었다');
});

test('옮긴 부분이 원문의 떨어진 두 곳이나 인용한 두 근거를 이어 붙인 것이어도 뺀다', () => {
  assert.equal(dropCopiedSourceText(
    cited('작성자는 운영에 관심이 있고 산업공학을 공부했다고 적었다 관심 분야는 클라우드와 네트워크 운영입니다. '
      + '대학에서 산업공학을 공부했고, 지금은 보안 교육 과정에 참여하고 있습니다.', BODY_ID), SOURCES).text,
  '작성자는 운영에 관심이 있고 산업공학을 공부했다고 적었다');
  assert.equal(dropCopiedSourceText(
    cited('작성자는 운영에 관심이 있고 새 구조를 만들었다고 적었다 관심 분야는 클라우드와 네트워크 운영입니다. 새 구조는 근거를 먼저 만듭니다.',
      BODY_ID, PAGE_ID), SOURCES).text,
  '작성자는 운영에 관심이 있고 새 구조를 만들었다고 적었다');
});

test('PDF에서 줄이 바뀐 문장을 공백으로 이어 옮긴 글도 원문으로 본다', () => {
  assert.equal(dropCopiedSourceText(
    cited('11월에 구조를 개편해 위험 재평가 단계를 없앴다고 기록했다 이 실측에 따라 11월 5일에 분석 그래프에서 위험 재평가 단계를 제거했습니다.',
      PAGE_ID), SOURCES).text,
  '11월에 구조를 개편해 위험 재평가 단계를 없앴다고 기록했다');
});

test('글 전체가 원문 그대로인 항목은 바꾸지 않는다', () => {
  const item = cited('관심 분야는 클라우드와 네트워크 운영입니다. 시스템이 안정적으로 돌아가게 관리하는 일에 관심이 있습니다.', BODY_ID);
  assert.equal(dropCopiedSourceText(item, SOURCES), item);
});

test('한 문장의 끝부분만 원문과 같은 항목은 바꾸지 않는다(떼면 문장이 끊긴다)', () => {
  for (const text of [
    '작성자는 구조를 개편하면서 분석 그래프에서 위험 재평가 단계를 제거했습니다.', // 문장이 끝난 자리가 없다
    '작성자가 적은 대로 새 후보는 기준선보다 낮아 선별에서 탈락했습니다.', // 「보다」는 문장 끝이 아니다
    '작성자는 실험 입력을 전부 다 합성 사례로 만들었습니다.', // 홀로 쓴 「다」는 문장 끝이 아니다
  ]) {
    const item = cited(text, PAGE_ID);
    assert.equal(dropCopiedSourceText(item, SOURCES), item, text);
  }
});

test('옮긴 부분이나 남는 글이 짧으면 바꾸지 않는다', () => {
  const shortCopy = cited('작성자는 관심 분야를 운영이라고 적었다 운영입니다.', BODY_ID);
  assert.ok('운영입니다.'.length < REPEAT_MIN_LENGTH);
  assert.equal(dropCopiedSourceText(shortCopy, SOURCES), shortCopy);
  const shortRest = cited('그렇다 관심 분야는 클라우드와 네트워크 운영입니다.', BODY_ID);
  assert.ok('그렇다'.length < REPEAT_MIN_LENGTH);
  assert.equal(dropCopiedSourceText(shortRest, SOURCES), shortRest);
});

test('그 항목이 인용하지 않은 근거의 글과 같은 부분은 빼지 않는다', () => {
  const text = '11월에 구조를 고쳤다고 기록했다 관심 분야는 클라우드와 네트워크 운영입니다.';
  const item = cited(text, PAGE_ID);
  assert.equal(dropCopiedSourceText(item, SOURCES), item);
  assert.equal(dropCopiedSourceText(cited(text, 'item-gone/body'), SOURCES).text, text, '근거 목록에 없는 인용');
});

test('인용이 없는 항목(AI 해석)은 바꾸지 않는다', () => {
  const item = { kind: 'AI_INTERPRETATION', jdRole: null, citations: [],
    text: '작성자는 관심 분야가 클라우드와 네트워크 운영이라고 적었다 관심 분야는 클라우드와 네트워크 운영입니다.' };
  assert.equal(dropCopiedSourceText(item, SOURCES), item);
});
