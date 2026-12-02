import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRepositoryApi, MAX_PAGES, readAnalysis } from '../src/features/repository-management/repository-api.ts';
import {
  canShowCatches, connectedRepositories, latestByRepository, NOT_ANALYZED_LABEL, PAGE_SIZE, pageCount, pageItems, pageOf, pageRows,
  registeredRows, rowName, searchRows, shownPage, statusDetails, statusIcon,
} from '../src/features/repository-management/repository-status.ts';
import { dialogTarget, dialogView, focusAfterClose, shouldSelectTarget } from '../src/features/repository-management/repository-dialog.ts';

const analysis = (overrides = {}) => ({
  requestId: 'req-1', repositoryId: 'repo-1', consentId: 'c-1', attemptId: 'a-1',
  submittedAt: '2026-09-30T01:00:00Z', updatedAt: '2026-09-30T01:05:00Z',
  requestState: 'ACCEPTED', lifecycle: 'ACTIVE', processing: 'SUCCEEDED', application: 'APPLIED', sourceMode: 'MOCK',
  eligibleCandidateCount: 1, registeredCatchIds: ['cat-1'], ownerResultsReady: true,
  ownCommitObservation: 'UNKNOWN', observedOwnCommitCount: null, collectionLimitNotes: [],
  retry: { allowed: false, reason: 'NOT_FAILED' }, failures: [], ...overrides,
});
const repo = (id, name = id, ownerLogin = 'octo') => ({ repositoryId: id, name, ownerLogin, url: `https://github.com/${ownerLogin}/${name}`, allowedScopeRevision: 'v1' });
const summary = (overrides = {}) => readAnalysis(analysis(overrides));
const UNKNOWN_TEXT = '본인 커밋 유무를 끝까지 확인하지 못했습니다. 본인 기록이 없다는 뜻은 아닙니다.';
const ok = (data) => ({ kind: 'success', status: 200, data });

function fakeTransport(routes) {
  const calls = [];
  const transport = async (path, request) => {
    calls.push({ path, request });
    const url = new URL(path, 'https://fixture.invalid');
    const handler = routes[url.pathname];
    if (!handler) return { kind: 'api-error', status: 404, code: 'RESOURCE_UNAVAILABLE', message: '없음' };
    return handler(url.searchParams);
  };
  return { calls, api: createRepositoryApi(transport) };
}

test('GitHub 연동 상태는 GET /me의 github.state만 읽고, 모양이 다르면 조회 실패다', async () => {
  const { api } = fakeTransport({ '/me': () => ok({ memberId: 'm', profile: {}, github: { state: 'REAUTH_REQUIRED', accountLogin: 'octo' } }) });
  assert.deepEqual(await api.githubState(), { kind: 'success', data: 'REAUTH_REQUIRED' });
  const broken = fakeTransport({ '/me': () => ok({ memberId: 'm', github: { state: 'UNKNOWN' } }) });
  assert.equal((await broken.api.githubState()).kind, 'lookup-failed');
  const failed = fakeTransport({ '/me': () => ({ kind: 'api-error', status: 401, code: 'AUTH_REQUIRED', message: 'x' }) });
  assert.deepEqual(await failed.api.githubState(), { kind: 'api-error', status: 401, code: 'AUTH_REQUIRED', message: 'x' });
});

test('목록은 nextCursor를 끝까지 따라가고 limit=100으로 GET한다', async () => {
  const { api, calls } = fakeTransport({
    '/analysis-requests': (q) => (q.get('cursor') === 'p2'
      ? ok({ items: [analysis({ requestId: 'req-2' })], page: { nextCursor: null } })
      : ok({ items: [analysis()], page: { nextCursor: 'p2' } })),
  });
  const result = await api.analyses();
  assert.equal(result.kind, 'success');
  assert.deepEqual(result.data.map((item) => item.requestId), ['req-1', 'req-2']);
  assert.deepEqual(calls.map((call) => call.path), ['/analysis-requests?limit=100', '/analysis-requests?limit=100&cursor=p2']);
  assert.ok(calls.every((call) => call.request.method === 'GET'));
});

test('정상 0건은 빈 배열 성공이고, 계약과 다른 항목·같은 커서 반복·페이지 초과는 빈 목록이 아니라 조회 실패다', async () => {
  const empty = fakeTransport({ '/me/repositories': () => ok({ items: [], page: { nextCursor: null } }) });
  assert.deepEqual(await empty.api.repositories(), { kind: 'success', data: [] });

  const badItem = fakeTransport({ '/analysis-requests': () => ok({ items: [analysis({ processing: 'DONE' })], page: { nextCursor: null } }) });
  assert.equal((await badItem.api.analyses()).kind, 'lookup-failed');

  const loop = fakeTransport({ '/me/repositories': () => ok({ items: [], page: { nextCursor: 'same' } }) });
  assert.equal((await loop.api.repositories()).kind, 'lookup-failed');

  let n = 0;
  const endless = fakeTransport({ '/me/repositories': () => ok({ items: [], page: { nextCursor: `p${n += 1}` } }) });
  assert.equal((await endless.api.repositories()).kind, 'lookup-failed');
  assert.equal(endless.calls.length, MAX_PAGES);

  // MAX_PAGES번째 페이지에서 끝나면 정상이다(넘을 때만 조회 실패).
  let m = 0;
  const lastAllowed = fakeTransport({ '/me/repositories': () => ok({ items: [], page: { nextCursor: (m += 1) < MAX_PAGES ? `p${m}` : null } }) });
  assert.equal((await lastAllowed.api.repositories()).kind, 'success');
  assert.equal(lastAllowed.calls.length, MAX_PAGES);

  const thrown = createRepositoryApi(async () => { throw new TypeError('network'); });
  assert.deepEqual(await thrown.analyses(), { kind: 'lookup-failed', status: null, code: 'LOOKUP_FAILED' });
});

test('저장소별 최신 요청은 submittedAt이 늦은 것, 같으면 updatedAt이 늦은 것, 둘 다 같으면 먼저 받은 것이다', () => {
  const items = [
    summary({ requestId: 'old', submittedAt: '2026-09-29T00:00:00Z' }),
    summary({ requestId: 'new', submittedAt: '2026-09-30T00:00:00Z', updatedAt: '2026-09-30T00:00:00Z' }),
    summary({ requestId: 'new-updated', submittedAt: '2026-09-30T00:00:00Z', updatedAt: '2026-09-30T02:00:00Z' }),
    summary({ requestId: 'other', repositoryId: 'repo-2' }),
    summary({ requestId: 'tie-first', repositoryId: 'repo-3', submittedAt: '2026-09-30T00:00:00Z', updatedAt: '2026-09-30T01:00:00Z' }),
    summary({ requestId: 'tie-second', repositoryId: 'repo-3', submittedAt: '2026-09-30T00:00:00Z', updatedAt: '2026-09-30T01:00:00Z' }),
  ];
  const latest = latestByRepository(items);
  assert.equal(latest.get('repo-1').requestId, 'new-updated');
  assert.equal(latest.get('repo-2').requestId, 'other');
  assert.equal(latest.get('repo-3').requestId, 'tie-first');
});

test('이력 행(connectedRepositories)은 분석 이력이 있는 저장소이며, 이름은 선정 목록과 식별자로 합치고 없으면 null이다', () => {
  const connected = connectedRepositories(
    [repo('repo-1', 'api'), repo('repo-3', 'never-requested')],
    [summary({ repositoryId: 'repo-1', submittedAt: '2026-09-29T00:00:00Z' }), summary({ repositoryId: 'repo-9', submittedAt: '2026-09-30T00:00:00Z' })],
  );
  assert.deepEqual(connected.map((item) => [item.repositoryId, item.displayName]), [['repo-9', null], ['repo-1', 'octo/api']]);
});

test('상태 아이콘: 처리 중·실행 불명·반영 전은 분석 중, 반영 뒤 성공/부분 실패, FAILED는 반영 상태와 무관하게 실패', () => {
  const cases = [
    ['QUEUED', 'NOT_READY', 'analyzing'], ['RUNNING', 'NOT_READY', 'analyzing'], ['UNCERTAIN', 'PENDING', 'analyzing'],
    ['SUCCEEDED', 'PENDING', 'analyzing'], ['EMPTY', 'APPLYING', 'analyzing'], ['PARTIAL_FAILED', 'APPLY_FAILED', 'analyzing'],
    ['SUCCEEDED', 'RECOVERING', 'analyzing'],
    ['SUCCEEDED', 'APPLIED', 'success'], ['EMPTY', 'APPLIED', 'success'], ['PARTIAL_FAILED', 'APPLIED', 'partial'],
    ['FAILED', 'NOT_READY', 'failed'], ['FAILED', 'APPLY_FAILED', 'failed'], ['FAILED', 'APPLIED', 'failed'],
  ];
  for (const [processing, application, icon] of cases) assert.equal(statusIcon({ processing, application }), icon, `${processing}/${application}`);
});

test('Catch 보기는 ownerResultsReady이고 등록 Catch가 있을 때만', () => {
  assert.equal(canShowCatches({ ownerResultsReady: true, registeredCatchIds: ['c'] }), true);
  assert.equal(canShowCatches({ ownerResultsReady: true, registeredCatchIds: [] }), false);
  assert.equal(canShowCatches({ ownerResultsReady: false, registeredCatchIds: ['c'] }), false);
});

test('설명 문구: 성공 0건·실행 불명·반영 실패·복구·실패 반영·부분 실패를 구분하고 재요청은 retry.allowed만 따른다', () => {
  assert.deepEqual(statusDetails(summary({ processing: 'EMPTY', registeredCatchIds: [] })), ['분석을 마쳤습니다. 검토할 Catch가 없습니다.', UNKNOWN_TEXT]);
  assert.deepEqual(statusDetails(summary()), ['분석을 마쳤습니다. Catch 1개가 준비되었습니다.', UNKNOWN_TEXT]);
  assert.match(statusDetails(summary({ processing: 'UNCERTAIN', application: 'NOT_READY' }))[0], /아직 확인되지 않았습니다.*실패로 정해진 것은 아니/);
  const applyFailed = statusDetails(summary({ application: 'APPLY_FAILED', ownerResultsReady: false }));
  assert.match(applyFailed[0], /반영하지 못했습니다.*분석 실패와는 다른/);
  assert.equal(applyFailed.some((line) => /다시 요청/.test(line)), false, '반영 실패를 재요청 가능으로 쓰지 않는다');
  assert.match(statusDetails(summary({ application: 'RECOVERING' }))[0], /복구하고 있습니다/);

  const failed = statusDetails(summary({ processing: 'FAILED', application: 'APPLY_FAILED', registeredCatchIds: [], ownerResultsReady: false,
    retry: { allowed: true, reason: 'FAILURE_WITHOUT_RESULTS' }, failures: [{ stage: 'COLLECTION', code: 'X', message: '저장소를 읽지 못했습니다.' }] }));
  assert.deepEqual(failed, ['분석에 실패했습니다.', '실패 결과를 서비스에 반영하지 못했습니다.', '실패한 부분: 저장소를 읽지 못했습니다.', '새로 동의하고 다시 요청할 수 있습니다.', UNKNOWN_TEXT]);
  assert.equal(statusDetails(summary({ processing: 'FAILED', application: 'NOT_READY', registeredCatchIds: [], ownerResultsReady: false })).length, 2,
    'FAILED·NOT_READY는 반영 설명을 붙이지 않는다(E 확인 대기)');

  const partial = statusDetails(summary({ processing: 'PARTIAL_FAILED', failures: [{ stage: 'DRAFT', code: 'Y', message: '설명 초안 생성 실패' }] }));
  assert.deepEqual(partial, ['일부 결과만 제공되었습니다. 준비된 Catch 1개를 볼 수 있습니다.', '실패한 부분: 설명 초안 생성 실패', UNKNOWN_TEXT]);
});

// #288 닫힌 반영 실패. 응답은 모두 합성이며, 서버가 처리 시한으로 실제 닫은 요청을 읽은 결과가 아니다.
const APPLICATION_DEADLINE = { stage: 'APPLICATION', code: 'PROCESSING_DEADLINE_EXCEEDED', message: '정해진 시간 안에 결과를 반영하지 못했습니다.' };
const CLOSED_TEXT = '결과를 서비스에 반영하지 못하고 요청이 종료되었습니다. 분석 실패와는 다른 상태입니다.';
const DEADLINE_TEXT = '종료 사유: 정해진 처리 시간 안에 결과를 반영하지 못했습니다.';
const RETRY_TEXT = '새로 동의하고 다시 요청할 수 있습니다.';
const closedApplyFailed = (overrides = {}) => summary({
  lifecycle: 'CLOSED', application: 'APPLY_FAILED', registeredCatchIds: [], ownerResultsReady: false,
  retry: { allowed: true, reason: 'FAILURE_WITHOUT_RESULTS' }, ...overrides,
});

test('응답의 lifecycle과 실패 항목의 stage·code를 읽고, lifecycle 값이 허용 목록 밖이거나 실패 항목의 필수 필드(stage·code·message)가 없거나 문자열이 아니면 빈 목록이 아니라 조회 실패다', async () => {
  assert.equal(summary({ lifecycle: 'CLOSED' }).lifecycle, 'CLOSED');
  assert.deepEqual(summary({ failures: [APPLICATION_DEADLINE] }).failures, [APPLICATION_DEADLINE]);
  for (const broken of [{ lifecycle: undefined }, { lifecycle: 'DONE' }, { lifecycle: null },
    { failures: [{ code: 'X', message: 'm' }] }, { failures: [{ stage: 'DRAFT', message: 'm' }] }, { failures: [{ stage: 'DRAFT', code: 1, message: 'm' }] }]) {
    assert.equal(readAnalysis(analysis(broken)), null, JSON.stringify(broken));
  }
  const { api } = fakeTransport({ '/analysis-requests': () => ok({ items: [analysis({ lifecycle: 'DONE' })], page: { nextCursor: null } }) });
  assert.deepEqual(await api.analyses(), { kind: 'lookup-failed', status: null, code: 'LOOKUP_FAILED' });
});

test('닫힌(CLOSED) 반영 실패는 처리 결과와 관계없이 실패 아이콘이고, 닫히기 전(ACTIVE)과 반영 완료는 기존 아이콘을 유지한다', () => {
  const cases = [
    ['CLOSED', 'SUCCEEDED', 'APPLY_FAILED', 'failed'], ['CLOSED', 'PARTIAL_FAILED', 'APPLY_FAILED', 'failed'],
    ['CLOSED', 'EMPTY', 'APPLY_FAILED', 'failed'], ['CLOSED', 'SUCCEEDED', 'PENDING', 'failed'], ['CLOSED', 'FAILED', 'APPLY_FAILED', 'failed'],
    ['ACTIVE', 'SUCCEEDED', 'APPLY_FAILED', 'analyzing'], ['ACTIVE', 'PARTIAL_FAILED', 'APPLY_FAILED', 'analyzing'], ['ACTIVE', 'SUCCEEDED', 'PENDING', 'analyzing'],
    ['CLOSED', 'SUCCEEDED', 'APPLIED', 'success'], ['CLOSED', 'EMPTY', 'APPLIED', 'success'], ['CLOSED', 'PARTIAL_FAILED', 'APPLIED', 'partial'],
    ['CLOSED', 'FAILED', 'APPLIED', 'failed'],
  ];
  for (const [lifecycle, processing, application, icon] of cases) {
    assert.equal(statusIcon({ lifecycle, processing, application }), icon, `${lifecycle}/${processing}/${application}`);
  }
});

test('성공 결과가 반영 대기 중 처리 시한으로 닫히면 반영 실패 안내 아래 종료 사유를 보이고, 재요청 안내는 retry.allowed만 따른다', () => {
  assert.deepEqual(statusDetails(closedApplyFailed({ failures: [APPLICATION_DEADLINE] })), [CLOSED_TEXT, DEADLINE_TEXT, RETRY_TEXT, UNKNOWN_TEXT]);
  // 서버가 재요청을 허용하지 않으면(예: 다른 요청이 진행 중) 같은 닫힌 반영 실패라도 안내하지 않는다. reason으로 다시 계산하지 않는다.
  assert.deepEqual(statusDetails(closedApplyFailed({ failures: [APPLICATION_DEADLINE], retry: { allowed: false, reason: 'FAILURE_WITHOUT_RESULTS' } })),
    [CLOSED_TEXT, DEADLINE_TEXT, UNKNOWN_TEXT]);
  assert.deepEqual(statusDetails(closedApplyFailed({ processing: 'EMPTY', failures: [APPLICATION_DEADLINE], retry: { allowed: false, reason: 'IN_PROGRESS' } })),
    [CLOSED_TEXT, DEADLINE_TEXT, UNKNOWN_TEXT]);
});

test('부분 실패 결과도 같은 안내·종료 사유를 쓰고, 원래 있던 수집·생성 실패나 전달 단계 시한 초과를 종료 사유로 쓰지 않는다', () => {
  const draft = { stage: 'DRAFT', code: 'DRAFT_FAILED', message: '설명 초안 생성 실패' };
  assert.deepEqual(statusDetails(closedApplyFailed({ processing: 'PARTIAL_FAILED', failures: [draft, APPLICATION_DEADLINE] })),
    [CLOSED_TEXT, DEADLINE_TEXT, '실패한 부분: 설명 초안 생성 실패', RETRY_TEXT, UNKNOWN_TEXT]);
  // 같은 code라도 반영 단계가 아니면 종료 사유가 아니다.
  const dispatch = { stage: 'DISPATCH', code: 'PROCESSING_DEADLINE_EXCEEDED', message: '정해진 시간 안에 분석을 마치지 못했습니다.' };
  assert.deepEqual(statusDetails(closedApplyFailed({ processing: 'PARTIAL_FAILED', failures: [draft, dispatch] })),
    [CLOSED_TEXT, '실패한 부분: 설명 초안 생성 실패', '실패한 부분: 정해진 시간 안에 분석을 마치지 못했습니다.', RETRY_TEXT, UNKNOWN_TEXT]);
});

test('업무 거부 등 다른 반영 실패로 닫히면 종료 사유 없이 반영 실패 안내만 보인다', () => {
  const rejected = { stage: 'APPLICATION', code: 'CANDIDATE_REJECTED', message: '결과 반영에 실패했습니다.' };
  assert.deepEqual(statusDetails(closedApplyFailed({ failures: [rejected] })), [CLOSED_TEXT, RETRY_TEXT, UNKNOWN_TEXT]);
  assert.deepEqual(statusDetails(closedApplyFailed({ failures: [] })), [CLOSED_TEXT, RETRY_TEXT, UNKNOWN_TEXT]);
  // 부분 실패는 기존 규칙대로 실패 항목을 나열한다. 반영 단계 항목도 목록에 남지만 종료 사유 문장은 만들지 않는다.
  const partial = statusDetails(closedApplyFailed({ processing: 'PARTIAL_FAILED', failures: [rejected] }));
  assert.deepEqual(partial, [CLOSED_TEXT, '실패한 부분: 결과 반영에 실패했습니다.', RETRY_TEXT, UNKNOWN_TEXT]);
  assert.equal(partial.includes(DEADLINE_TEXT), false);
});

test('닫히기 전(ACTIVE) 반영 실패는 분석 중 아이콘과 기존 반영 실패 문구를 유지하고 종료 사유를 만들지 않는다', () => {
  const active = summary({ application: 'APPLY_FAILED', ownerResultsReady: false, failures: [APPLICATION_DEADLINE] });
  assert.equal(statusIcon(active), 'analyzing');
  assert.deepEqual(statusDetails(active), ['분석은 끝났지만 결과를 서비스에 반영하지 못했습니다. 분석 실패와는 다른 상태입니다.', UNKNOWN_TEXT]);
});

test('처리 실패(FAILED) 결과가 반영 대기 중 시한으로 닫히면 처리 실패 문구에 종료 사유를 덧붙이고 시한 항목을 실패한 부분에 다시 넣지 않는다', () => {
  const collection = { stage: 'COLLECTION', code: 'X', message: '저장소를 읽지 못했습니다.' };
  assert.deepEqual(statusDetails(closedApplyFailed({ processing: 'FAILED', failures: [collection, APPLICATION_DEADLINE] })),
    ['분석에 실패했습니다.', '실패 결과를 서비스에 반영하지 못했습니다.', DEADLINE_TEXT, '실패한 부분: 저장소를 읽지 못했습니다.', RETRY_TEXT, UNKNOWN_TEXT]);
});

// #665 「등록된 저장소」 행·검색·번호 페이지와 동의 모달 규칙(순수 함수).
test('등록된 저장소: 이력 행을 최근 요청 순으로 먼저, 분석 전 행을 등록 목록 응답 순으로 뒤에 두고 같은 저장소는 한 행이다', () => {
  const rows = registeredRows(
    [repo('repo-1', 'api'), repo('repo-2', 'web'), repo('repo-3', 'new'), repo('repo-1', 'api'), repo('repo-4', 'later')],
    [summary({ repositoryId: 'repo-2', requestId: 'old', submittedAt: '2026-09-28T00:00:00Z' }),
      summary({ repositoryId: 'repo-9', requestId: 'lost', submittedAt: '2026-09-30T00:00:00Z' }),
      summary({ repositoryId: 'repo-2', requestId: 'new', submittedAt: '2026-09-29T00:00:00Z' })],
  );
  assert.deepEqual(rows.map((row) => [row.repositoryId, row.displayName, row.latest?.requestId ?? null]), [
    ['repo-9', null, 'lost'], ['repo-2', 'octo/web', 'new'],
    ['repo-1', 'octo/api', null], ['repo-3', 'octo/new', null], ['repo-4', 'octo/later', null],
  ]);
  assert.equal(rowName(rows[0]), '저장소 repo-9', '등록 목록에 없는 이력 저장소는 식별자로');
  assert.equal(NOT_ANALYZED_LABEL, '분석 전');
});

test('검색은 받은 목록 안에서 보이는 이름(소유자/이름)으로 거르고 앞뒤 공백·대소문자를 가리지 않는다', () => {
  const rows = registeredRows([repo('r1', 'Demo-API', 'Sample'), repo('r2', 'web', 'team')], [summary({ repositoryId: 'r9' })]);
  const ids = (query) => searchRows(rows, query).map((row) => row.repositoryId);
  assert.deepEqual(ids('  demo '), ['r1']);
  assert.deepEqual(ids('TEAM'), ['r2']);
  assert.deepEqual(ids('sample/demo'), ['r1']);
  assert.deepEqual(ids('저장소 r9'), ['r9']);
  assert.deepEqual(ids('없는 이름'), []);
  assert.equal(searchRows(rows, '   '), rows);
});

test('번호 페이지는 한 쪽에 10개이고, 마지막 쪽·적은 검색 결과는 그 개수만, 줄어든 목록에서는 남은 마지막 쪽을 보인다', () => {
  const rows = Array.from({ length: 23 }, (_, index) => ({ repositoryId: `r${index + 1}` }));
  const ids = (list, page) => pageRows(list, page).map((row) => row.repositoryId);
  assert.equal(PAGE_SIZE, 10);
  assert.deepEqual([0, 10, 11, 23].map(pageCount), [1, 1, 2, 3]);
  assert.deepEqual(ids(rows, 1), rows.slice(0, 10).map((row) => row.repositoryId));
  assert.deepEqual(ids(rows, 3), ['r21', 'r22', 'r23']);
  assert.equal(pageRows(rows.slice(0, 4), 1).length, 4);
  assert.deepEqual([shownPage(3, 12), shownPage(0, 12), shownPage(Number.NaN, 12), shownPage(2.7, 30)], [2, 1, 1, 2]);
  assert.deepEqual(ids(rows.slice(0, 12), 3), ['r11', 'r12']);
  assert.deepEqual([pageOf(rows, 'r10'), pageOf(rows, 'r11'), pageOf(rows, 'r23'), pageOf(rows, '없음')], [1, 2, 3, null]);
});

test('쪽 번호 줄은 7쪽 이하면 모두, 넘으면 첫 쪽·마지막 쪽·지금 쪽과 양옆을 늘 7칸으로 보인다', () => {
  assert.deepEqual(pageItems(1, 1), [1]);
  assert.deepEqual(pageItems(3, 7), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(pageItems(1, 22), [1, 2, 3, 4, 5, null, 22]);
  assert.deepEqual(pageItems(5, 22), [1, null, 4, 5, 6, null, 22]);
  assert.deepEqual(pageItems(10, 22), [1, null, 9, 10, 11, null, 22]);
  assert.deepEqual(pageItems(22, 22), [1, null, 18, 19, 20, 21, 22]);
  assert.deepEqual(pageItems(5, 8), [1, null, 4, 5, 6, 7, 8]);
  for (const count of [8, 9, 22]) for (let current = 1; current <= count; current += 1) {
    const items = pageItems(current, count);
    assert.equal(items.length, 7, `${current}/${count}`); assert.ok(items.includes(current)); assert.deepEqual([items[0], items.at(-1)], [1, count]);
  }
});

const listed = { state: 'ready', value: [repo('r1'), repo('r2')] };
const request = (overrides = {}) => ({ repositories: listed, notice: { state: 'ready', value: { noticeRevision: 'n', text: 't' } },
  selectedId: null, phase: 'editing', retryAt: null, pendingRepositoryId: null, pendingRetry: false, message: null, ...overrides });
const rowOpener = (repositoryId, action = 'request') => ({ place: 'row', repositoryId, action });

test('동의 모달 대상: 입력 중이면 연 행의 저장소, 확인하지 못한 요청이 남았으면 어디서 열든 그 요청이고 카드 머리 버튼만으로는 새 요청을 열지 않는다', () => {
  assert.deepEqual(dialogTarget(rowOpener('r1'), request()), { opener: rowOpener('r1'), kind: 'request', repositoryId: 'r1', retry: false });
  assert.deepEqual(dialogTarget(rowOpener('r2', 'retry'), request()), { opener: rowOpener('r2', 'retry'), kind: 'retry', repositoryId: 'r2', retry: true });
  assert.equal(dialogTarget({ place: 'header' }, request()), null);
  for (const phase of ['submitting', 'unknown', 'limited']) {
    const held = request({ phase, pendingRepositoryId: 'r1', pendingRetry: true });
    assert.deepEqual(dialogTarget(rowOpener('r2'), held), { opener: rowOpener('r2'), kind: 'confirm', repositoryId: 'r1', retry: true });
    assert.equal(dialogTarget({ place: 'header' }, held).repositoryId, 'r1');
  }
});

test('동의 모달은 분석 가능 목록과 고지를 다 읽고 그 행의 저장소가 목록에 있을 때만 대상으로 정한다', () => {
  const target = dialogTarget(rowOpener('r1'), request());
  assert.equal(shouldSelectTarget(target, request()), true);
  assert.equal(shouldSelectTarget(target, request({ notice: { state: 'failed' } })), true, '고지 실패도 읽기는 끝났다');
  assert.equal(shouldSelectTarget(target, request({ notice: { state: 'loading' } })), false);
  assert.equal(shouldSelectTarget(target, request({ repositories: { state: 'loading' } })), false);
  assert.equal(shouldSelectTarget(dialogTarget(rowOpener('r3'), request()), request()), false, '목록에 없으면 정하지 않는다');
  assert.equal(shouldSelectTarget(target, request({ selectedId: 'r1' })), false);
  assert.equal(shouldSelectTarget(target, request({ message: { tone: 'error', text: '거부' } })), false, '거부로 풀린 뒤 다시 정하지 않는다');
  assert.equal(shouldSelectTarget({ ...target, kind: 'confirm' }, request()), false);
  assert.equal(shouldSelectTarget(null, request()), false);
});

test('동의 모달 내용: 붙잡은 요청·재연동·목록 실패·목록에 없음·대상이 풀림·요청 입력을 서버 판정과 상태 객체의 선택으로 고른다', () => {
  const target = dialogTarget(rowOpener('r1'), request());
  const retryTarget = dialogTarget(rowOpener('r2', 'retry'), request());
  const failedLatest = summary({ repositoryId: 'r2', requestId: 'old', processing: 'FAILED', retry: { allowed: true, reason: 'FAILURE_WITHOUT_RESULTS' } });
  const error = { tone: 'error', text: '거부' };
  assert.deepEqual(dialogView(target, request({ phase: 'unknown', pendingRepositoryId: 'r1' }), null, true), { kind: 'pending' }, '연결 안내로 가리지 않는다');
  assert.deepEqual(dialogView(target, request({ selectedId: 'r1' }), null, true), { kind: 'connection' });
  assert.deepEqual(dialogView(target, request({ repositories: { state: 'failed' } }), null, false), { kind: 'lookup', repositories: { state: 'failed' } });
  assert.deepEqual(dialogView(dialogTarget(rowOpener('r3'), request()), request(), null, false), { kind: 'unlisted' });
  assert.deepEqual(dialogView(target, request({ selectedId: 'r1' }), null, false), { kind: 'form', mode: 'request', retryTarget: null });
  assert.deepEqual(dialogView(target, request({ message: error }), null, false), { kind: 'closed' }, '접수 거부·하루 제한으로 선택이 풀림');
  assert.deepEqual(dialogView(target, request({ selectedId: 'r1', message: error }), null, false), { kind: 'form', mode: 'request', retryTarget: null },
    '고지가 바뀐 거부처럼 대상이 남으면 고지·동의·요청 단추를 남긴다');
  assert.deepEqual(dialogView(target, request({ selectedId: 'r1' }), summary({ repositoryId: 'r1' }), false), { kind: 'closed' }, '그사이 이력이 생기면 첫 요청을 받지 않는다');
  assert.deepEqual(dialogView({ ...target, kind: 'confirm' }, request({ message: { tone: 'success', text: '접수' } }), null, false), { kind: 'closed' });
  assert.deepEqual(dialogView(retryTarget, request({ selectedId: 'r2' }), failedLatest, false),
    { kind: 'form', mode: 'retry', retryTarget: { requestId: 'old', repositoryId: 'r2', retryAllowed: true } });
  assert.deepEqual(dialogView(retryTarget, request({ selectedId: 'r2' }), summary({ repositoryId: 'r2' }), false), { kind: 'closed' }, 'retry.allowed가 거짓이면 더 요청할 수 없다');
  assert.deepEqual(dialogView(retryTarget, request({ selectedId: 'r2' }), null, false), { kind: 'closed' });
});

test('동의 모달을 닫은 뒤 초점: 연 버튼 → 같은 행 펼침 버튼 → 목록 제목, 쪽은 다시 읽은 목록에서 그 행의 쪽, 카드 머리는 버튼이 없으면 열린 탭', () => {
  const rows = (latest) => [
    ...Array.from({ length: 12 }, (_, index) => ({ repositoryId: `x${index}`, displayName: `o/x${index}`, latest: null })),
    { repositoryId: 'r1', displayName: 'o/r1', latest },
  ];
  assert.deepEqual(focusAfterClose(rowOpener('r1'), rows(null), false), { kind: 'row', repositoryId: 'r1', control: 'request', page: 2 });
  assert.deepEqual(focusAfterClose(rowOpener('r1'), rows(summary({ repositoryId: 'r1' })), false), { kind: 'row', repositoryId: 'r1', control: 'expand', page: 2 });
  const allowed = readAnalysis(analysis({ repositoryId: 'r1', processing: 'FAILED', retry: { allowed: true, reason: 'FAILURE_WITHOUT_RESULTS' } }));
  assert.deepEqual(focusAfterClose(rowOpener('r1', 'retry'), rows(allowed), false), { kind: 'row', repositoryId: 'r1', control: 'retry', page: 2 });
  assert.deepEqual(focusAfterClose(rowOpener('r1', 'retry'), rows(summary({ repositoryId: 'r1' })), false), { kind: 'row', repositoryId: 'r1', control: 'expand', page: 2 });
  assert.deepEqual(focusAfterClose(rowOpener('r1'), rows(null).slice(0, 12), false), { kind: 'list-title' }, '목록에서 빠짐·검색으로 걸러짐');
  assert.deepEqual(focusAfterClose(rowOpener('r1'), null, false), { kind: 'list-title' }, '목록을 읽지 못함');
  assert.deepEqual(focusAfterClose({ place: 'header' }, rows(null), true), { kind: 'header-entry' });
  assert.deepEqual(focusAfterClose({ place: 'header' }, rows(null), false), { kind: 'active-tab' });
});
