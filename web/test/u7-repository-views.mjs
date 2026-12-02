// 기존 Node test·TypeScript·React SSR로 실제 JSX의 접근성/조건별 문구를 검사한다(#153·#154·#665).
// 조립(탭·모달·초점 결정)은 repository-management-tabs.test.mjs, CSS 폭·브라우저 초점은 별도의 실제 화면 검사 증거로 남긴다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AddRepositoryPanel, AnalysisRequestDialogBody, ConnectionStatus, RegisteredRepositoriesPanel, RepositoryRegistrationForm, preview,
} from './u7-repository-modules.mjs';
import { TEXT } from '../src/features/analysis-request/analysis-request-store.ts';
import { REGISTERED_MESSAGE } from '../src/features/repository-management/repository-registration-store.ts';
import { STATUS_LABEL, statusDetails, statusIcon } from '../src/features/repository-management/repository-status.ts';

const repository = { repositoryId: '123', ownerLogin: 'owner', name: 'repo', url: 'https://github.com/owner/repo', allowedScopeRevision: 'scope' };
const ready = value => ({ state: 'ready', value });
const base = { repositories: ready([repository]), notice: ready({ noticeRevision: 'notice', text: '<script>untrusted</script>\n고지' }),
  selectedId: '123', phase: 'editing', retryAt: null, pendingRepositoryId: null, pendingRetry: false, message: null };
const store = (snapshot = base) => ({ subscribe: () => () => {}, getSnapshot: () => snapshot, retryWaitSeconds: () => 3,
  canSubmit: () => snapshot.selectedId !== null, canResend: () => true, canRetry: () => true });
const markup = (component, props) => renderToStaticMarkup(createElement(component, props));
const latest = { requestId: 'request', repositoryId: '123', submittedAt: '2026-10-29T00:00:00Z', updatedAt: '2026-10-29T00:00:00Z',
  lifecycle: 'CLOSED', processing: 'SUCCEEDED', application: 'APPLIED', registeredCatchIds: ['catch'], ownerResultsReady: true,
  retryAllowed: false, failures: [], ownCommitObservation: 'FOUND', observedOwnCommitCount: 1, collectionLimitNotes: [] };
const GITHUB_LINK = /href="\/profile\/github"/;
/** 연동 화면 링크 수. 같은 링크를 겹쳐 두지 않았는지 본다. */
const githubLinks = html => (html.match(/href="\/profile\/github"/g) ?? []).length;

const form = { kind: 'form', mode: 'request', retryTarget: null };
const retryForm = { kind: 'form', mode: 'retry', retryTarget: { requestId: 'request', repositoryId: '123', retryAllowed: true } };
const body = (view, snapshot = base, extra = {}) =>
  markup(AnalysisRequestDialogBody, { store: store(snapshot), view, kind: 'request', repositoryName: 'owner/repo', ...extra });

const panel = (overrides = {}) => markup(RegisteredRepositoriesPanel, {
  registered: { state: 'ready', rows: [] }, rows: [], total: 0, search: '', onSearch() {}, page: 1, onPage() {}, expanded: new Set(),
  onToggle() {}, onRequest() {}, onRetry() {}, onShowCatches() {}, onRefresh() {}, listTitleId: 'list', idBase: 'base', ...overrides,
});
const rowPanel = (row, expanded = false) => panel({ rows: [row], total: 1, expanded: new Set(expanded ? [row.repositoryId] : []) });

test('JSX 「URL로 추가」 입력은 보이는 레이블·오류 연결·요청 중 비활성화를 유지하고 버튼 이름이 「등록」이다', () => {
  for (const [phase, failed, message] of [['editing', true, '주소 확인 실패'], ['registering', false, null], ['registered', false, REGISTERED_MESSAGE]]) {
    const html = markup(RepositoryRegistrationForm, { store: store({ url: repository.url, phase, failed, message }), disabled: false });
    assert.match(html, /공개 GitHub 저장소 주소/); assert.match(html, /등록만으로 분석이 시작되지는 않습니다/);
    if (failed) { assert.match(html, /aria-invalid="true"/); assert.match(html, /aria-describedby="[^"]+-message"/); assert.match(html, /role="alert"/); }
    if (phase === 'registering') assert.match(html, /disabled=""[^>]*aria-busy="true"[^>]*>공개 여부 확인 중…/);
    else assert.match(html, />등록<\/button>/);
    if (phase === 'registered') {
      assert.match(html, /role="status"[^>]*>저장소를 등록했습니다. 등록만으로는 분석을 시작하지 않습니다./);
      assert.doesNotMatch(html, /아래 분석 안내/);
    }
  }
  const off = markup(RepositoryRegistrationForm, { store: store({ url: repository.url, phase: 'editing', failed: false, message: null }), disabled: true });
  assert.match(off, /<input[^>]*disabled=""/); assert.match(off, /disabled=""[^>]*>등록<\/button>/);
});

test('JSX 동의 모달은 선택 단계 없이 대상 저장소·고지(텍스트)·동의 문장·요청 버튼을 보인다', () => {
  const html = body(form);
  assert.match(html, /분석할 저장소: <strong>owner\/repo<\/strong>/);
  assert.doesNotMatch(html, /type="radio"/);
  assert.match(html, /<h3[^>]*>분석 안내<\/h3>/);
  assert.match(html, /&lt;script&gt;untrusted&lt;\/script&gt;/); assert.doesNotMatch(html, /<script>/);
  assert.match(html, /\[동의하고 분석 요청\]을 누르면 위 안내에 동의하고 이 저장소의 분석을 요청합니다/);
  assert.match(html, />동의하고 분석 요청<\/button>/);
  assert.match(body(form, { ...base, selectedId: null }), /disabled=""[^>]*>동의하고 분석 요청/);
  const retry = body(retryForm, base, { kind: 'retry' });
  assert.match(retry, /다시 분석할 저장소: <strong>owner\/repo/);
  assert.match(retry, /다시 요청할 때의 분석 안내/); assert.match(retry, /이전 요청의 동의는 다시 쓰지 않습니다/);
  assert.match(retry, />동의하고 다시 요청<\/button>/); assert.doesNotMatch(retry, /동의하고 분석 요청/);
});

test('JSX 분석 가능 목록·고지를 읽지 못하거나 목록에 없으면 지금 실패 안내·이유를 보이고 요청 버튼을 두지 않는다', () => {
  for (const [repositories, text] of [
    [{ state: 'loading' }, /분석할 수 있는 저장소를 불러오고 있습니다/],
    [{ state: 'failed' }, /분석할 수 있는 저장소를 불러오지 못했습니다. 저장소가 없다는 뜻은 아닙니다/],
    [{ state: 'unavailable', code: 'GITHUB_CONNECTION_REQUIRED' }, /GitHub 연동을 다시 확인해야 분석할 저장소를 고를 수 있습니다/],
    [{ state: 'unavailable', code: 'INTERNAL_ERROR' }, /지금은 분석할 저장소를 고를 수 없습니다/],
  ]) {
    const html = body({ kind: 'lookup', repositories }, { ...base, repositories, selectedId: null });
    assert.match(html, text); assert.doesNotMatch(html, /동의하고/);
  }
  assert.match(body(form, { ...base, notice: { state: 'failed' } }), /분석 안내를 불러오지 못했습니다. 안내를 확인해야 분석을 요청할 수 있습니다/);
  assert.match(body(form, { ...base, notice: { state: 'unavailable', code: 'INTERNAL_ERROR' } }), /지금은 분석을 요청할 수 없습니다/);
  const unlisted = body({ kind: 'unlisted' }, { ...base, selectedId: null });
  assert.match(unlisted, /이 저장소는 지금 분석할 수 있는 저장소 목록에 없어 분석을 요청할 수 없습니다/);
  assert.doesNotMatch(unlisted, /동의하고|분석 안내/);
});

test('JSX 접수 거부·하루 제한으로 대상이 풀리면 안내만 보이고, 다시 동의해야 하는 거부는 고지·동의·요청 버튼을 남긴다', () => {
  assert.equal(TEXT.notAllowed, '이 저장소는 지금 분석을 요청할 수 없습니다. 이번 요청은 접수되지 않았습니다. 창을 닫은 뒤 「등록된 저장소」에서 상태를 확인해 주세요.');
  for (const text of [TEXT.notAllowed, TEXT.repositoryPrivate, TEXT.repositoryUnsupported, TEXT.repositoryUnverified, TEXT.dailyLimit]) {
    const html = body({ kind: 'closed' }, { ...base, selectedId: null, message: { tone: 'error', text } });
    assert.ok(html.includes(text)); assert.match(html, /role="alert"/);
    assert.doesNotMatch(html, /<button/); assert.doesNotMatch(html, /분석 안내|동의하고/);
  }
  assert.match(body({ kind: 'closed' }, { ...base, selectedId: null }), /지금 분석을 요청할 수 없습니다. 창을 닫은 뒤/);
  assert.match(body({ kind: 'closed' }, { ...base, selectedId: null }, { kind: 'retry' }), /지금 다시 분석을 요청할 수 없습니다/);
  const consent = body(form, { ...base, message: { tone: 'error', text: TEXT.consent } });
  assert.ok(consent.includes(TEXT.consent)); assert.match(consent, /<h3[^>]*>분석 안내/); assert.match(consent, />동의하고 분석 요청<\/button>/);
});

test('JSX 연결 해제·재인증 필요·확인 중에는 새 요청 대신 재연동 안내를 보이고 링크를 겹치지 않는다', () => {
  for (const [connectionNotice, text] of [
    ['CHECKING', /GitHub 연동 상태를 확인하고 있습니다/],
    ['DISCONNECTED', /GitHub가 연동되어 있지 않아 새 분석을 요청할 수 없습니다/],
    ['REAUTH_REQUIRED', /GitHub 연동을 다시 확인해야 새 분석을 요청할 수 있습니다/],
  ]) {
    const html = body({ kind: 'connection' }, base, { connectionNotice });
    assert.match(html, text); assert.doesNotMatch(html, /동의하고/);
  }
  const linked = body({ kind: 'connection' }, { ...base, message: { tone: 'error', text: TEXT.github, action: 'github' } }, { connectionNotice: 'DISCONNECTED' });
  assert.equal(githubLinks(linked), 1);
});

test('JSX 응답 불명·빈도 제한은 고지·동의 문장·대상과 같은 요청 버튼을 유지한다(동의 모달 안 재인증 안내와 별개)', () => {
  for (const phase of ['submitting', 'unknown', 'limited']) for (const pendingRetry of [false, true]) {
    const snapshot = { ...base, phase, pendingRepositoryId: '123', pendingRetry, retryAt: phase === 'limited' ? 1 : null,
      message: { tone: 'error', text: '합성 안내', action: 'github' } };
    const html = body({ kind: 'pending' }, snapshot, { kind: 'confirm', connectionNotice: 'DISCONNECTED' });
    assert.match(html, /owner\/repo/); assert.match(html, /role="alert"/);
    assert.match(html, phase === 'submitting' ? /요청 중…/ : /같은 요청 다시 보내기/);
    assert.match(html, pendingRetry ? /다시 요청할 때의 분석 안내/ : /<h3[^>]*>분석 안내/);
    assert.match(html, pendingRetry ? /이전 요청의 동의는 다시 쓰지 않습니다/ : /이 동의는 이번 요청에만 쓰입니다/);
    if (phase === 'limited') assert.match(html, /3초/);
    assert.doesNotMatch(html, /GitHub가 연동되어 있지 않아/, '붙잡은 요청은 연결 안내로 가리지 않는다');
  }
});

test('JSX 「등록된 저장소」는 처음 읽는 중·재확인 중·조회 실패·연동 필요·정상 0건·검색 0건을 서로 다른 안내로 보인다', () => {
  assert.match(panel({ registered: { state: 'loading', previous: null }, rows: null, total: null }), /저장소 상태를 불러오고 있습니다/);
  assert.match(panel({ registered: { state: 'checking' }, rows: null, total: null }), /GitHub 연동 상태를 다시 확인하고 있습니다/);
  const failed = panel({ registered: { state: 'failed' }, rows: null, total: null });
  assert.match(failed, /저장소 상태를 불러오지 못했습니다. 분석이 실패한 것은 아닙니다/); assert.match(failed, />다시 불러오기</);
  assert.doesNotMatch(failed, /아직 등록한 저장소가 없습니다/);
  for (const github of ['DISCONNECTED', 'REAUTH_REQUIRED']) {
    const html = panel({ registered: { state: 'failed', github }, rows: null, total: null });
    assert.match(html, /분석이 실패한 것은 아닙니다/); assert.equal(githubLinks(html), 1);
    const withNotice = panel({ registered: { state: 'failed', github }, rows: null, total: null, connection: github });
    assert.equal(githubLinks(withNotice), 1, '탭 위 안내와 링크를 겹치지 않는다');
  }
  const empty = panel();
  assert.match(empty, /아직 등록한 저장소가 없습니다. 「URL로 추가」에서 공개 저장소를 등록할 수 있습니다./);
  assert.doesNotMatch(empty, /불러오지 못했습니다/);
  assert.match(panel({ rows: [], total: 3, search: 'x' }), /검색어와 맞는 저장소가 없습니다/);
  const reloading = panel({ registered: { state: 'loading', previous: [] }, rows: [], total: 0 });
  assert.match(reloading, /저장소 상태를 다시 불러오고 있습니다/); assert.match(reloading, /aria-disabled="true"[^>]*>상태 새로고침/);
});

test('JSX 행은 이름·상태 아이콘과 짧은 상태·행동만 두고, 긴 설명과 「마지막 갱신」은 펼친 상세에만 있다', () => {
  const done = { repositoryId: '1', displayName: 'owner/done', latest: { ...latest, repositoryId: '1' } };
  const collapsed = rowPanel(done);
  assert.match(collapsed, /aria-expanded="false"[^>]*data-control="expand"/);
  assert.ok(collapsed.includes(STATUS_LABEL[statusIcon(done.latest)]));
  assert.doesNotMatch(collapsed, /마지막 갱신|2026/, '접힌 행에는 시각을 두지 않는다');
  assert.match(collapsed, /data-control="catches"[^>]*><span class="visually-hidden">owner\/done <\/span>Catch 보기/);
  assert.doesNotMatch(collapsed, /다시 분석|분석 요청/);
  const opened = rowPanel(done, true);
  assert.match(opened, /aria-expanded="true"/); assert.match(opened, /마지막 갱신/);
  for (const line of statusDetails(done.latest)) assert.ok(opened.includes(line), line);

  const retryable = { repositoryId: '2', displayName: null, latest: { ...latest, repositoryId: '2', retryAllowed: true, processing: 'EMPTY',
    registeredCatchIds: [], ownCommitObservation: 'NONE', observedOwnCommitCount: 0 } };
  const retryHtml = rowPanel(retryable, true);
  assert.match(retryHtml, /저장소 2/); assert.match(retryHtml, /data-control="retry"[^>]*>.*다시 분석/);
  assert.doesNotMatch(retryHtml, /Catch 보기/);
  assert.match(retryHtml, /확인한 범위에서 본인 기록이 없습니다/); assert.match(retryHtml, /등록 목록에서 이 저장소의 이름을 찾지 못해 식별자로 표시합니다/);

  const reanalyzing = { repositoryId: '3', displayName: 'owner/again', latest: { ...latest, repositoryId: '3', lifecycle: 'ACTIVE', processing: 'QUEUED',
    application: 'NOT_READY', registeredCatchIds: [], ownerResultsReady: false } };
  const again = rowPanel(reanalyzing);
  assert.ok(again.includes(STATUS_LABEL.analyzing)); assert.doesNotMatch(again, /Catch 보기/, '재분석이 진행 중이면 Catch 보기가 없다');

  const fresh = rowPanel({ repositoryId: '4', displayName: 'owner/fresh', latest: null });
  assert.match(fresh, /분석 전/); assert.match(fresh, /data-control="request"[^>]*><span class="visually-hidden">owner\/fresh <\/span>분석 요청/);
  assert.doesNotMatch(fresh, /aria-expanded|Catch 보기|다시 분석/);
});

test('JSX 쪽 번호는 두 쪽 이상일 때만 보이고, 지금 쪽은 aria-current·끝의 이전·다음은 aria-disabled이며 제목에 개수가 있다', () => {
  const many = Array.from({ length: 23 }, (_, index) => ({ repositoryId: `r${index + 1}`, displayName: `o/r${index + 1}`, latest: null }));
  const first = panel({ rows: many, total: 23, page: 1 });
  assert.match(first, /<nav aria-label="등록된 저장소 쪽 번호">/);
  assert.match(first, /aria-disabled="true"[^>]*>이전</); assert.match(first, /aria-current="page"[^>]*>1</);
  assert.equal(first.match(/data-repository-id=/g).length, 10);
  const last = panel({ rows: many, total: 23, page: 3 });
  assert.equal(last.match(/data-repository-id=/g).length, 3); assert.match(last, /aria-disabled="true"[^>]*>다음</);
  assert.doesNotMatch(panel({ rows: many.slice(0, 10), total: 10 }), /<nav/);
  assert.match(first, /<h3 id="list" tabindex="-1">등록된 저장소 23개<\/h3>/);
  assert.match(panel({ rows: many.slice(0, 3), total: 23, search: 'r1' }), /등록된 저장소 23개 중 3개/);
  assert.match(panel({ registered: { state: 'failed' }, rows: null, total: null }), /<h3 id="list" tabindex="-1">등록된 저장소<\/h3>/);
});

test('JSX 미연동·재인증 필요면 두 탭 모두에 안내와 연동 화면 링크가 있다', () => {
  const draft = store({ url: '', phase: 'editing', failed: false, message: null });
  for (const [connection, text, link] of [
    ['DISCONNECTED', /GitHub 계정을 연동하면 공개 저장소를 등록하고 분석을 요청할 수 있습니다/, />GitHub 연동하기</],
    ['REAUTH_REQUIRED', /GitHub 연동을 다시 확인해야 저장소를 등록하고 분석을 요청할 수 있습니다/, />GitHub 다시 연동하기</],
  ]) {
    for (const html of [panel({ connection }), markup(AddRepositoryPanel, { registration: draft, disabled: true, connection })]) {
      assert.match(html, text); assert.match(html, link); assert.match(html, GITHUB_LINK);
    }
  }
  assert.doesNotMatch(markup(AddRepositoryPanel, { registration: draft, disabled: false }), GITHUB_LINK);
});

test('JSX 카드 머리는 연동 상태를 보이고 연결됨이면 [연결 관리]를 두지 않는다', () => {
  const status = github => markup(ConnectionStatus, { github, onRetry() {} });
  assert.match(status({ state: 'loading' }), /연동 상태를 확인하고 있습니다/);
  assert.match(status({ state: 'failed' }), /연동 상태를 불러오지 못했습니다.*>다시 불러오기</);
  const connected = status(ready('CONNECTED'));
  assert.match(connected, /GitHub 연결됨/); assert.doesNotMatch(connected, /연결 관리|<a /);
  assert.match(status(ready('DISCONNECTED')), /GitHub 연동 안 됨.*href="\/profile\/github"[^>]*>GitHub 연동하기</);
  assert.match(status(ready('REAUTH_REQUIRED')), /GitHub 다시 연동 필요.*href="\/profile\/github"[^>]*>GitHub 다시 연동하기</);
});

test('preview 합성 응답은 제품 web 응답 해석을 통과하고 주소로 상태별 시나리오를 바꾼다', async () => {
  const prior = globalThis.window; globalThis.window = { location: { search: '?delay=0' } };
  const visit = search => { window.location.search = `?${search}&delay=0`; };
  try {
    assert.match(markup(preview.RepositoryManagementPreview, {}), /저장소 관리 · 모의 응답/);
    assert.equal((await preview.repositoryApi.githubState()).data, 'CONNECTED');
    const listed = (await preview.repositoryApi.repositories()).data;
    const analyses = (await preview.repositoryApi.analyses()).data;
    assert.ok(listed.length > 10, '두 쪽 이상');
    assert.ok(listed.some(row => !analyses.some(item => item.repositoryId === row.repositoryId)), '분석 전 저장소가 있다');
    assert.ok(analyses.some(row => row.ownCommitObservation === 'NONE'));
    assert.equal((await preview.repositoryApi.register(repository.url)).kind, 'success');
    const count = (await preview.repositoryApi.repositories()).data.length;
    assert.equal((await preview.repositoryApi.register(repository.url)).kind, 'success');
    assert.equal((await preview.repositoryApi.repositories()).data.length, count, '같은 주소를 다시 등록해도 겹쳐 더하지 않는다');
    assert.equal((await preview.repositoryApi.register('bad')).code, 'REPOSITORY_URL_INVALID');
    visit('scenario=many'); assert.ok((await preview.repositoryApi.repositories()).data.length > 200);
    visit('scenario=empty'); assert.deepEqual((await preview.repositoryApi.repositories()).data, []);
    visit('scenario=no-history'); assert.deepEqual((await preview.repositoryApi.analyses()).data, []);
    visit('scenario=failed'); assert.notEqual((await preview.repositoryApi.repositories()).kind, 'success');
    visit('scenario=me-failed'); assert.notEqual((await preview.repositoryApi.githubState()).kind, 'success');
    for (const value of ['disconnected', 'reauth']) {
      visit('scenario=' + value);
      assert.equal((await preview.repositoryApi.repositories()).code, 'GITHUB_CONNECTION_REQUIRED');
      assert.equal((await preview.repositoryApi.githubState()).data, value === 'reauth' ? 'REAUTH_REQUIRED' : 'DISCONNECTED');
    }
    visit('scenario=list-403');
    assert.equal((await preview.repositoryApi.repositories()).code, 'GITHUB_CONNECTION_REQUIRED');
    assert.equal((await preview.repositoryApi.githubState()).data, 'REAUTH_REQUIRED', '목록 403 뒤 재확인 결과');
    visit('scenario=list-403-me-failed'); assert.notEqual((await preview.repositoryApi.githubState()).kind, 'success');
    for (const code of ['REPOSITORY_PRIVATE', 'REPOSITORY_UNSUPPORTED', 'REPOSITORY_UNVERIFIED']) {
      visit('registration=' + code);
      assert.equal((await preview.repositoryApi.register(repository.url)).code, code);
    }
    for (const mode of ['accepted', 'existing', 'daily-limit', 'in-progress', 'consent', 'github', 'not-allowed', 'private', 'unsupported', 'unverified',
      'unavailable', 'deferred', 'retry-not-allowed', 'retry-missing', 'unknown', 'limited']) {
      visit('intake=' + mode);
      const key = 'preview-' + mode, request = { repositoryId: '123', retryOfRequestId: 'r', consent: { accepted: true, noticeRevision: 'n', scopeRevision: 'v1' } };
      assert.ok((await preview.requestApi.create(request, key)).kind);
      if (mode === 'unknown' || mode === 'limited') assert.equal((await preview.requestApi.create(request, key)).kind, 'success');
    }
    for (const [mode, code] of [['private', 'REPOSITORY_PRIVATE'], ['unsupported', 'REPOSITORY_UNSUPPORTED'], ['unverified', 'REPOSITORY_UNVERIFIED'], ['not-allowed', 'REPOSITORY_NOT_ALLOWED']]) {
      visit('intake=' + mode);
      assert.equal((await preview.requestApi.create({ repositoryId: '123', consent: { accepted: true, noticeRevision: 'n', scopeRevision: 'v1' } }, 'k-' + mode)).code, code);
    }
    for (const mode of ['accepted', 'notice-failed', 'notice-unavailable']) { visit('intake=' + mode); assert.ok((await preview.requestApi.notice()).kind); }
    assert.equal((await preview.catchApi.list({})).kind, 'success');
  } finally { globalThis.window = prior; }
});
