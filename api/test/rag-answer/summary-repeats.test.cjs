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
/** PDF 한 쪽(같은 PDF의 n쪽). */
const page = (n, text, file = 'item-pdf') => {
  const pdfSource = source(`${file}/pages[${n}]`, text);
  return { ...pdfSource, location: { ...pdfSource.location, pdfPage: n } };
};

/** 근거 ID별 글. 인용 상자의 글(quote)을 따로 주지 않으면 그 근거의 글 전체를 인용한 것으로 본다. */
const TEXTS = { [BODY_ID]: BODY, [PAGE_ID]: PAGE };

/**
 * 인용이 붙은 항목 하나(C-01 GatedItem). 인용마다 근거 ID나 [근거 ID, 인용 상자의 글, 근거의 글]을 차례로 준다.
 * 인용 범위(location)는 근거의 글에서 인용 상자의 글이 처음 나오는 자리다. 근거의 글을 주지 않으면 TEXTS의 글, 그것도 없으면 인용 상자의 글로 본다.
 */
const cited = (text, ...refs) => ({ kind: 'CITED', text, jdRole: null, citations: refs.map((ref) => {
  const [sourceId, quote, sourceText] = Array.isArray(ref) ? ref : [ref, TEXTS[ref]];
  const charStart = (sourceText ?? TEXTS[sourceId] ?? quote).indexOf(quote);
  assert.ok(charStart >= 0, `인용 상자의 글은 근거의 글에 있다: ${quote}`);
  return { sourceId, quote, location: { publishedItemId: sourceId.split('/')[0], fieldPath: sourceId.split('/')[1], charStart,
    charEnd: charStart + quote.length, pdfPage: null }, sourceLabel: '작성자 자료 원문' };
}) });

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
  // 항목이 원문 한 문장으로 시작해도, 그 뒤의 글이 원문이 아닌 자리에서는 멈추지 않고 뒤의 되풀이를 뺀다
  assert.equal(dropCopiedSourceText(cited('관심 분야는 클라우드와 네트워크 운영입니다. '
    + '작성자는 시스템을 안정적으로 관리하는 일에 관심이 있다고 적었다 시스템이 안정적으로 돌아가게 관리하는 일에 관심이 있습니다.', BODY_ID), SOURCES).text,
  '관심 분야는 클라우드와 네트워크 운영입니다. 작성자는 시스템을 안정적으로 관리하는 일에 관심이 있다고 적었다');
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
  // 근거 둘을 통째로 인용하고 두 인용 글을 차례로 옮겼다(앞 조각이 근거 글의 끝에서 끝난다)
  const [first, second] = ['item-a/body', 'item-b/body'];
  const pair = [source(first, '결제 서버를 나눠 주문 API 응답 시간을 줄였습니다.'), source(second, '주문 API 오류율을 2.1%에서 0.3%로 낮췄습니다.')];
  const head = '작성자는 결제 서버를 나눠 주문 API 응답 시간과 오류율을 줄였다고 적었다';
  assert.equal(dropCopiedSourceText(cited(`${head} ${pair[0].text} ${pair[1].text}`, [first, pair[0].text, pair[0].text],
    [second, pair[1].text, pair[1].text]), pair).text, head);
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
  for (const [sourceText, quote, itemText] of [
    // 원문의 떨어진 두 곳을 이었다. 뒤의 문장만 보면 되풀이 같지만 떼면 요약 문장이 남지 않는다
    ['배포 시간을 40분에서 8분으로 줄였습니다.\n\n그 밖에 로그 수집을 정리했습니다.\n\n배포 시간이 줄어 하루 배포 횟수가 늘었습니다.', undefined,
      '배포 시간을 40분에서 8분으로 줄였습니다. 배포 시간이 줄어 하루 배포 횟수가 늘었습니다.'],
    // 원문의 세 곳을 차례를 바꿔 잇고 마침표를 더했다
    ['800ms에서 120ms로 줄였습니다\n결제 모듈을 맡았습니다. 테스트 커버리지를\n82%로 올렸습니다.', '결제 모듈을 맡았습니다. 테스트 커버리지를',
      '82%로 올렸습니다. 800ms에서 120ms로 줄였습니다. 테스트 커버리지를 82%로 올렸습니다.'],
    // 원문의 두 줄을 차례를 바꿔 이었다. 글 전체로 보면 남는 조각(「커버리지를 올렸」)이 10자보다 짧아 원문으로 보이지 않지만,
    // 자르는 자리의 앞 글이 원문 한 줄이다
    ['결제 모듈을 맡았습니다. 테스트 커버리지를 82%로 올렸습니다.\n커버리지를 올렸습니다.\n', undefined,
      '커버리지를 올렸습니다. 테스트 커버리지를 82%로 올렸습니다.'],
    // 같은 줄을 마침표를 더해 두 번 옮겼다. 자르는 자리의 앞 글은 더한 마침표 때문에 원문으로 보이지 않지만,
    // 글 전체는 원문 조각(앞 줄 끝의 「습니다.」부터 둘째 조각)으로 나뉜다
    ['배포 도구를 만들었습니다.\n배포 시간을 40분에서 8분으로 줄였습니다\n', '배포 시간을 40분에서 8분으로 줄였습니다',
      '배포 시간을 40분에서 8분으로 줄였습니다. 배포 시간을 40분에서 8분으로 줄였습니다'],
    // 첫 자리의 앞 글이 원문 한 줄이라 거기서 멈춘다. 다음 자리(앞 글이 원문의 두 곳을 이은 글)에서 다시 자르지 않는다
    ['결제 모듈을 맡았습니다. 테스트 커버리지를 82%로 올렸습니다.\n커버리지를 올렸습니다.\n그 밖에 문서를 정리했습니다.\n테스트 도구로 커버리지 측정 시간을 줄였습니다.',
      '테스트 도구로 커버리지 측정 시간을 줄였습니다.',
      '커버리지를 올렸습니다. 테스트 커버리지를 82%로 올렸습니다. 테스트 도구로 커버리지 측정 시간을 줄였습니다.'],
  ]) {
    const whole = cited(itemText, [BODY_ID, quote ?? sourceText, sourceText]);
    assert.equal(dropCopiedSourceText(whole, [source(BODY_ID, sourceText)]), whole, itemText);
  }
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

/** 근거 하나와 그 근거의 글 전체를 인용한 항목 하나로 돌린 결과. */
const withOneSource = (sourceText, itemText) => {
  const item = cited(itemText, [BODY_ID, sourceText, sourceText]);
  return { item, result: dropCopiedSourceText(item, [source(BODY_ID, sourceText)]) };
};

test('「다」로 끝나도 문장을 맺는 꼴이 아니면 자르지 않는다(나라 이름·이어 주는 말)', () => {
  for (const [sourceText, itemText] of [
    // PR #699 자동 리뷰가 든 사례: 「캐나다」에서 잘려 「작성자는 이전에 캐나다」만 남았다
    ['저는 캐나다 밴쿠버에서 클라우드 시스템을 운영했습니다.', '작성자는 이전에 캐나다 밴쿠버에서 클라우드 시스템을 운영했습니다.'],
    // 조사를 빼고 옮겨 원문에는 「캐나다」 바로 뒤에 그 글이 없다
    ['2023년부터 캐나다에서 클라우드 시스템을 운영했습니다.', '작성자는 2023년부터 캐나다 클라우드 시스템을 운영했습니다.'],
    ['프로젝트에서 백엔드 API 설계와 구현을 담당했습니다.', '작성자는 인턴으로 일하다 백엔드 API 설계와 구현을 담당했습니다.'],
    // 뒤의 글이 인용 상자 둘째 줄의 첫머리부터 옮긴 글이어도 「캐나다」에서는 자르지 않는다
    ['2023년부터 캐나다 지사에서 일했습니다.\n클라우드 시스템을 운영했습니다.', '작성자가 클라우드 시스템을 운영한 나라는 캐나다 클라우드 시스템을 운영했습니다.'],
  ]) {
    const { item, result } = withOneSource(sourceText, itemText);
    assert.equal(result, item, itemText);
  }
});

test('옮긴 글이 자르려는 자리를 넘어 이어져 있으면 자르지 않는다', () => {
  for (const [sourceText, itemText] of [
    // 「우간다」·「라이다」는 앞 글자가 문장을 맺는 꼴(받침 ㄴ·「이」)과 같지만, 원문에서 뒤의 글과 붙어 있다
    ['저는 우간다 봉사단에서 교육 프로그램을 운영했습니다.', '작성자는 이전에 우간다 봉사단에서 교육 프로그램을 운영했습니다.'],
    ['저는 라이다 센서 데이터를 처리하는 모듈을 만들었습니다.', '작성자는 이전에 라이다 센서 데이터를 처리하는 모듈을 만들었습니다.'],
    // 원문의 낱말(「차량용라이다」)이 앞 글의 마지막 낱말로 끝난다
    ['저는 데이터 엔지니어로서 차량용라이다 센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.',
      '작성자는 데이터 엔지니어로서 라이다 센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.'],
    // 원문의 두 문장을 이어 옮긴 글: 둘째 문장은 되풀이가 아니다
    ['11월 5일에 분석 그래프에서 위험 재평가 단계를 제거했다. 새 구조는 근거를 먼저 만들고 설명을 뒤에 쓴다.',
      '작성자는 11월 5일에 분석 그래프에서 위험 재평가 단계를 제거했다. 새 구조는 근거를 먼저 만들고 설명을 뒤에 쓴다.'],
  ]) {
    const { item, result } = withOneSource(sourceText, itemText);
    assert.equal(result, item, itemText);
  }
  // 앞 글 끝 낱말 뒤에 원문의 다른 곳에서 다른 글이 오는 것은 이어진 글이 아니다(뒤 글의 첫머리 10자로 본다)
  assert.equal(withOneSource('배포 도구를 도입했다 배포 도구로 빌드를 묶었다.\n배포 시간이 40분에서 8분으로 줄었습니다.',
    '작성자는 배포 시간을 줄이려고 배포 도구를 도입했다 배포 시간이 40분에서 8분으로 줄었습니다.').result.text,
  '작성자는 배포 시간을 줄이려고 배포 도구를 도입했다');
});

test('뒤의 글이 인용 상자 글의 문장 첫머리에서 시작하지 않으면 빼지 않는다(한 문장을 조금 고쳐 옮긴 글)', () => {
  for (const [sourceText, itemText] of [
    // PR #699 리뷰가 든 사례: 조사를 빼고 옮겨 원문에는 「우간다」 바로 뒤에 그 글이 없고, 「작성자는 이전에 우간다」만 남았다
    ['저는 우간다에서 교육 프로그램을 운영했습니다.', '작성자는 이전에 우간다 교육 프로그램을 운영했습니다.'],
    ['저는 라이다로 센서 데이터를 처리하는 모듈을 만들었습니다.', '작성자는 이전에 라이다 센서 데이터를 처리하는 모듈을 만들었습니다.'],
    // 「갔다」는 문장을 맺는 꼴과 같지만 여기서는 이어 주는 말이다
    ['저는 미국에 갔다가 돌아와 클라우드 팀에서 일했습니다.', '작성자는 미국에 갔다 돌아와 클라우드 팀에서 일했습니다.'],
    // 같은 꼴인데 자르는 자리 앞뒤에 같은 낱말이 둘 이상 나온다(교육·봉사, 개발·프로, 데이터)
    ['교육 봉사단 단원으로 우간다에서 현지 교사 교육과 봉사 활동을 이끌었습니다.', '작성자는 교육 봉사단 단원으로 우간다 현지 교사 교육과 봉사 활동을 이끌었습니다.'],
    ['개발 동아리 프로젝트로 우간다에서 교육 프로그램 개발을 맡았습니다.', '작성자는 개발 동아리 프로젝트로 우간다 교육 프로그램 개발을 맡았습니다.'],
    ['저는 데이터 엔지니어로서 라이다로 센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.',
      '작성자는 데이터 엔지니어로서 라이다 센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.'],
    // 「느려진다고 해도」를 「느려진다 해도」로 줄여 옮겼다. 자르면 양보가 단정 문장이 된다
    ['데이터 정합성 문제를 겪은 뒤로 서비스 응답이 느려진다고 해도 데이터 정합성을 먼저 지켰습니다.',
      '작성자는 데이터 정합성 문제를 겪은 뒤로 서비스 응답이 느려진다 해도 데이터 정합성을 먼저 지켰습니다.'],
    // PDF에서 「넘는/다」로 줄이 바뀐 문장을 이어 옮겼다. 자르면 가정이 단정 문장이 된다
    ['새 버전을 배포한 뒤 오류율이 1%를 넘는\n다 싶으면 바로 이전 버전으로 되돌리고 오류율 원인을 찾았습니다.',
      '작성자는 새 버전을 배포한 뒤 오류율이 1%를 넘는다 싶으면 바로 이전 버전으로 되돌리고 오류율 원인을 찾았습니다.'],
    // 괄호 안의 날짜·약어(「(2023. 03. ~ 2023. 08.)」「(Acme Sensors Inc.)」)의 「.」 뒤는 문장 첫머리가 아니다. 모델이 괄호만 빼고 한 문장을 옮겼다
    ['교육 봉사단 단원으로 우간다 (2023. 03. ~ 2023. 08.) 현지 교사 교육과 봉사 활동을 이끌었습니다.',
      '작성자는 교육 봉사단 단원으로 우간다 현지 교사 교육과 봉사 활동을 이끌었습니다.'],
    ['교육 봉사단 단원으로 우간다 (2023.03.~2023.08.) 현지 교사 교육과 봉사 활동을 이끌었습니다.',
      '작성자는 교육 봉사단 단원으로 우간다 현지 교사 교육과 봉사 활동을 이끌었습니다.'],
    ['저는 데이터 엔지니어로서 차량용 라이다 (Acme Sensors Inc.) 센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.',
      '작성자는 데이터 엔지니어로서 차량용 라이다 센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.'],
    // 뒤의 글 첫머리 「응답 시간」은 인용 상자 첫 문장의 첫머리와 같지만, 옮긴 글은 둘째 문장 가운데부터다(첫머리는 10자로 견준다)
    ['응답 시간을 쟀습니다. 주문 API의 응답 시간이 800ms에서 120ms로 줄었습니다.', '작성자는 응답 시간을 120ms로 줄였다고 적었다 응답 시간이 800ms에서 120ms로 줄었습니다.'],
  ]) {
    const { item, result } = withOneSource(sourceText, itemText);
    assert.equal(result, item, itemText);
  }
});

test('원문에서 이어진 글을 옮긴 것이면(조사·부호를 뺐어도) 그 자리에서 PDF 줄이 바뀌었거나 다른 인용 글이 시작해도 자르지 않는다', () => {
  // 원문에서 그 낱말(「우간다에서」·「느려진다고」·「라이다로」) 바로 뒤로 이어진 글이면 한 문장을 조금 고쳐 옮긴 것이다.
  // 줄의 처음은 문장 첫머리로 치므로(PDF에서 문장 가운데서 줄이 바뀌어도) 이 검사가 막는다
  const activity = '2. 활동\n교육 봉사단 단원으로 우간다에서\n현지 교사 교육과 봉사 활동을 이끌었습니다.\n3. 수상\n';
  const uganda = '작성자는 교육 봉사단 단원으로 우간다 현지 교사 교육과 봉사 활동을 이끌었습니다.';
  for (const [sourceText, quote, itemText] of [
    [activity, '교육 봉사단 단원으로 우간다에서\n현지 교사 교육과 봉사 활동을 이끌었습니다.', uganda],
    [activity, '현지 교사 교육과 봉사 활동을 이끌었습니다.', uganda],
    ['데이터 정합성 문제를 겪은 뒤로 서비스 응답이 느려진다고\n해도 데이터 정합성을 먼저 지켰습니다.', undefined,
      '작성자는 데이터 정합성 문제를 겪은 뒤로 서비스 응답이 느려진다 해도 데이터 정합성을 먼저 지켰습니다.'],
    ['저는 데이터 엔지니어로서 라이다로\n센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.', undefined,
      '작성자는 데이터 엔지니어로서 라이다 센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.'],
    // 낱말 뒤가 부호(「우간다·르완다」)이거나 원문 낱말의 끝부분만 옮긴 글(「차량용라이다」)도 같다. 다음 줄만 인용해도 근거의 글에서 본다
    ['교육 봉사단 단원으로 우간다·르완다\n현지 교사 교육과 봉사 활동을 이끌었습니다.\n', undefined, uganda],
    ['저는 데이터 엔지니어로서 차량용라이다\n센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.\n',
      '센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.',
      '작성자는 데이터 엔지니어로서 라이다 센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.'],
    // 같은 첫머리(「현지 교사 교육과」)가 원문 앞쪽에도 나온다. 이어진 곳은 둘째 자리다
    ['2. 활동\n저는 현지 교사 교육과 봉사 활동을 준비했습니다.\n교육 봉사단 단원으로 우간다\n현지 교사 교육과 봉사 활동을 이끌었습니다.\n3. 수상\n',
      '저는 현지 교사 교육과 봉사 활동을 준비했습니다.\n교육 봉사단 단원으로 우간다\n현지 교사 교육과 봉사 활동을 이끌었습니다.', uganda],
    // 원문의 낱말에 괄호·따옴표가 붙었다(「아프리카(우간다)」「“우간다”」)
    ['교육 봉사단 단원으로 아프리카(우간다)\n현지 교사 교육과 봉사 활동을 이끌었습니다.\n', '현지 교사 교육과 봉사 활동을 이끌었습니다.',
      '작성자는 교육 봉사단 단원으로 아프리카 우간다 현지 교사 교육과 봉사 활동을 이끌었습니다.'],
    ['교육 봉사단 단원으로 “우간다”\n현지 교사 교육과 봉사 활동을 이끌었습니다.\n', '현지 교사 교육과 봉사 활동을 이끌었습니다.', uganda],
    // 원문 줄 끝 낱말이 괄호·따옴표로 시작하고(「(우간다」「“우간다」) 모델도 그 부호까지 옮겼다
    ['교육 봉사단 단원으로 해외 봉사 (우간다\n현지 교사 교육과 봉사 활동)를 이끌었습니다.\n', '현지 교사 교육과 봉사 활동)를 이끌었습니다.',
      '작성자는 교육 봉사단 단원으로 해외 봉사 (우간다 현지 교사 교육과 봉사 활동)를 이끌었습니다.'],
    ['교육 봉사단 단원으로 “우간다\n현지 교사 교육과 봉사 활동”을 이끌었습니다.\n', '현지 교사 교육과 봉사 활동”을 이끌었습니다.',
      '작성자는 교육 봉사단 단원으로 “우간다 현지 교사 교육과 봉사 활동”을 이끌었습니다.'],
    // 모델이 원문에 없는 여는 따옴표를 붙였다(원문 「우간다」, 항목 「“우간다」)
    ['교육 봉사단 단원으로 우간다\n현지 교사 교육과 봉사 활동을 이끌었습니다.\n', '현지 교사 교육과 봉사 활동을 이끌었습니다.',
      '작성자는 교육 봉사단 단원으로 “우간다 현지 교사 교육과 봉사 활동을 이끌었습니다.'],
    // 다음 줄이 「→」로 시작한다. 첫째는 줄 첫머리 기호를 떼고 앞 줄과 이어 보고, 둘째는 기호까지 옮긴 글이라 근거의 글 그대로에서 이어 본다
    ['센서 데이터 처리 동아리에서 라이다\n→ 센서 데이터를 처리하는 인지 모듈을 개발했습니다.\n', '→ 센서 데이터를 처리하는 인지 모듈을 개발했습니다.',
      '작성자는 센서 데이터 처리 동아리에서 라이다 센서 데이터를 처리하는 인지 모듈을 개발했습니다.'],
    ['센서 데이터 처리 동아리에서 라이다\n→ 센서 데이터를 처리하는 인지 모듈을 개발했습니다.\n', '→ 센서 데이터를 처리하는 인지 모듈을 개발했습니다.',
      '작성자는 센서 데이터 처리 동아리에서 라이다 → 센서 데이터를 처리하는 인지 모듈을 개발했습니다.'],
    // 같은 인용의 다음 줄이 그 글로 시작한다
    ['저는 우간다에서 교육 프로그램을 운영했습니다.\n교육 프로그램을 운영하며 현지 교사 연수도 맡았습니다.', undefined,
      '작성자는 우간다 교육 봉사 프로젝트에 참여해 우간다 교육 프로그램을 운영했습니다.'],
  ]) {
    const item = cited(itemText, [BODY_ID, quote ?? sourceText, sourceText]);
    assert.equal(dropCopiedSourceText(item, [source(BODY_ID, sourceText)]), item, itemText);
  }
  // 다른 근거의 인용 글이 그 글로 시작한다
  const [first, second] = ['item-a/body', 'item-b/body'];
  const sources = [source(first, '교육 봉사단 단원으로 우간다에서 현지 교사 교육과 봉사 활동을 이끌었습니다.'),
    source(second, '현지 교사 교육과 봉사 활동 기록은 학교 누리집에 남아 있습니다.')];
  const item = cited(uganda, [first, sources[0].text, sources[0].text], [second, sources[1].text, sources[1].text]);
  assert.equal(dropCopiedSourceText(item, sources), item, '다른 근거의 인용');
});

test('앞 글의 마지막 낱말 뒤에 원문에서는 글자가 붙어 있으면(「우간다에」) 그 자리에서 자르지 않는다(두 문장을 합쳐 옮긴 글)', () => {
  // 원문의 두 문장(「…우간다에 갔습니다. 현지 교사 …」)을 조사를 빼고 한 문장으로 합쳐 옮겼다. 뒤의 글은 인용 상자의 첫머리에서
  // 시작하고 원문에서 「우간다」 바로 뒤로 이어지지도 않지만, 자르면 「…우간다」만 남는다. 원문의 첫 「우간다」 뒤는 공백이어도
  // 뒤에 글자가 붙은 곳이 하나라도 있으면 거른다
  const sourceText = '2019년 우간다 봉사단에 지원했습니다.\n저는 교육 봉사단 단원으로 우간다에 갔습니다.\n현지 교사 교육과 봉사 활동을 이끌었습니다.\n';
  const item = cited('작성자는 교육 봉사단 단원으로 우간다 현지 교사 교육과 봉사 활동을 이끌었습니다.',
    [BODY_ID, '현지 교사 교육과 봉사 활동을 이끌었습니다.', sourceText]);
  assert.equal(dropCopiedSourceText(item, [source(BODY_ID, sourceText)]), item);
  // 앞 글이 마침표로 끝나도(「…줄였다.」) 마침표를 떼고 원문의 낱말을 찾는다(원문 「줄였다고」)
  const said = '동료는 배포 시간을 크게 줄였다고 말했습니다.\n배포 시간을 40분에서 8분으로 줄였다.\n';
  const saidItem = cited('작성자는 배포 시간을 크게 줄였다. 배포 시간을 40분에서 8분으로 줄였다.', [BODY_ID, '배포 시간을 40분에서 8분으로 줄였다.', said]);
  assert.equal(dropCopiedSourceText(saidItem, [source(BODY_ID, said)]), saidItem, '마침표로 끝난 앞 글');
  // 원문에서 그 낱말 뒤에 붙은 글자가 UTF-16 코드 단위 둘로 된 글자(「𝟏」)여도 글자·숫자로 본다
  const astral = '배포 시간을 40분에서 8분으로 줄였다.\n동료 평가: 배포 시간을 크게 줄였다𝟏\n';
  const astralItem = cited('작성자는 배포 시간을 크게 줄였다 배포 시간을 40분에서 8분으로 줄였다.', [BODY_ID, '배포 시간을 40분에서 8분으로 줄였다.', astral]);
  assert.equal(dropCopiedSourceText(astralItem, [source(BODY_ID, astral)]), astralItem, '코드 단위 둘인 숫자');
  // 원문에서 그 낱말 뒤가 마침표·공백뿐이면 문장 끝으로 보고 자른다
  const plain = '배포 시간을 40분에서 8분으로 줄였다. 장애 알림도 붙였다.\n';
  const repeated = cited('작성자는 배포 시간을 크게 줄였다 배포 시간을 40분에서 8분으로 줄였다.', [BODY_ID, '배포 시간을 40분에서 8분으로 줄였다.', plain]);
  assert.equal(dropCopiedSourceText(repeated, [source(BODY_ID, plain)]).text, '작성자는 배포 시간을 크게 줄였다');
});

test('인용 상자에 없는 원문은 빼지 않는다(뺀 글이 화면에서 사라지지 않게)', () => {
  const sourceText = '처음에는 서버 배포를 손으로 했습니다.\n\n지금은 GitHub Actions로 서버 배포를 자동화해 손으로 하는 배포가 없습니다.';
  const item = cited('작성자는 처음에는 서버 배포를 손으로 했다고 적었다 지금은 GitHub Actions로 서버 배포를 자동화해 손으로 하는 배포가 없습니다.',
    [BODY_ID, '처음에는 서버 배포를 손으로 했습니다.', sourceText]);
  assert.equal(dropCopiedSourceText(item, [source(BODY_ID, sourceText)]), item);
});

/** PDF 한 쪽. 둘째 줄의 문장이 셋째 줄로 넘어간다. */
const WRAPPED = '4. 결과\n결제 서버를 나눈 뒤 주문 API 평균 응답 시간을 800ms에서 120ms로\n줄였습니다. 오류율도 2.1%에서 0.3%로 낮아졌습니다.\n';
const WRAPPED_LINE = '결제 서버를 나눈 뒤 주문 API 평균 응답 시간을 800ms에서 120ms로';
const WRAPPED_HEAD = '작성자는 결제 서버를 나눠 응답 시간을 120ms로 줄였다고 적었다';

test('인용 상자의 글이 문장 가운데서 끝나면 다음 줄의 첫 문장 끝까지 이어 옮긴 글도 뺀다(PDF에서 줄이 바뀐 문장)', () => {
  const item = cited(`${WRAPPED_HEAD} ${WRAPPED_LINE} 줄였습니다.`, [BODY_ID, WRAPPED_LINE, WRAPPED]);
  const before = structuredClone(item);
  const result = dropCopiedSourceText(item, [source(BODY_ID, WRAPPED)]);
  assert.equal(result.text, WRAPPED_HEAD);
  assert.deepEqual(result.citations, before.citations, '인용은 그대로다(인용 상자에는 둘째 줄만 보인다)');
  // 되풀이가 인용한 줄 끝에서 시작한 문장이어도 다음 줄로 이어 본다
  const lateText = '3. 개선\n캐시를 붙였습니다. 결제 서버를 나눈\n뒤 응답 시간을 120ms로 줄였습니다.\n';
  const late = cited(`${WRAPPED_HEAD} 결제 서버를 나눈 뒤 응답 시간을 120ms로 줄였습니다.`, [BODY_ID, '캐시를 붙였습니다. 결제 서버를 나눈', lateText]);
  assert.equal(dropCopiedSourceText(late, [source(BODY_ID, lateText)]).text, WRAPPED_HEAD, '줄 끝에서 시작한 문장');
  // 인용이 둘이면 인용마다 자기 근거의 다음 줄을 본다(근거 목록의 차례와 상관없다)
  const two = cited(`${WRAPPED_HEAD} ${WRAPPED_LINE} 줄였습니다.`, BODY_ID, [PAGE_ID, WRAPPED_LINE, WRAPPED]);
  assert.equal(dropCopiedSourceText(two, [source(BODY_ID, BODY), source(PAGE_ID, WRAPPED)]).text, WRAPPED_HEAD, '둘째 인용');
  assert.equal(dropCopiedSourceText(two, [source(PAGE_ID, WRAPPED), source(BODY_ID, BODY)]).text, WRAPPED_HEAD, '둘째 인용(근거 목록 차례가 다르다)');
  // 다음 줄의 첫 문장 끝 뒤에 각주 표시(「[1]」「¹」「1」「1)」)가 붙었으면 그것까지 첫 문장이다. 문장 끝 부호 뒤에 공백 없이 글이 붙었으면
  // (「.이후」「.1」「.(2023)」) 그 부호까지다. 명사 뒤의 부호도 같다(「단축 완료.이후」는 부호까지, 「단축 완료.)」는 괄호까지).
  // 쉼표나 낱말 가운데의 맺는 꼴 글자(「함께」)·「.」(「Node.js」)는 문장 끝이 아니다
  for (const [next, copied] of [['줄였습니다.[1] 오류율도 2.1%에서 0.3%로 낮아졌습니다.', '줄였습니다.[1]'],
    ['줄였다, 그 뒤 오류율도 낮췄다. 장애 알림도 붙였다.', '줄였다, 그 뒤 오류율도 낮췄다.'],
    ['함께 줄였습니다. 오류율도 2.1%에서 0.3%로 낮아졌습니다.', '함께 줄였습니다.'],
    ...['¹', '.¹', '1', '1)'].map((mark) => [`줄였습니다${mark} 오류율도 2.1%에서 0.3%로 낮아졌습니다.`, `줄였습니다${mark}`]),
    ...['.이후', '.1', '.(2023)'].map((mark) => [`줄였습니다${mark} 오류율도 2.1%에서 0.3%로 낮아졌습니다.`, '줄였습니다.']),
    ['단축 완료.이후 오류율도 2.1%에서 0.3%로 낮아졌습니다.', '단축 완료.'], ['단축 완료.) 오류율도 2.1%에서 0.3%로 낮아졌습니다.', '단축 완료.)'],
    ['Node.js로 줄였습니다. 오류율도 2.1%에서 0.3%로 낮아졌습니다.', 'Node.js로 줄였습니다.']]) {
    const nextText = `${WRAPPED_LINE}\n${next}\n`;
    assert.equal(dropCopiedSourceText(cited(`${WRAPPED_HEAD} ${WRAPPED_LINE} ${copied}`, [BODY_ID, WRAPPED_LINE, nextText]),
      [source(BODY_ID, nextText)]).text, WRAPPED_HEAD, next);
  }
  // 닫히지 않은 괄호(「.[1」)는 각주 표시가 아니다. 첫 문장은 「.」까지라, 괄호까지 옮긴 글은 그대로 둔다
  const unclosed = `${WRAPPED_LINE}\n줄였습니다.[1 오류율도 2.1%에서 0.3%로 낮아졌습니다.\n`;
  const unclosedItem = cited(`${WRAPPED_HEAD} ${WRAPPED_LINE} 줄였습니다.[1`, [BODY_ID, WRAPPED_LINE, unclosed]);
  assert.equal(dropCopiedSourceText(unclosedItem, [source(BODY_ID, unclosed)]), unclosedItem, '닫히지 않은 괄호까지 옮김');
  // 인용 상자의 글이 쉼표로 끝나면(「…맡았다,」) 문장 가운데로 보고 다음 줄을 이어 본다
  const commaText = '경력\n주문 서버 장애 대응을 맡았다,\n그 뒤 결제 API 설계도 맡았습니다.\n';
  assert.equal(dropCopiedSourceText(cited('작성자는 주문 서버 장애 대응과 결제 API 설계를 맡았다고 적었다 주문 서버 장애 대응을 맡았다, 그 뒤 결제 API 설계도 맡았습니다.',
    [BODY_ID, '주문 서버 장애 대응을 맡았다,', commaText]), [source(BODY_ID, commaText)]).text, '작성자는 주문 서버 장애 대응과 결제 API 설계를 맡았다고 적었다',
  '쉼표로 끝난 인용');
  // 인용 범위가 인용 상자의 글과 맞지 않으면 다음 줄을 보지 않는다
  const moved = structuredClone(item);
  moved.citations[0].location.charStart += 1;
  assert.equal(dropCopiedSourceText(moved, [source(BODY_ID, WRAPPED)]), moved, '인용 범위가 어긋남');
});

test('다음 줄 이어 보기는 줄바꿈 꼴(\\r\\n·줄 끝 공백·들여쓰기)과 상관없고, 다음 줄에 문장 끝이 없으면 그 줄 전체다', () => {
  const itemText = `${WRAPPED_HEAD} ${WRAPPED_LINE} 줄였습니다.`;
  const spaced = WRAPPED.replaceAll('\n', ' \n');
  for (const [sourceText, quote] of [
    [WRAPPED.replaceAll('\n', '\r\n'), WRAPPED_LINE],
    [spaced, `${WRAPPED_LINE} `],
    [WRAPPED.replace('\n줄였습니다', '\n   줄였습니다'), WRAPPED_LINE],
    // 인용 상자의 글이 두 줄이고 줄 끝에 공백이 있다(다음 줄을 이어 보지 않아도 인용 상자에 있다)
    [spaced, `${WRAPPED_LINE} \n줄였습니다. 오류율도 2.1%에서 0.3%로 낮아졌습니다. `],
  ]) {
    assert.equal(dropCopiedSourceText(cited(itemText, [BODY_ID, quote, sourceText]), [source(BODY_ID, sourceText)]).text, WRAPPED_HEAD,
      JSON.stringify(sourceText));
  }
  // 다음 줄이 소수(「0.3%」)로 시작해도 항목 번호가 아니다
  const decimal = '4. 결과\n결제 서버를 나눈 뒤 주문 API 오류율을 2.1%에서\n0.3%로 낮췄습니다. 응답 시간도 줄었습니다.\n';
  const decimalLine = '결제 서버를 나눈 뒤 주문 API 오류율을 2.1%에서';
  const decimalHead = '작성자는 결제 서버를 나눠 오류율을 0.3%로 낮췄다고 적었다';
  assert.equal(dropCopiedSourceText(cited(`${decimalHead} ${decimalLine} 0.3%로 낮췄습니다.`, [BODY_ID, decimalLine, decimal]),
    [source(BODY_ID, decimal)]).text, decimalHead, '소수로 시작하는 다음 줄');
  // 인용 상자의 글이 소수(「0.12」)로 끝나도 숫자 사이의 「.」는 문장 끝이 아니다
  const point = '결과\n주문 API 평균 응답 시간을 800ms에서 0.12\n초로 줄였습니다.\n';
  const pointLine = '주문 API 평균 응답 시간을 800ms에서 0.12';
  const pointHead = '작성자는 주문 API 응답 시간을 줄였다고 적었다';
  assert.equal(dropCopiedSourceText(cited(`${pointHead} ${pointLine} 초로 줄였습니다.`, [BODY_ID, pointLine, point]),
    [source(BODY_ID, point)]).text, pointHead, '소수로 끝나는 인용');
  // 맺지 않은 이력서 줄 뒤의 다음 줄에 문장 끝이 없다
  const resume = '- 2021~2023 결제 서비스 백엔드 개발\n주문 API 설계와 결제 연동 담당\n- 2023~ 배포 자동화\n';
  const resumeHead = '작성자는 결제 서비스 백엔드에서 주문 API 설계와 결제 연동을 맡았다고 적었다';
  assert.equal(dropCopiedSourceText(cited(`${resumeHead} 2021~2023 결제 서비스 백엔드 개발 주문 API 설계와 결제 연동 담당`,
    [BODY_ID, '- 2021~2023 결제 서비스 백엔드 개발', resume]), [source(BODY_ID, resume)]).text, resumeHead, '문장 끝이 없는 다음 줄');
  // 다음 줄의 첫 문장은 문장 끝 뒤의 닫는 따옴표까지다
  const titled = '개선\nPR 제목을 "결제 서버를 나눠 응답 시간을\n줄인다." 이후 오류율도 2.1%에서 0.3%로 낮아졌다.\n';
  const titledHead = '작성자는 결제 서버를 나눠 응답 시간을 줄인다는 PR 제목을 붙였다고 적었다';
  assert.equal(dropCopiedSourceText(cited(`${titledHead} PR 제목을 "결제 서버를 나눠 응답 시간을 줄인다."`,
    [BODY_ID, 'PR 제목을 "결제 서버를 나눠 응답 시간을', titled]), [source(BODY_ID, titled)]).text, titledHead, '닫는 따옴표');
  // 문장 끝 부호 뒤에 닫는 따옴표와 글자가 이어지면(「줄인다."라고」) 문장 가운데로 보고, 그 뒤의 첫 문장 끝까지다
  const quoted = '개선\nPR 제목을 "결제 서버를 나눠 응답 시간을\n줄인다."라고 붙였습니다. 이후 오류율도 2.1%에서 0.3%로 낮아졌다.\n';
  const quotedLine = [BODY_ID, 'PR 제목을 "결제 서버를 나눠 응답 시간을', quoted];
  assert.equal(dropCopiedSourceText(cited(`${titledHead} PR 제목을 "결제 서버를 나눠 응답 시간을 줄인다."라고 붙였습니다.`, quotedLine),
    [source(BODY_ID, quoted)]).text, titledHead, '닫는 따옴표 뒤의 글자');
  const wholeLine = cited(`${titledHead} PR 제목을 "결제 서버를 나눠 응답 시간을 줄인다."라고 붙였습니다. 이후 오류율도 2.1%에서 0.3%로 낮아졌다.`, quotedLine);
  assert.equal(dropCopiedSourceText(wholeLine, [source(BODY_ID, quoted)]), wholeLine, '닫는 따옴표 뒤의 글자, 줄 끝까지 옮김');
  // 닫는 따옴표 뒤가 글자가 아니면(각주 숫자 「1」) 문장 가운데로 보지 않는다. 첫 문장은 그 부호까지다
  const footnoted = '개선\nPR 제목을 "결제 서버를 나눠 응답 시간을\n줄인다."1 이후 오류율도 2.1%에서 0.3%로 낮아졌다.\n';
  const footnotedWhole = cited(`${titledHead} PR 제목을 "결제 서버를 나눠 응답 시간을 줄인다."1 이후 오류율도 2.1%에서 0.3%로 낮아졌다.`,
    [BODY_ID, 'PR 제목을 "결제 서버를 나눠 응답 시간을', footnoted]);
  assert.equal(dropCopiedSourceText(footnotedWhole, [source(BODY_ID, footnoted)]), footnotedWhole, '닫는 따옴표 뒤의 각주 숫자, 줄 끝까지 옮김');
});

test('인용 상자의 글만으로 나뉘는 옮긴 글이면 다음 줄까지 이은 글로는 나뉘지 않아도 뺀다', () => {
  // 이은 글에서는 「…캐시를 붙여 응답 시간을 줄였습니다.」를 한 조각으로 먼저 떼어 남는 「Redis」가 짧다
  const cache = 'Redis 캐시를 붙여 응답 시간을 줄였습니다.\n'
    + 'Redis 캐시를 붙여 조회 부하를 줄였습니다. 결국 응답 시간을 줄였습니다. 이후 DB에도 캐시를 붙여\n응답 시간을 줄였습니다.';
  const head = '작성자는 Redis 캐시로 응답 시간을 줄였다고 적었다';
  assert.equal(dropCopiedSourceText(cited(`${head} Redis 캐시를 붙여 응답 시간을 줄였습니다.`, [BODY_ID, cache.split('\n')[1], cache]),
    [source(BODY_ID, cache)]).text, head);
});

test('인용 상자의 글 뒤로는 다음 줄 하나의 첫 문장 끝까지만 인용 상자의 글로 본다', () => {
  const cases = [
    // 다음 줄의 첫 문장 끝 뒤(「오류율도 …」)는 화면 어디에도 없어 빼지 않는다
    [WRAPPED, WRAPPED_LINE, `${WRAPPED_HEAD} ${WRAPPED_LINE} 줄였습니다. 오류율도 2.1%에서 0.3%로 낮아졌습니다.`],
    // 인용 상자의 글이 문장을 맺었으면 다음 줄은 다른 문장이다
    ['결제 서버를 나눈 뒤 응답 시간을 줄였습니다.\n주문 API 평균 응답 시간이 800ms에서 120ms로 줄었습니다.', '결제 서버를 나눈 뒤 응답 시간을 줄였습니다.',
      '작성자는 결제 서버를 나눠 응답 시간을 줄였다고 적었다 결제 서버를 나눈 뒤 응답 시간을 줄였습니다. 주문 API 평균 응답 시간이 800ms에서 120ms로 줄었습니다.'],
    // 다음 줄이 비었다(문단이 바뀐다)
    [`${WRAPPED_LINE}\n\n줄였습니다.`, WRAPPED_LINE, `${WRAPPED_HEAD} ${WRAPPED_LINE} 줄였습니다.`],
    // 다음 줄이 목록 기호로 시작한다(다른 목록 항목이다)
    ['- 결제 서버를 나눈 뒤 주문 API 평균 응답 시간을 800ms에서 120ms로 줄임\n- 오류율을 2.1%에서 0.3%로 낮춤',
      '- 결제 서버를 나눈 뒤 주문 API 평균 응답 시간을 800ms에서 120ms로 줄임',
      `${WRAPPED_HEAD} 결제 서버를 나눈 뒤 주문 API 평균 응답 시간을 800ms에서 120ms로 줄임 - 오류율을 2.1%에서 0.3%로 낮춤`],
    // 문장이 세 줄에 걸쳤다. 다음 줄 하나만 이어 본다
    ['결제 서버를 나눈 뒤 주문 API 평균 응답 시간을\n800ms에서 120ms로 줄이고 오류율을 2.1%에서\n0.3%로 낮췄습니다.', '결제 서버를 나눈 뒤 주문 API 평균 응답 시간을',
      '작성자는 결제 서버를 나눠 응답 시간과 오류율을 낮췄다고 적었다 결제 서버를 나눈 뒤 주문 API 평균 응답 시간을 800ms에서 120ms로 줄이고 오류율을 2.1%에서 0.3%로 낮췄습니다.'],
    // 인용 상자의 글이 마침표 없는 「다」「요」「함」, 따옴표 안의 마침표, 뒤에 괄호가 붙은 문장 끝, PDF 줄 끝 공백 앞의 마침표로 끝나면
    // 문장을 맺은 것으로 보고 이어 보지 않는다. 맺는 꼴이 아닌 「…캐나다」도 그렇다(문장 끝인지 모르면 이어 보지 않는다)
    ['결제 서버를 나눈 뒤 응답 시간을 줄였다\n주문 API 평균 응답 시간이 800ms에서 120ms로 줄었다\n', '결제 서버를 나눈 뒤 응답 시간을 줄였다',
      '작성자는 결제 서버를 나눠 응답 시간을 줄였다고 적었다 결제 서버를 나눈 뒤 응답 시간을 줄였다 주문 API 평균 응답 시간이 800ms에서 120ms로 줄었다'],
    ['배운 점\n배포 전에 주문 API 부하 시험을 돌리는 일이 중요하다\n그래서 결제 서버를 배포할 때 부하 시험을 자동으로 돌렸다.\n', '배포 전에 주문 API 부하 시험을 돌리는 일이 중요하다',
      '작성자는 결제 서버 배포 때 주문 API 부하 시험을 중요하게 봤다고 적었다 배포 전에 주문 API 부하 시험을 돌리는 일이 중요하다 그래서 결제 서버를 배포할 때 부하 시험을 자동으로 돌렸다.'],
    ['배운 점\n배포 전에 주문 API 부하 시험을 돌리는 일이 중요해요\n그래서 결제 서버를 배포할 때 부하 시험을 자동으로 돌렸어요.\n', '배포 전에 주문 API 부하 시험을 돌리는 일이 중요해요',
      '작성자는 결제 서버 배포 때 주문 API 부하 시험을 중요하게 봤다고 적었다 배포 전에 주문 API 부하 시험을 돌리는 일이 중요해요 그래서 결제 서버를 배포할 때 부하 시험을 자동으로 돌렸어요.'],
    ['PR 제목: "결제 서버를 나눠 응답 시간을 줄인다."\n주문 API 평균 응답 시간이 800ms에서 120ms로 줄었습니다.\n', 'PR 제목: "결제 서버를 나눠 응답 시간을 줄인다."',
      '작성자는 결제 서버를 나눠 응답 시간을 줄였다고 적었다 PR 제목: "결제 서버를 나눠 응답 시간을 줄인다." 주문 API 평균 응답 시간이 800ms에서 120ms로 줄었습니다.'],
    ['결제 서버를 나눈 뒤 응답 시간을 줄였습니다 (2024)\n주문 API 평균 응답 시간이 800ms에서 120ms로 줄었습니다.\n', '결제 서버를 나눈 뒤 응답 시간을 줄였습니다 (2024)',
      '작성자는 결제 서버를 나눠 응답 시간을 줄였다고 적었다 결제 서버를 나눈 뒤 응답 시간을 줄였습니다 (2024) 주문 API 평균 응답 시간이 800ms에서 120ms로 줄었습니다.'],
    ['경력\n주문 서버 장애 대응을 담당함\n결제 API 설계와 연동도 맡았습니다.\n', '주문 서버 장애 대응을 담당함',
      '작성자는 주문 서버 장애 대응과 결제 API 설계를 맡았다고 적었다 주문 서버 장애 대응을 담당함 결제 API 설계와 연동도 맡았습니다.'],
    ['결제 서버를 나눈 뒤 응답 시간을 줄였습니다. \n주문 API 평균 응답 시간이 800ms에서 120ms로 줄었습니다. \n', '결제 서버를 나눈 뒤 응답 시간을 줄였습니다. ',
      '작성자는 결제 서버를 나눠 응답 시간을 줄였다고 적었다 결제 서버를 나눈 뒤 응답 시간을 줄였습니다. 주문 API 평균 응답 시간이 800ms에서 120ms로 줄었습니다.'],
    ['2019년부터 3년 동안 캐나다\n밴쿠버에서 클라우드 시스템을 운영했습니다.\n', '2019년부터 3년 동안 캐나다',
      '작성자는 캐나다에서 3년 동안 클라우드 시스템을 운영했다고 적었다 2019년부터 3년 동안 캐나다 밴쿠버에서 클라우드 시스템을 운영했습니다.'],
    // 다음 줄의 첫 문장 끝은 마침표가 없어도 「다」에서 끝나고(맺는 꼴이 아닌 「없다」「캐나다」도), 닫는 따옴표까지다
    [`${WRAPPED_LINE}\n줄였다 오류율도 2.1%에서 0.3%로 낮아졌다\n`, WRAPPED_LINE,
      `작성자는 결제 서버를 나눠 응답 시간과 오류율을 줄였다고 적었다 ${WRAPPED_LINE} 줄였다 오류율도 2.1%에서 0.3%로 낮아졌다`],
    ['배포 스크립트로 배포 시간을 40분에서 8분으로\n줄였고 그 뒤로 주문 API 장애가 없다 결제 팀은 이후 사내 배포 도구를 직접 만들었다.\n', '배포 스크립트로 배포 시간을 40분에서 8분으로',
      '작성자는 배포 스크립트로 배포 시간을 8분으로 줄였다고 적었다 배포 스크립트로 배포 시간을 40분에서 8분으로 줄였고 그 뒤로 주문 API 장애가 없다 결제 팀은 이후 사내 배포 도구를 직접 만들었다.'],
    ['2019년부터 3년 동안 근무하며\n캐나다 밴쿠버에서 클라우드 시스템을 운영했습니다.\n', '2019년부터 3년 동안 근무하며',
      '작성자는 캐나다에서 클라우드 시스템을 운영했다고 적었다 2019년부터 3년 동안 근무하며 캐나다 밴쿠버에서 클라우드 시스템을 운영했습니다.'],
    ['개선\nPR 제목을 "결제 서버를 나눠 응답 시간을\n줄인다." 이후 오류율도 2.1%에서 0.3%로 낮아졌다.\n', 'PR 제목을 "결제 서버를 나눠 응답 시간을',
      '작성자는 결제 서버를 나눠 응답 시간을 줄인다는 PR 제목을 붙였다고 적었다 PR 제목을 "결제 서버를 나눠 응답 시간을 줄인다." 이후 오류율도 2.1%에서 0.3%로 낮아졌다.'],
    // 인용 상자의 글이 「음」「됨」「임」「죠」「!」「?」로 끝나거나, 문장 끝 뒤에 괄호 묶음이 붙었거나 괄호 안에서 문장을 맺었거나,
    // 이모지·각주 표시·날짜 같은 꼬리나 이모티콘(「:)」「ㅎㅎ」)이 붙어도 문장을 맺은 것으로 본다. 꼬리가 섞였거나(「완료. [1]」
    // 「:) 🚀」「(팀 프로젝트) 🚀」) 공백 없이 붙어도(「맡았습니다:)」「맡았습니다ㅎㅎ」) 같다
    ...['주문 서버 장애 대응 경험 있음', '주문 서버 장애 대응 자동화 완료됨', '주문 서버 장애 대응 책임자임', '주문 서버 장애 대응을 맡았죠',
      '주문 서버 장애 대응을 맡았습니다!', '주문 서버 장애 대응 완료!', '주문 서버 장애는 왜 났을까?', '주문 서버 장애 대응을 맡았습니다(팀 프로젝트)',
      '주문 서버 장애 대응 (평균 복구 시간을 30분에서 5분으로 줄였습니다.)', '주문 서버 장애 대응 (평균 복구 시간 30분 → 5분.)', '주문 서버 장애 대응을 맡았습니다 🚀', '주문 서버 장애 대응을 맡았습니다 [1]',
      '주문 서버 장애 대응을 맡았습니다[1]', '주문 서버 장애 대응을 맡았습니다 - 2024.03', '주문 서버 장애 대응을 맡았습니다 12',
      '주문 서버 장애 대응을 맡았습니다~', '주문 서버 장애 대응을 맡았습니다 :)', '주문 서버 장애 대응을 맡았습니다 ;)', '주문 서버 장애 대응을 맡았습니다 :D',
      '주문 서버 장애 대응을 맡았습니다 XD', '주문 서버 장애 대응을 맡았습니다 ㅎㅎ', '주문 서버 장애 대응 완료. [1]', '주문 서버 장애 대응 완료. 🚀',
      '주문 서버 장애 대응 완료. - 2024.03', '주문 서버 장애 대응 완료! ^^', '주문 서버 장애 대응을 맡았습니다:)', '주문 서버 장애 대응을 맡았습니다ㅎㅎ',
      '주문 서버 장애 대응을 맡았습니다~ㅎㅎ', '주문 서버 장애 대응을 맡았습니다 [팀 프로젝트]', '주문 서버 장애 대응을 맡았습니다 (팀 프로젝트) 🚀',
      '주문 서버 장애 대응을 맡았습니다 :) 🚀'].map((line) => [`경력\n${line}\n결제 API 설계와 연동도 맡았습니다.\n`, line,
      `작성자는 주문 서버 장애 대응과 결제 API 설계를 맡았다고 적었다 ${line} 결제 API 설계와 연동도 맡았습니다.`]),
    // PDF에서 뽑은 줄처럼 인용 상자의 글 끝에 공백이 붙어도 문장을 맺었는지 본다(「…단축. 」)
    ['경력\n주문 서버 장애 대응 시간 단축. \n결제 API 설계와 연동도 맡았습니다.\n', '주문 서버 장애 대응 시간 단축. ',
      '작성자는 주문 서버 장애 대응과 결제 API 설계를 맡았다고 적었다 주문 서버 장애 대응 시간 단축. 결제 API 설계와 연동도 맡았습니다.'],
    // 다음 줄의 첫 문장을 「음」「임」「요」「죠」「함」「됨」「!」로 맺었거나 문장 끝 뒤에 각주 표시·이모지가 붙었어도 거기까지다.
    // 문장 끝 부호 뒤에 공백 없이 글·숫자가 붙었으면(「.이후」「.1」「.(2023)」, 명사 뒤의 「단축 완료.이후」「단축 성공!이후」도) 그 부호까지다
    ...['줄였음', '줄임', '줄였어요', '줄였죠', '단축함', '단축됨', '단축 완료!', '줄였습니다.[1]', '줄였습니다[1]', '줄였습니다🚀', '줄였습니다¹',
      '줄였습니다.¹', '줄였습니다1', '줄였습니다1)', '줄였습니다.이후', '줄였습니다.1', '줄였습니다.(2023)', '줄였을까?', '단축 완료.', '줄였어요.이후',
      '단축됨1', '단축 완료.이후', '단축 완료.1', '단축 성공!이후'].map((end) => [`${WRAPPED_LINE}\n${end} 오류율도 2.1%에서 0.3%로 낮아졌습니다.\n`,
      WRAPPED_LINE, `${WRAPPED_HEAD} ${WRAPPED_LINE} ${end} 오류율도 2.1%에서 0.3%로 낮아졌습니다.`]),
    // 부호 바로 뒤에 붙은 각주 숫자(「.1」)는 첫 문장에 넣지 않는다. 그것까지 옮긴 글은 빼지 않는다
    [`${WRAPPED_LINE}\n줄였습니다.1 오류율도 2.1%에서 0.3%로 낮아졌습니다.\n`, WRAPPED_LINE, `${WRAPPED_HEAD} ${WRAPPED_LINE} 줄였습니다.1`],
    // 뒤의 글이 다음 줄(인용 상자 밖)의 처음에서 시작한다
    ['결제 서버를 나눈 뒤\n주문 API 평균 응답 시간을 800ms에서 120ms로 줄였습니다.\n', '결제 서버를 나눈 뒤',
      '작성자는 주문 API 평균 응답 시간을 줄였다고 적었다 주문 API 평균 응답 시간을 800ms에서 120ms로 줄였습니다.'],
  ];
  for (const [sourceText, quote, itemText] of cases) {
    const item = cited(itemText, [BODY_ID, quote, sourceText]);
    assert.equal(dropCopiedSourceText(item, [source(BODY_ID, sourceText)]), item, itemText);
  }
});

test('다음 줄이 목록 기호·항목 번호·부호로 시작하면 이어 보지 않는다(다른 목록 항목이다)', () => {
  const head = '작성자는 2021년부터 가나커머스 백엔드 개발자로 주문 서버 운영을 맡았다고 적었다';
  const quote = '가나커머스 백엔드 개발 (2021.03~2023.02)';
  const itemText = `${head} ${quote} 주문 서버 운영 및 장애 대응 담당`;
  const run = (marker) => {
    const sourceText = `경력\n${quote}\n${marker}주문 서버 운영 및 장애 대응 담당\n${marker}결제 API 설계와 개발 담당\n`;
    const item = cited(itemText, [BODY_ID, quote, sourceText]);
    return { item, result: dropCopiedSourceText(item, [source(BODY_ID, sourceText)]) };
  };
  // 기호가 없으면 맺지 않은 이력서 줄(기간 줄)의 다음 줄로 이어 본다
  assert.equal(run('').result.text, head);
  for (const marker of ['- ', '-', '• ', '•', '* ', '· ', 'ㆍ', '■ ', '□ ', '▶ ', '○ ', '● ', '◆ ', '※ ', '– ', '→ ', '✓ ', '★ ',
    '1. ', '1.', '2) ', '10) ', '(1) ', '② ', 'ㅇ ', '가. ', 'a) ', 'o ', '➤ ', '> ', '+ ', '“']) {
    const { item, result } = run(marker);
    assert.equal(result, item, marker);
  }
});

test('목록 기호·쪽 경계·더한 마침표로 나뉜 원문을 이어 옮긴 글은 빼지 않는다', () => {
  const listText = '경력 요약\n- 배포 스크립트를 GitHub Actions 작업으로 옮겨 사내 배포 도구를 만들었습니다.\n- 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.';
  const listItem = cited('작성자 자료에 따르면 배포 스크립트를 GitHub Actions 작업으로 옮겨 사내 배포 도구를 만들었습니다. 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
    [BODY_ID, listText.slice(listText.indexOf('- ')), listText]);
  assert.equal(dropCopiedSourceText(listItem, [source(BODY_ID, listText)]), listItem, '목록 기호');

  // 「가.」「A.」 같은 글자 항목 번호도 떼고 이어 본다
  for (const [a, b] of [['가. ', '나. '], ['A. ', 'B. ']]) {
    const lettered = listText.replace('- ', a).replace('- ', b);
    const letteredItem = cited(listItem.text, [BODY_ID, lettered.slice(lettered.indexOf(a)), lettered]);
    assert.equal(dropCopiedSourceText(letteredItem, [source(BODY_ID, lettered)]), letteredItem, a);
  }

  // 같은 PDF의 쪽들은 차례로 이어 본다. 앞 쪽 끝 줄을 어느 차례로 인용했든, 앞 쪽은 다른 줄만 인용했든, 뒤 쪽만 인용했든 같다
  const pages = [page(3, '2. 동아리 활동\n자율주행 개발 동아리에서 라이다'), page(4, '센서 데이터를 처리하는 자율주행 인지 모듈을 개발했습니다.\n3. 수상')];
  const [end3, line4] = ['자율주행 개발 동아리에서 라이다', '센서 데이터를 처리하는 자율주행 인지 모듈을 개발했습니다.'];
  const [third, fourth] = [[pages[0].sourceId, end3, pages[0].text], [pages[1].sourceId, line4, pages[1].text]];
  for (const refs of [[third, fourth], [fourth, third], [[pages[0].sourceId, '2. 동아리 활동', pages[0].text], fourth], [fourth]]) {
    const pageItem = cited('작성자는 자율주행 개발 동아리에서 라이다 센서 데이터를 처리하는 자율주행 인지 모듈을 개발했습니다.', ...refs);
    assert.equal(dropCopiedSourceText(pageItem, pages), pageItem, `쪽 경계 ${refs.map(([, quote]) => quote.slice(0, 6)).join(' + ')}`);
  }
  // PDF에서 뽑은 줄 끝에 공백이 붙어 있어도 같다
  const spaced = [page(3, '2. 동아리 활동 \n자율주행 개발 동아리에서 라이다 \n'), page(4, '센서 데이터를 처리하는 자율주행 인지 모듈을 개발했습니다. \n3. 수상 ')];
  const spacedItem = cited('작성자는 자율주행 개발 동아리에서 라이다 센서 데이터를 처리하는 자율주행 인지 모듈을 개발했습니다.', [spaced[1].sourceId, line4, spaced[1].text]);
  assert.equal(dropCopiedSourceText(spacedItem, spaced), spacedItem, '쪽 경계 줄 끝 공백');
  // 쪽 글의 처음이나 끝의 쪽 번호(숫자만 있는 줄, 기호만 남는 줄)는 빼고 쪽들을 이어 본다
  for (const [three, four] of [['\n3', ''], ['', '4\n'], ['', '- 4 -\n'], ['', '[4]\n'], ['', '4 / 30\n'], ['', '(4)\n'], ['', '4.\n']]) {
    const numbered = [page(3, `2. 동아리 활동\n자율주행 개발 동아리에서 라이다${three}`), page(4, `${four}${pages[1].text}`)];
    const numberedItem = cited('작성자는 자율주행 개발 동아리에서 라이다 센서 데이터를 처리하는 자율주행 인지 모듈을 개발했습니다.',
      [numbered[1].sourceId, line4, numbered[1].text]);
    assert.equal(dropCopiedSourceText(numberedItem, numbered), numberedItem, `쪽 번호 ${JSON.stringify(three || four)}`);
  }
  // 숫자로 시작하는 글 줄은 쪽 번호가 아니다
  const dated = [page(3, '2. 동아리 활동\n2023년 자율주행 개발 동아리에서 라이다'), page(4, `4\n${pages[1].text}`)];
  const datedItem = cited('작성자는 2023년 자율주행 개발 동아리에서 라이다 센서 데이터를 처리하는 자율주행 인지 모듈을 개발했습니다.',
    [dated[1].sourceId, line4, dated[1].text]);
  assert.equal(dropCopiedSourceText(datedItem, dated), datedItem, '숫자로 시작하는 줄');
  // 쪽 끝에 머리글·꼬리글 같은 글 줄이 있어 쪽들을 이은 글로는 이어지지 않아도, 두 쪽의 줄을 모두 인용했으면 인용 상자의 글들을 이은 글에서 이어 본다
  const footed = [page(3, '2. 동아리 활동\n자율주행 개발 동아리에서 라이다\n포트폴리오'), page(4, pages[1].text)];
  const footedItem = cited('작성자는 자율주행 개발 동아리에서 라이다 센서 데이터를 처리하는 자율주행 인지 모듈을 개발했습니다.',
    [footed[0].sourceId, end3, footed[0].text], [footed[1].sourceId, line4, footed[1].text]);
  assert.equal(dropCopiedSourceText(footedItem, footed), footedItem, '쪽 끝 글 줄');
  // 모델이 뒤 쪽 줄을 먼저 인용했거나 두 줄 사이에 다른 쪽 줄을 인용했어도 근거 차례(쪽 번호 차례)로 이어 본다. 인용 위치의 쪽 번호는
  // 근거의 쪽 번호를 옮긴 것이다(citation-locator). 9쪽과 10쪽은 칸 이름(「pages[10]」「pages[9]」)의 글자 차례와 쪽 차례가 다르다
  const onPages = (pdfItem) => {
    for (const citation of pdfItem.citations) citation.location.pdfPage = Number(/\[(\d+)\]$/.exec(citation.location.fieldPath)[1]);
    return pdfItem;
  };
  const intro = page(2, '1. 소개\n자율주행 개발 동아리에서 2년 동안 활동했습니다.');
  const introLine = [intro.sourceId, '자율주행 개발 동아리에서 2년 동안 활동했습니다.', intro.text];
  const [footedEnd, footedLine] = [[footed[0].sourceId, end3, footed[0].text], [footed[1].sourceId, line4, footed[1].text]];
  for (const [order, refs] of [['4쪽, 3쪽', [footedLine, footedEnd]], ['3쪽, 2쪽, 4쪽', [footedEnd, introLine, footedLine]]]) {
    const reordered = onPages(cited(footedItem.text, ...refs));
    assert.equal(dropCopiedSourceText(reordered, [intro, ...footed]), reordered, `쪽 끝 글 줄, 인용 차례 ${order}`);
  }
  const late = [page(9, footed[0].text), page(10, footed[1].text)];
  const lateItem = onPages(cited(footedItem.text, [late[1].sourceId, line4, late[1].text], [late[0].sourceId, end3, late[0].text]));
  assert.equal(dropCopiedSourceText(lateItem, late), lateItem, '쪽 끝 글 줄, 인용 차례 10쪽, 9쪽');
  // 한 칸 안에서도 글 위치 차례로 잇는다(두 줄 사이에 「(사진: …)」 같은 다른 줄이 있다)
  const captioned = `${end3}\n(사진: 동아리 실험실)\n${line4}\n`;
  const captionedItem = cited(footedItem.text, [BODY_ID, line4, captioned], [BODY_ID, end3, captioned]);
  assert.equal(dropCopiedSourceText(captionedItem, [source(BODY_ID, captioned)]), captionedItem, '한 칸 안, 뒤 줄을 먼저 인용');
  // 근거 차례는 자료(발행 항목)마다 묶는다. 다른 PDF의 같은 쪽 번호 줄을 함께 인용해도 그 줄이 두 쪽 사이에 끼지 않는다
  const minutes = page(3, '회의록 첫 장입니다. 참석자는 다섯 명이었습니다.\n동아리 회의에서 인지 모듈 일정을 정했습니다.', 'other-pdf');
  const twoPdfs = onPages(cited(footedItem.text, [minutes.sourceId, '동아리 회의에서 인지 모듈 일정을 정했습니다.', minutes.text], footedLine, footedEnd));
  assert.equal(dropCopiedSourceText(twoPdfs, [...footed, minutes]), twoPdfs, '쪽 끝 글 줄, 다른 PDF의 3쪽도 인용');
  // 다른 자료의 두 줄은 인용한 차례로도 이어 본다(근거 차례로는 이어지지 않는다)
  const [later, earlier] = [source('item-b/body', end3), source('item-a/body', line4)];
  const crossItem = cited(footedItem.text, [later.sourceId, end3, end3], [earlier.sourceId, line4, line4]);
  assert.equal(dropCopiedSourceText(crossItem, [earlier, later]), crossItem, '다른 자료의 두 줄, 인용 차례');
  // 다른 PDF의 쪽과는 잇지 않는다(그 쪽 끝 낱말이 앞 글의 마지막 낱말과 같아도 되풀이를 뺀다)
  assert.equal(dropCopiedSourceText(cited('작성자는 자율주행 개발 동아리에서 라이다 센서 데이터를 처리하는 자율주행 인지 모듈을 개발했습니다.', fourth),
    [page(3, pages[0].text, 'other-pdf'), pages[1]]).text, '작성자는 자율주행 개발 동아리에서 라이다', '다른 PDF');
  // 원문 줄 가운데의 문장 끝 부호(「.」「!」)를 빼고 이어 옮긴 글도 이어진 글로 본다. 이 둘은 부호가 앞 낱말 끝에 붙어 낱말 앞뒤 부호를 뗄 때도 떨어진다
  for (const stop of ['.', '!']) {
    const glued = `졸업 과제 주제는 차량용라이다${stop} 센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.`;
    const gluedItem = cited('작성자는 센서 데이터와 카메라 데이터를 합치는 차량용 라이다 센서 데이터와 카메라 데이터를 합치는 모듈을 만들었습니다.',
      [BODY_ID, glued, glued]);
    assert.equal(dropCopiedSourceText(gluedItem, [source(BODY_ID, glued)]), gluedItem, `뺀 「${stop}」`);
  }
  // 뒤 글의 첫 10자 안에 원문의 문장 끝 부호가 있어도(「센서 개발.」) 이어진 글로 본다
  const dotted = '센서 개발 동아리에서 라이다\n센서 개발. 카메라 데이터와 합치는 모듈도 만들었습니다.\n';
  const dottedItem = cited('작성자는 센서 개발 동아리에서 라이다 센서 개발. 카메라 데이터와 합치는 모듈도 만들었습니다.',
    [BODY_ID, '센서 개발. 카메라 데이터와 합치는 모듈도 만들었습니다.', dotted]);
  assert.equal(dropCopiedSourceText(dottedItem, [source(BODY_ID, dotted)]), dottedItem, '첫 10자 안의 「.」');

  const pdfText = '성능 개선 결과 \n주문 API 응답 시간을 줄이기 위해 Redis 캐시를 도입했습니다 \n캐시 도입 후 주문 API 평균 응답 시간이 320ms에서 90ms로 줄었습니다 \n3';
  const stopItem = cited('주문 API 응답 시간을 줄이기 위해 Redis 캐시를 도입했습니다. 캐시 도입 후 주문 API 평균 응답 시간이 320ms에서 90ms로 줄었습니다',
    [BODY_ID, '주문 API 응답 시간을 줄이기 위해 Redis 캐시를 도입했습니다 \n캐시 도입 후 주문 API 평균 응답 시간이 320ms에서 90ms로 줄었습니다 ', pdfText]);
  assert.equal(dropCopiedSourceText(stopItem, [source(BODY_ID, pdfText)]), stopItem, '더한 마침표');
});

test('뒤의 글이 앞 문장의 내용을 되풀이하지 않으면 원문과 같아도 빼지 않는다', () => {
  // 바꿔 쓴 문장 뒤에 다른 내용의 원문 문장이 왔다. 되풀이가 아니라 요약의 일부다
  const other = cited('작성자는 관심 분야가 클라우드와 네트워크 운영이라고 적었다 대학에서 산업공학을 공부했고, 지금은 보안 교육 과정에 참여하고 있습니다.',
    BODY_ID);
  assert.equal(dropCopiedSourceText(other, SOURCES), other);
  // 지시가 정한 틀 낱말 「작성자」는 뒤 글의 「작성해」와 겹친 낱말로 세지 않는다(실제로 겹친 낱말은 「API」 하나)
  const { item, result } = withOneSource('결제 API의 응답 형식을 하나로 통일했습니다. 이후 API 명세서를 작성해 프론트엔드 팀과 공유했습니다.',
    '작성자는 결제 API 응답 형식을 통일했다고 적었다 이후 API 명세서를 작성해 프론트엔드 팀과 공유했습니다.');
  assert.equal(result, item);
  // 겹친 낱말이 둘 이상이고 뒤 글 낱말의 4분의 1 이상이어야 되풀이다: 13개 가운데 2개, 4개 가운데 1개는 아니다
  for (const [sourceText, itemText] of [
    ['배포 시간을 줄이려고 사내 빌드 서버 대신 공용 러너와 캐시 저장소를 새로 붙였습니다.',
      '작성자는 배포 시간을 줄였다고 적었다 배포 시간을 줄이려고 사내 빌드 서버 대신 공용 러너와 캐시 저장소를 새로 붙였습니다.'],
    ['배포 자동화를 지난달에 마쳤습니다.', '작성자는 배포 일을 맡았다고 적었다 배포 자동화를 지난달에 마쳤습니다.'],
  ]) {
    const few = withOneSource(sourceText, itemText);
    assert.equal(few.result, few.item, itemText);
  }
  // 경계: 9개 가운데 2개는 4분의 1에 못 미쳐 두고, 8개 가운데 2개(꼭 4분의 1)는 뺀다
  const nine = withOneSource('배포 시간을 줄이려고 공용 러너와 캐시 저장소를 새로 붙였습니다.',
    '작성자는 배포 시간을 줄였다고 적었다 배포 시간을 줄이려고 공용 러너와 캐시 저장소를 새로 붙였습니다.');
  assert.equal(nine.result, nine.item, '9개 가운데 2개');
  assert.equal(withOneSource('배포 시간을 줄이려고 공용 러너와 캐시 저장소를 붙였습니다.',
    '작성자는 배포 시간을 줄였다고 적었다 배포 시간을 줄이려고 공용 러너와 캐시 저장소를 붙였습니다.').result.text, '작성자는 배포 시간을 줄였다고 적었다',
  '8개 가운데 2개');
  // 한 글자 낱말(「뒤」「팀」)은 세지 않는다. 겹친 낱말은 「장애」 하나다
  const oneLetter = withOneSource('장애 뒤 팀 회의를 열어 원인을 정리했습니다.',
    '작성자는 장애가 난 뒤 대책을 세웠다고 적었다 장애 뒤 팀 회의를 열어 원인을 정리했습니다.');
  assert.equal(oneLetter.result, oneLetter.item);
});

test('되풀이가 인용 상자 글의 둘째 문장이거나 목록 줄·기록 줄·빈 줄 뒤의 줄이어도 뺀다', () => {
  for (const [sourceText, itemText, expected] of [
    // 앞 문장을 마침표 없는 「다」로 맺었다
    ['배포 스크립트를 GitHub Actions 작업으로 옮겼다 이후 배포 시간이 40분에서 8분으로 줄었다',
      '작성자는 배포 시간을 40분에서 8분으로 줄였다고 적었다 이후 배포 시간이 40분에서 8분으로 줄었다', '작성자는 배포 시간을 40분에서 8분으로 줄였다고 적었다'],
    // 앞 문장이 닫는 따옴표로 끝난다
    ['PR 제목: "결제 모듈을 분리한다" 이후 결제 오류율이 2.1%에서 0.3%로 낮아졌습니다.',
      '작성자는 결제 모듈을 분리한 뒤 결제 오류율이 낮아졌다고 적었다 이후 결제 오류율이 2.1%에서 0.3%로 낮아졌습니다.',
      '작성자는 결제 모듈을 분리한 뒤 결제 오류율이 낮아졌다고 적었다'],
    // 같은 글이 첫 문장 가운데에도 있다. 둘째 문장 첫머리에 있으면 된다
    ['지난달 배포 시간을 줄이려고 빌드 시간을 쟀습니다. 배포 시간을 줄이려고 캐시를 붙였습니다.',
      '작성자는 배포 시간을 줄이려고 캐시를 붙였다고 적었다 배포 시간을 줄이려고 캐시를 붙였습니다.', '작성자는 배포 시간을 줄이려고 캐시를 붙였다고 적었다'],
    // 앞 문장이 「?」「!」로 끝난다
    ['응답 시간이 왜 느렸을까? 원인은 결제 서버의 동기 호출이었습니다.',
      '작성자는 응답 지연의 원인을 결제 서버 동기 호출로 적었다 원인은 결제 서버의 동기 호출이었습니다.', '작성자는 응답 지연의 원인을 결제 서버 동기 호출로 적었다'],
    ['장애를 하루 만에 막았습니다! 원인은 결제 서버의 동기 호출이었습니다.',
      '작성자는 장애 원인을 결제 서버 동기 호출로 적었다 원인은 결제 서버의 동기 호출이었습니다.', '작성자는 장애 원인을 결제 서버 동기 호출로 적었다'],
    // 빈 줄을 사이에 둔 인용 상자의 글
    ['배포를 손으로 했습니다. 느렸습니다.\n\n배포 스크립트를 작업으로 옮겨 배포 시간을 40분에서 8분으로 줄였습니다.',
      '작성자는 느린 배포를 스크립트로 옮겨 배포 시간을 8분으로 줄였다고 적었다 느렸습니다. 배포 스크립트를 작업으로 옮겨 배포 시간을 40분에서 8분으로 줄였습니다.',
      '작성자는 느린 배포를 스크립트로 옮겨 배포 시간을 8분으로 줄였다고 적었다'],
    // 「1) 」「① 」「(1) 」「■ 」 기호 뒤부터 옮겼다
    ['■ 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다'],
    ['1) 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다'],
    ['① 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다'],
    ['(1) 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다'],
    // 따옴표가 붙은 낱말도 부호를 떼고 겹친 낱말로 센다(「"결제」는 「결제」)
    ['"결제 모듈" 작업을 이번 분기에 마쳤습니다.', '작성자는 결제 모듈을 나눴다고 적었다 "결제 모듈" 작업을 이번 분기에 마쳤습니다.',
      '작성자는 결제 모듈을 나눴다고 적었다'],
    ['결제사가 같은 알림을 두 번 보냈습니다. 알림마다 붙는 고유 번호를 저장해 두고 이미 처리한 번호면 건너뛰게 했습니다.',
      '작성자는 이미 처리한 알림 번호는 건너뛰게 했다고 적었다 알림마다 붙는 고유 번호를 저장해 두고 이미 처리한 번호면 건너뛰게 했습니다.',
      '작성자는 이미 처리한 알림 번호는 건너뛰게 했다고 적었다'],
    ['1. 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다 1. 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다'],
    ['- 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다 배포 도구 도입 후 배포 시간이 40분에서 8분으로 줄었습니다.',
      '작성자는 배포 도구로 배포 시간을 40분에서 8분으로 줄였다고 적었다'],
    ['PR 제목: "주문 목록 조회를 커서 방식으로 바꾼다"',
      '기록된 PR 제목에 "주문 목록 조회를 커서 방식으로 바꾼다"가 있다. PR 제목: "주문 목록 조회를 커서 방식으로 바꾼다"',
      '기록된 PR 제목에 "주문 목록 조회를 커서 방식으로 바꾼다"가 있다.'],
  ]) {
    assert.equal(withOneSource(sourceText, itemText).result.text, expected, itemText);
  }
});

test('바꿔 쓴 문장을 「…한다」·「…이다」로 맺어도 뒤의 원문을 뺀다', () => {
  assert.equal(dropCopiedSourceText(
    cited('작성자는 관심 분야를 클라우드와 네트워크 운영이라고 설명한다 관심 분야는 클라우드와 네트워크 운영입니다.', BODY_ID), SOURCES).text,
  '작성자는 관심 분야를 클라우드와 네트워크 운영이라고 설명한다');
  assert.equal(dropCopiedSourceText(
    cited('작성자의 관심 분야는 클라우드와 네트워크 운영이다 관심 분야는 클라우드와 네트워크 운영입니다.', BODY_ID), SOURCES).text,
  '작성자의 관심 분야는 클라우드와 네트워크 운영이다');
});

test('옮긴 부분이나 남는 글이 짧으면 바꾸지 않는다', () => {
  const shortCopy = cited('작성자는 관심 분야를 운영이라고 적었다 운영입니다.', BODY_ID);
  assert.ok('운영입니다.'.length < REPEAT_MIN_LENGTH);
  assert.equal(dropCopiedSourceText(shortCopy, SOURCES), shortCopy);
  const shortRest = cited('그렇게 했다 관심 분야는 클라우드와 네트워크 운영입니다.', BODY_ID);
  assert.ok('그렇게 했다'.length < REPEAT_MIN_LENGTH);
  assert.equal(dropCopiedSourceText(shortRest, SOURCES), shortRest);
  // 되풀이로 보이는 글이어도 남는 글(「네트워크 운영이다」)이나 옮긴 글(「네트워크 운영.」)이 10자보다 짧으면 바꾸지 않는다
  for (const [sourceText, itemText, short] of [
    ['관심 분야는 클라우드와 네트워크 운영입니다.', '네트워크 운영이다 관심 분야는 클라우드와 네트워크 운영입니다.', '네트워크 운영이다'],
    ['관심 분야\n네트워크 운영.', '작성자는 관심 분야가 네트워크 운영이라고 적었다 네트워크 운영.', '네트워크 운영.'],
  ]) {
    assert.ok(short.length < REPEAT_MIN_LENGTH);
    const { item, result } = withOneSource(sourceText, itemText);
    assert.equal(result, item, itemText);
  }
  // 경계: 옮긴 조각이나 남는 글이 꼭 10자면 뺀다(9자 조각은 둔다)
  assert.equal(withOneSource('배포를 자동화했다.', '작성자는 배포를 자동화했다고 적었다 배포를 자동화했다.').result.text, '작성자는 배포를 자동화했다고 적었다',
    '옮긴 조각 10자');
  const nineCopy = withOneSource('배포 자동화했다.', '작성자는 배포를 자동화했다고 적었다 배포 자동화했다.');
  assert.equal(nineCopy.result, nineCopy.item, '옮긴 조각 9자');
  assert.equal(withOneSource('배포 자동화를 지난달에 마쳤습니다.', '배포 자동화를 했다 배포 자동화를 지난달에 마쳤습니다.').result.text, '배포 자동화를 했다',
    '남는 글 10자');
});

test('그 항목이 인용하지 않은 근거의 글과 같은 부분은 빼지 않는다', () => {
  const text = '11월에 구조를 고쳤다고 기록했다 관심 분야는 클라우드와 네트워크 운영입니다.';
  const item = cited(text, PAGE_ID);
  assert.equal(dropCopiedSourceText(item, SOURCES), item);
  assert.equal(dropCopiedSourceText(cited(text, ['item-gone/body', '관심 분야는 클라우드와 네트워크 운영입니다.']), SOURCES).text, text,
    '근거 목록에 없는 인용');
  // 근거 목록에 있는 인용과 함께 붙어도, 근거 목록에 없는 인용의 글만 옮긴 부분은 빼지 않는다
  const both = cited('작성자는 관심 분야가 클라우드와 네트워크 운영이라고 적었다 관심 분야는 클라우드와 네트워크 운영입니다.',
    PAGE_ID, ['item-gone/body', '관심 분야는 클라우드와 네트워크 운영입니다.']);
  assert.equal(dropCopiedSourceText(both, SOURCES), both, '근거 목록에 있는 인용과 없는 인용');
});

test('인용이 없는 항목(AI 해석)은 바꾸지 않는다', () => {
  const item = { kind: 'AI_INTERPRETATION', jdRole: null, citations: [],
    text: '작성자는 관심 분야가 클라우드와 네트워크 운영이라고 적었다 관심 분야는 클라우드와 네트워크 운영입니다.' };
  assert.equal(dropCopiedSourceText(item, SOURCES), item);
});

test('기호·숫자가 길게 이어진 긴 줄도 줄 길이에 비례하는 시간 안에 본다', () => {
  // 텍스트 자료 본문 상한(2만 자)에 가까운 한 줄. 글 끝의 꼬리나 문장 끝을 정규식 하나로 찾으면 줄 길이의 제곱만큼 걸려 몇 초가 걸린다
  const first = '캐시 서버를 도입해 주문 조회 응답 시간을';
  const measured = `측정값 ${Array.from({ length: 4000 }, (_, i) => `${10 + (i % 90)}.${i % 10}`).join(' ')} ms`;
  const started = process.hrtime.bigint();
  for (const [quote, next] of [[first, `줄였다${')'.repeat(19950)}x`], [first, `가${'.'.repeat(19950)}x`],
    [first, `줄였습니다${'.'.repeat(19950)}다음`], [measured, '측정은 3회 평균입니다.'],
    [`${first} ${'(ㅎ:)[1]🚀'.repeat(2500)}`, '측정은 3회 평균입니다.']]) {
    const sourceText = `${quote}\n${next}\n`;
    const item = cited('작성자는 캐시 서버로 주문 조회 응답 시간을 줄였다고 적었다', [BODY_ID, quote, sourceText]);
    assert.equal(dropCopiedSourceText(item, [source(BODY_ID, sourceText)]), item);
  }
  const elapsed = Number(process.hrtime.bigint() - started) / 1e6;
  assert.ok(elapsed < 1000, `${elapsed.toFixed(0)}ms`);
});
