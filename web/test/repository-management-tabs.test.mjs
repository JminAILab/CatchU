// 저장소 관리(#665) 조립 시험. 두 탭과 탭 사이 상태 유지, 번호 페이지·검색, 동의 모달 열기·닫기와 닫은 뒤 초점, 내 자산(B) 콜백을 본다.
// u7-hooks.mjs의 하네스로 DOM 없이 상태·효과를 직접 돌린다. 초점은 가짜 루트(querySelector)로 어느 요소를 골랐는지만 보고,
// 실제 dialog·키보드·초점 이동은 /preview/repository-management 브라우저 확인이 맡는다. 응답은 모두 합성이다.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { createHookHarness } from './u7-hooks.mjs';
import {
  AddRepositoryPanel, AnalysisRequestDialogBody, RegisteredRepositoriesPanel, RepositoryManagement, TabStrip, elements,
} from './u7-repository-modules.mjs';
import { TEXT } from '../src/features/analysis-request/analysis-request-store.ts';
import { createRepositoryAreaStore, shownRows } from '../src/features/repository-management/repository-area-store.ts';
import { REGISTERED_MESSAGE } from '../src/features/repository-management/repository-registration-store.ts';
import { pageRows } from '../src/features/repository-management/repository-status.ts';

const tick = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };
const ok = (data) => ({ kind: 'success', data });
const refused = (status, code) => ({ kind: 'api-error', status, code, message: '합성 거부' });
const lost = () => refused(503, 'INTERNAL_ERROR');
const repo = (id, name = id) => ({ repositoryId: id, name, ownerLogin: 'octo', url: `https://github.com/octo/${name}`, allowedScopeRevision: 'v1' });
let minute = 0;
function history(repositoryId, overrides = {}) {
  minute += 1;
  const time = new Date(Date.UTC(2026, 10, 1, 0, minute)).toISOString();
  return { requestId: `req-${repositoryId}-${minute}`, repositoryId, submittedAt: time, updatedAt: time, lifecycle: 'CLOSED', processing: 'SUCCEEDED',
    application: 'APPLIED', registeredCatchIds: ['catch'], ownerResultsReady: true, retryAllowed: false, failures: [], ownCommitObservation: 'FOUND',
    observedOwnCommitCount: 1, collectionLimitNotes: [], ...overrides };
}
const queued = (repositoryId) => history(repositoryId, { lifecycle: 'ACTIVE', processing: 'QUEUED', application: 'NOT_READY', registeredCatchIds: [], ownerResultsReady: false });
const accepted = (body) => ok({ kind: 'accepted', status: queued(body.repositoryId) });
/** 저장소 n개(r01…, 이름 repo-01…). */
const many = (count) => Array.from({ length: count }, (_, index) => { const n = String(index + 1).padStart(2, '0'); return repo(`r${n}`, `repo-${n}`); });
/** 응답 하나. 배열이면 부를 때마다 앞에서 하나씩 쓰고, 함수면 인자로 부른다. */
function respond(source, ...args) {
  const next = Array.isArray(source) ? source.shift() : source;
  return Promise.resolve(typeof next === 'function' ? next(...args) : next);
}

/** 합성 API와 B 콜백을 붙여 조립을 하네스로 띄운다. 호출 수·본문과 B 콜백 호출을 기록한다. */
function mount(options = {}) {
  const calls = { me: 0, repositories: 0, analyses: 0, analyzable: 0, notice: 0, create: [], register: [] };
  const env = {
    calls,
    github: options.github ?? 'CONNECTED',
    repositories: options.repositories ?? [repo('r1', 'alpha'), repo('r2', 'beta'), repo('r3', 'gamma')],
    analyses: options.analyses ?? [history('r1'), history('r2', { processing: 'FAILED', retryAllowed: true, registeredCatchIds: [], ownerResultsReady: false })],
    /** 있으면 등록 목록·이력 응답을 이 약속이 풀릴 때까지 늦춘다(다시 읽는 중). */
    gate: null,
    bound: { opened: 0, closed: 0, shown: [], registered: [] },
  };
  const later = (make) => (env.gate ? env.gate.promise : Promise.resolve()).then(make);
  const api = {
    githubState: () => { calls.me += 1; return options.me ? respond(options.me) : Promise.resolve(ok(env.github)); },
    repositories: () => { calls.repositories += 1; return later(() => (options.list ? respond(options.list) : ok(env.repositories))); },
    analyses: () => { calls.analyses += 1; return later(() => ok(env.analyses)); },
    analyzableRepositories: () => { calls.analyzable += 1; return options.analyzable ? respond(options.analyzable) : Promise.resolve(ok(env.repositories)); },
    register: (url) => {
      calls.register.push(url);
      const added = repo('r9', 'added');
      if (!env.repositories.some((item) => item.repositoryId === added.repositoryId)) env.repositories = [...env.repositories, added];
      return Promise.resolve(ok({ ...added, registrationId: 'g9' }));
    },
  };
  const requestApi = {
    notice: () => { calls.notice += 1; return Promise.resolve(ok({ noticeRevision: 'n1', text: '합성 안내' })); },
    create: (body, key) => { calls.create.push({ body, key }); return respond(options.create ?? accepted, body); },
  };
  const bindings = {
    onOpen: () => { env.bound.opened += 1; },
    onClosed: () => { env.bound.closed += 1; },
    onShowRepository: (id) => { env.bound.shown.push(id); },
    onRepositoryRegistered: (id) => { env.bound.registered.push(id); },
  };
  const harness = createHookHarness(RepositoryManagement, { api, bindings, requestApi });
  let tree = null;
  const find = (predicate) => elements(tree).find(predicate);
  return Object.assign(env, {
    harness,
    find,
    async settle(rounds = 6) {
      for (let index = 0; index < rounds; index += 1) { tree = harness.render(); harness.effects(); await tick(); }
      return tree;
    },
    tabs: () => find((element) => element.type === TabStrip),
    registered: () => find((element) => element.type === RegisteredRepositoriesPanel),
    add: () => find((element) => element.type === AddRepositoryPanel),
    body: () => find((element) => element.type === AnalysisRequestDialogBody),
    button: (text) => find((element) => element.type === 'button' && element.props.children === text),
    dialog: () => find((element) => element.type === 'dialog'),
  });
}

// 가짜 DOM. 조립이 초점을 줄 요소를 고르는 선택자만 흉내 내고, focus()를 부른 요소 이름을 기록한다.
let dom;
beforeEach(() => {
  const focused = [];
  const element = (name) => ({ name, focus() { focused.push(name); globalThis.document.activeElement = this; } });
  const heading = { name: 'catch-list-title', attributes: {}, hasAttribute(key) { return key in this.attributes; },
    setAttribute(key, value) { this.attributes[key] = value; }, focus() { focused.push(this.name); globalThis.document.activeElement = this; } };
  globalThis.document = { activeElement: null, body: { name: 'body' }, getElementById: (id) => (id === 'catch-list-title' ? heading : null) };
  dom = {
    focused, heading, ids: () => [], last: () => focused.at(-1),
    root: {
      querySelectorAll(selector) {
        assert.equal(selector, '[data-repository-id]');
        return dom.ids().map((id) => ({ dataset: { repositoryId: id },
          querySelector: (control) => element(`row:${id}:${/data-control="(\w+)"/.exec(control)[1]}`) }));
      },
      querySelector(selector) {
        if (selector.startsWith('[id="')) return element('list-title');
        if (selector === '[role="tab"][aria-selected="true"]') return element('active-tab');
        if (selector === '[data-page][aria-current="page"]') return element('current-page');
        return null;
      },
    },
    header: element('header-entry'),
  };
});
afterEach(() => { delete globalThis.document; });

/** 렌더된 영역 루트와 카드 머리 버튼에 가짜 요소를 붙인다(하네스는 ref를 연결하지 않는다). */
function attach(view) {
  view.find((element) => element.type === 'section').props.ref.current = dom.root;
  dom.ids = () => [...new Set([...view.repositories, ...view.analyses].map((item) => item.repositoryId))];
}
function attachHeader(view) { view.button('보낸 분석 요청 확인').props.ref.current = dom.header; }

test('두 탭 「등록된 저장소」·「URL로 추가」만 이 순서로 있고, 목록 조회와 주소 등록을 모달 없이 페이지 안에서 한다', async () => {
  const view = mount();
  try {
    await view.settle();
    const tabs = view.tabs();
    assert.deepEqual(tabs.props.tabs.map((tab) => [tab.id, tab.label]), [['registered', '등록된 저장소'], ['add', 'URL로 추가']]);
    assert.equal(tabs.props.label, '저장소 관리'); assert.equal(tabs.props.active, 'registered'); assert.equal(tabs.props.keepInactive, undefined);
    assert.ok(view.find((element) => element.type === 'h2' && element.props.children === '저장소 관리'));
    assert.equal(view.button('연결 관리'), undefined);
    assert.deepEqual(view.registered().props.rows.map((row) => row.repositoryId), ['r2', 'r1', 'r3']);
    assert.ok(view.add().props.registration, '주소 입력은 탭 안에 있다');
    assert.equal(view.body(), undefined); assert.equal(view.bound.opened, 0);
    assert.deepEqual([view.calls.repositories, view.calls.analyzable, view.calls.notice], [1, 0, 0]);
  } finally { view.harness.dispose(); }
});

test('탭을 오가도 검색어·쪽·펼친 행·주소 초안이 유지된다', async () => {
  const view = mount({ repositories: many(25), analyses: [history('r01')] });
  try {
    await view.settle();
    view.registered().props.onSearch('repo'); await view.settle();
    view.registered().props.onPage(2); await view.settle();
    view.registered().props.onToggle('r01'); await view.settle();
    view.add().props.registration.change('https://github.com/octo/draft');
    view.tabs().props.onChange('add'); await view.settle();
    assert.equal(view.tabs().props.active, 'add');
    view.tabs().props.onChange('registered'); await view.settle();
    const panel = view.registered().props;
    assert.equal(panel.search, 'repo'); assert.equal(panel.page, 2); assert.ok(panel.expanded.has('r01'));
    assert.equal(view.add().props.registration.getSnapshot().url, 'https://github.com/octo/draft');
  } finally { view.harness.dispose(); }
});

test('확인하지 못한 요청은 탭을 오가도 남고, 연결됨이어도 [보낸 분석 요청 확인]으로 같은 요청을 다시 확인한다', async () => {
  const view = mount({ create: [lost, accepted] });
  try {
    await view.settle();
    view.registered().props.onRequest('r3'); await view.settle();
    const store = view.body().props.store;
    assert.equal(store.getSnapshot().selectedId, 'r3');
    await store.submit(); await view.settle();
    assert.equal(store.getSnapshot().phase, 'unknown'); assert.equal(view.body().props.view.kind, 'pending');
    view.button('닫기').props.onClick(); await view.settle();
    view.tabs().props.onChange('add'); await view.settle();
    view.tabs().props.onChange('registered'); await view.settle();
    assert.equal(store.getSnapshot().phase, 'unknown', '탭 전환으로 버리지 않는다');
    assert.ok(view.button('보낸 분석 요청 확인'), '연결됨이어도 카드 머리에 보인다');
    const reads = [view.calls.analyzable, view.calls.notice];
    view.button('보낸 분석 요청 확인').props.onClick(); await view.settle();
    assert.equal(view.body().props.kind, 'confirm'); assert.equal(view.body().props.view.kind, 'pending');
    assert.equal(view.body().props.repositoryName, 'octo/gamma');
    view.button('닫기').props.onClick(); await view.settle();
    view.registered().props.onRetry('r2'); await view.settle();
    assert.equal(view.body().props.kind, 'confirm', '다른 행에서 열어도 그 요청의 확인이 먼저다');
    assert.equal(view.body().props.repositoryName, 'octo/gamma');
    assert.deepEqual([view.calls.analyzable, view.calls.notice], reads, '분석 가능 목록과 고지를 새로 읽지 않는다');
    assert.equal(view.calls.create.length, 1, '여는 것만으로 보내지 않는다');
    await store.resend(); await view.settle();
    assert.equal(view.calls.create.length, 2); assert.deepEqual(view.calls.create[1], view.calls.create[0], '같은 키·같은 본문');
    assert.equal(view.button('보낸 분석 요청 확인'), undefined, '결과가 확인되면 사라진다');
    assert.equal(view.body().props.view.kind, 'closed');
  } finally { view.harness.dispose(); }
});

test('검색어를 바꾸면 1쪽으로 가고, 다시 읽는 동안 검색어·쪽을 바꿔도 다 읽은 뒤에는 지금 검색어·쪽에 맞는 목록이 보인다', async () => {
  const view = mount({ repositories: many(25), analyses: [] });
  try {
    await view.settle();
    view.registered().props.onPage(3); await view.settle();
    assert.equal(view.registered().props.page, 3);
    view.registered().props.onSearch('repo-1'); await view.settle();
    assert.equal(view.registered().props.page, 1);
    assert.deepEqual(view.registered().props.rows.map((row) => row.repositoryId), ['r10', 'r11', 'r12', 'r13', 'r14', 'r15', 'r16', 'r17', 'r18', 'r19']);
    view.gate = deferred();
    view.registered().props.onRefresh(); await view.settle();
    assert.equal(view.registered().props.registered.state, 'loading');
    assert.equal(view.registered().props.rows.length, 10, '다시 읽는 동안 앞 목록을 남긴다');
    view.registered().props.onSearch(''); view.registered().props.onPage(3); await view.settle();
    view.repositories = many(22);
    view.gate.resolve(); view.gate = null; await view.settle();
    const panel = view.registered().props;
    assert.equal(panel.registered.state, 'ready'); assert.equal(panel.total, 22); assert.equal(panel.search, ''); assert.equal(panel.page, 3);
    assert.deepEqual(pageRows(panel.rows, panel.page).map((row) => row.repositoryId), ['r21', 'r22']);
  } finally { view.harness.dispose(); }
});

test('쪽을 옮기면 현재 쪽 단추에 초점이 간다', async () => {
  const view = mount({ repositories: many(25), analyses: [] });
  try {
    await view.settle(); attach(view);
    view.registered().props.onPage(2); await view.settle();
    assert.equal(view.registered().props.page, 2); assert.equal(dom.last(), 'current-page');
    view.registered().props.onPage(3); await view.settle();
    assert.deepEqual(dom.focused, ['current-page', 'current-page']);
  } finally { view.harness.dispose(); }
});

test('행에서 연 동의 모달을 닫으면 연 버튼, 그 버튼이 없어지면 같은 행의 펼침 버튼, 행이 없으면 목록 제목으로 초점이 가고 그 행이 있는 쪽이 보인다', async () => {
  // r01·r02는 이력이 있어 앞에 오고, 분석 전 r12는 12번째(2쪽)다.
  const view = mount({ repositories: many(25), analyses: [history('r01'), history('r02')] });
  try {
    await view.settle(); attach(view);
    view.registered().props.onPage(2); await view.settle();
    view.registered().props.onRequest('r12'); await view.settle();
    view.button('닫기').props.onClick(); await view.settle();
    assert.equal(dom.last(), 'row:r12:request'); assert.equal(view.registered().props.page, 2); assert.equal(view.bound.closed, 1);

    // 접수되면 목록을 다시 읽는다. 다시 읽는 중에 닫으면 지금 목록으로 먼저 돌려주고, 다 읽은 뒤 [분석 요청]이 없어졌으면 펼침 버튼으로 옮긴다.
    view.registered().props.onRequest('r12'); await view.settle();
    view.gate = deferred();
    await view.body().props.store.submit(); await view.settle();
    assert.equal(view.registered().props.registered.state, 'loading');
    view.button('닫기').props.onClick(); await view.settle();
    assert.equal(dom.last(), 'row:r12:request');
    view.analyses = [...view.analyses, queued('r12')];
    view.gate.resolve(); view.gate = null; await view.settle();
    assert.equal(dom.last(), 'row:r12:expand');
    assert.equal(view.registered().props.page, 1, '다시 읽은 목록에서 그 행(가장 최근 요청)은 1쪽이다');

    // 다시 읽은 목록에서 행이 빠졌으면 목록 제목으로 돌려준다.
    view.registered().props.onRequest('r13'); await view.settle();
    view.gate = deferred();
    await view.body().props.store.submit(); await view.settle();
    view.button('닫기').props.onClick(); await view.settle();
    view.repositories = view.repositories.filter((item) => item.repositoryId !== 'r13');
    view.gate.resolve(); view.gate = null; await view.settle();
    assert.equal(dom.last(), 'list-title');
  } finally { view.harness.dispose(); }
});

test('카드 머리 [보낸 분석 요청 확인]으로 연 모달을 닫으면 그 버튼으로, 버튼이 없어졌으면 지금 열린 탭으로 초점이 간다', async () => {
  const view = mount({ create: [lost, accepted] });
  try {
    await view.settle(); attach(view);
    view.registered().props.onRequest('r3'); await view.settle();
    await view.body().props.store.submit(); await view.settle();
    view.button('닫기').props.onClick(); await view.settle();
    attachHeader(view);
    view.button('보낸 분석 요청 확인').props.onClick(); await view.settle();
    view.button('닫기').props.onClick(); await view.settle();
    assert.equal(dom.last(), 'header-entry');
    view.button('보낸 분석 요청 확인').props.onClick(); await view.settle();
    await view.body().props.store.resend(); await view.settle();
    assert.equal(view.button('보낸 분석 요청 확인'), undefined);
    view.button('닫기').props.onClick(); await view.settle();
    assert.equal(dom.last(), 'active-tab');
  } finally { view.harness.dispose(); }
});

test('동의 모달을 열 때 onOpen, 닫기·×·Esc·바깥 누름마다 onClosed를 한 번 부르고, [Catch 보기]는 onShowRepository만 부른 뒤 내 Catch 목록으로 초점을 옮긴다', async () => {
  const view = mount();
  try {
    await view.settle();
    const open = async () => { view.registered().props.onRequest('r3'); await view.settle(); };
    await open(); assert.equal(view.bound.opened, 1);
    assert.ok(view.find((element) => element.type?.name === 'ModalReauthNotice'), '동의 모달 안의 재인증 안내');
    view.button('닫기').props.onClick(); await view.settle(); assert.equal(view.bound.closed, 1);
    await open();
    view.find((element) => element.type === 'button' && element.props['aria-label'] === '닫기').props.onClick(); await view.settle();
    assert.equal(view.bound.closed, 2);
    await open(); let prevented = false;
    view.dialog().props.onCancel({ preventDefault: () => { prevented = true; } }); await view.settle();
    assert.equal(view.bound.closed, 3); assert.equal(prevented, true);
    await open();
    const backdrop = view.dialog(), inside = {};
    backdrop.props.onPointerDown({ target: inside, currentTarget: backdrop }); backdrop.props.onClick({ target: inside, currentTarget: backdrop });
    await view.settle(); assert.equal(view.bound.closed, 3, '창 안을 누르면 닫지 않는다');
    backdrop.props.onPointerDown({ target: backdrop, currentTarget: backdrop }); backdrop.props.onClick({ target: backdrop, currentTarget: backdrop });
    await view.settle(); assert.deepEqual([view.bound.opened, view.bound.closed], [4, 4]);
    view.dialog().props.onCancel({ preventDefault() {} }); await view.settle();
    assert.equal(view.bound.closed, 4, '닫힌 뒤에는 다시 부르지 않는다');

    view.registered().props.onShowCatches('r1'); await view.settle();
    assert.deepEqual(view.bound.shown, ['r1']); assert.deepEqual([view.bound.opened, view.bound.closed], [4, 4]);
    assert.equal(dom.last(), 'catch-list-title'); assert.equal(dom.heading.attributes.tabindex, '-1');
  } finally { view.harness.dispose(); }
});

test('URL 등록에 성공하면 등록된 저장소와 저장소 이름만 다시 읽고, 모달·onClosed·분석 요청·고지 읽기는 하지 않는다', async () => {
  const view = mount();
  try {
    await view.settle();
    const before = [view.calls.repositories, view.calls.analyses];
    const registration = view.add().props.registration;
    registration.change('https://github.com/octo/added'); await registration.submit(); await view.settle();
    assert.deepEqual(view.calls.register, ['https://github.com/octo/added']);
    assert.equal(registration.getSnapshot().message, REGISTERED_MESSAGE);
    assert.deepEqual(view.bound.registered, ['r9'], '저장소 이름 다시 읽기 연결을 한 번 부른다');
    assert.deepEqual([view.calls.repositories, view.calls.analyses], [before[0] + 1, before[1] + 1]);
    assert.ok(view.registered().props.rows.some((row) => row.repositoryId === 'r9' && row.latest === null), '분석 전으로 목록에 반영');
    assert.deepEqual([view.bound.opened, view.bound.closed], [0, 0]);
    assert.deepEqual([view.calls.analyzable, view.calls.notice, view.calls.create.length], [0, 0, 0], '등록만으로 분석 요청을 만들지 않는다');
    assert.equal(view.body(), undefined);
  } finally { view.harness.dispose(); }
});

test('새 요청 동의 모달은 분석 가능 목록과 고지를 읽은 뒤 그 행의 저장소가 목록에 있을 때만 대상으로 정한다', async () => {
  for (const [analyzable, kind] of [[undefined, 'form'], [ok([repo('r1', 'alpha')]), 'unlisted'], [{ kind: 'lookup-failed', status: null, code: 'LOOKUP_FAILED' }, 'lookup']]) {
    const view = mount(analyzable ? { analyzable } : {});
    try {
      await view.settle();
      view.registered().props.onRequest('r3'); await view.settle();
      assert.deepEqual([view.calls.analyzable, view.calls.notice], [1, 1]);
      const body = view.body().props;
      assert.equal(body.view.kind, kind); assert.equal(body.kind, 'request'); assert.equal(body.repositoryName, 'octo/gamma');
      assert.equal(body.store.getSnapshot().selectedId, kind === 'form' ? 'r3' : null);
    } finally { view.harness.dispose(); }
  }
});

test('[다시 분석]은 서버 retry.allowed 행에서 재요청 동의 모달을 열고 이전 요청을 잇는다', async () => {
  const view = mount();
  try {
    await view.settle();
    view.registered().props.onRetry('r2'); await view.settle();
    const body = view.body().props;
    assert.equal(body.kind, 'retry'); assert.equal(body.view.kind, 'form'); assert.equal(body.view.mode, 'retry');
    assert.equal(body.view.retryTarget.requestId, view.analyses[1].requestId);
    await body.store.retry(body.view.retryTarget); await view.settle();
    assert.equal(view.calls.create[0].body.retryOfRequestId, view.analyses[1].requestId);
  } finally { view.harness.dispose(); }
});

test('접수 거부 4종·하루 제한으로 대상이 풀리면 안내만 남고, 다시 동의해야 하는 거부·응답 불명은 고지·동의·요청 단추를 남기며 지금 규칙대로 다시 읽는다', async () => {
  const cases = [
    [accepted, 'closed', TEXT.accepted, 'list'],
    [refused(403, 'REPOSITORY_NOT_ALLOWED'), 'closed', TEXT.notAllowed, 'analyzable'],
    [refused(403, 'REPOSITORY_PRIVATE'), 'closed', TEXT.repositoryPrivate, 'analyzable'],
    [refused(403, 'REPOSITORY_UNSUPPORTED'), 'closed', TEXT.repositoryUnsupported, 'analyzable'],
    [refused(422, 'REPOSITORY_UNVERIFIED'), 'closed', TEXT.repositoryUnverified, 'analyzable'],
    [refused(429, 'DAILY_LIMIT_REACHED'), 'closed', TEXT.dailyLimit, null],
    [refused(403, 'CONSENT_REQUIRED'), 'form', TEXT.consent, 'notice'],
    [refused(409, 'ANALYSIS_IN_PROGRESS'), 'form', TEXT.inProgress, 'list'],
    [refused(403, 'GITHUB_CONNECTION_REQUIRED'), 'form', TEXT.github, 'list'],
    [lost(), 'pending', TEXT.unknown, null],
  ];
  for (const [result, kind, text, reread] of cases) {
    const view = mount({ create: result });
    try {
      await view.settle();
      view.registered().props.onRequest('r3'); await view.settle();
      const before = { ...view.calls };
      await view.body().props.store.submit(); await view.settle();
      const body = view.body().props;
      const label = typeof result === 'function' ? 'accepted' : result.code;
      assert.equal(body.view.kind, kind, label); assert.equal(body.store.getSnapshot().message.text, text, label);
      const grew = { list: view.calls.repositories - before.repositories, analyzable: view.calls.analyzable - before.analyzable, notice: view.calls.notice - before.notice };
      if (reread === 'list') assert.equal(grew.list, 1, `${label}: 등록된 저장소를 다시 읽는다`);
      if (reread === 'analyzable') assert.equal(grew.analyzable, 1, `${label}: 분석 가능 목록을 다시 읽는다`);
      if (reread === 'notice') assert.deepEqual([grew.analyzable, grew.notice], [1, 1], `${label}: 목록·고지를 다시 읽는다`);
      if (reread === null) assert.deepEqual(grew, { list: 0, analyzable: 0, notice: 0 }, label);
    } finally { view.harness.dispose(); }
  }
});

test('상태를 시간에 따라 자동으로 다시 읽지 않는다(타이머·반복 조회 없음)', async () => {
  const realTimeout = globalThis.setTimeout, realInterval = globalThis.setInterval;
  let timers = 0;
  globalThis.setTimeout = (...args) => { timers += 1; return realTimeout(...args); };
  globalThis.setInterval = (...args) => { timers += 1; return realInterval(...args); };
  const view = mount();
  try {
    await view.settle();
    view.registered().props.onRequest('r3'); await view.settle();
    view.button('닫기').props.onClick(); await view.settle();
    const snapshot = () => JSON.stringify(view.calls);
    const reads = snapshot();
    for (let index = 0; index < 5; index += 1) await view.settle();
    assert.equal(snapshot(), reads); assert.equal(timers, 0);
  } finally {
    globalThis.setTimeout = realTimeout; globalThis.setInterval = realInterval;
    view.harness.dispose();
  }
});

test('미연동이면 두 탭 모두 연동 안내를 받고 주소 등록을 막으며, 목록 403은 연동 상태를 한 번만 다시 읽는다', async () => {
  const view = mount({ github: 'DISCONNECTED', list: refused(403, 'GITHUB_CONNECTION_REQUIRED') });
  try {
    await view.settle();
    assert.equal(view.registered().props.connection, 'DISCONNECTED'); assert.equal(view.add().props.connection, 'DISCONNECTED');
    assert.equal(view.add().props.disabled, true);
    assert.deepEqual(view.registered().props.registered, { state: 'failed', github: 'DISCONNECTED' });
    assert.deepEqual([view.calls.repositories, view.calls.me], [1, 2], '처음 조회와 403 뒤 재조회 한 번');
    for (let index = 0; index < 3; index += 1) await view.settle();
    assert.deepEqual([view.calls.repositories, view.calls.me], [1, 2], '자동으로 반복하지 않는다');
  } finally { view.harness.dispose(); }
});

test('「등록된 저장소」를 여러 번 다시 읽으면 먼저 보낸 조회의 늦은 응답이 최신 결과를 덮지 않는다', async () => {
  const first = deferred(), second = deferred();
  const replies = [first.promise, second.promise];
  const area = createRepositoryAreaStore({ githubState: async () => ok('CONNECTED'), repositories: () => replies.shift(), analyses: async () => ok([]) });
  const older = area.loadList(), newer = area.loadList();
  second.resolve(ok([repo('new')])); await newer;
  first.resolve(ok([repo('old')])); await older;
  assert.deepEqual(shownRows(area.getSnapshot().registered).map((row) => row.repositoryId), ['new']);
  area.dispose();
});

test('다시 읽는 동안에는 앞 목록을 남겨 행과 초점이 돌아갈 버튼이 사라지지 않는다', async () => {
  const gate = deferred(); let call = 0;
  const area = createRepositoryAreaStore({ githubState: async () => ok('CONNECTED'),
    repositories: () => (call++ === 0 ? Promise.resolve(ok([repo('a')])) : gate.promise), analyses: async () => ok([]) });
  await area.loadList();
  const reload = area.loadList();
  assert.equal(area.getSnapshot().registered.state, 'loading');
  assert.deepEqual(shownRows(area.getSnapshot().registered).map((row) => row.repositoryId), ['a']);
  gate.resolve(ok([repo('b')])); await reload;
  assert.deepEqual(shownRows(area.getSnapshot().registered).map((row) => row.repositoryId), ['b']);
  area.dispose();
});

test('목록 403이면 연동 상태를 한 번 다시 읽어 확인된 값으로 안내를 바꾸고, 재조회 실패는 미연동으로 단정하지 않으며, 다른 오류는 조회 실패다', async () => {
  for (const [me, expected] of [
    [ok('REAUTH_REQUIRED'), { github: { state: 'ready', value: 'REAUTH_REQUIRED' }, registered: { state: 'failed', github: 'REAUTH_REQUIRED' } }],
    [ok('CONNECTED'), { github: { state: 'ready', value: 'CONNECTED' }, registered: { state: 'failed' } }],
    [refused(500, 'INTERNAL_ERROR'), { github: { state: 'failed' }, registered: { state: 'failed' } }],
  ]) {
    let meCalls = 0, listCalls = 0;
    const area = createRepositoryAreaStore({
      githubState: async () => { meCalls += 1; return me; },
      repositories: async () => { listCalls += 1; return refused(403, 'GITHUB_CONNECTION_REQUIRED'); },
      analyses: async () => ok([]),
    });
    const states = [];
    area.subscribe(() => states.push(area.getSnapshot().registered.state));
    await area.loadList();
    assert.deepEqual(area.getSnapshot(), expected);
    assert.deepEqual([meCalls, listCalls], [1, 1]); assert.ok(states.includes('checking'));
    area.dispose();
  }
  let meCalls = 0;
  const area = createRepositoryAreaStore({ githubState: async () => { meCalls += 1; return ok('CONNECTED'); },
    repositories: async () => refused(500, 'INTERNAL_ERROR'), analyses: async () => ok([]) });
  await area.loadList();
  assert.deepEqual(area.getSnapshot().registered, { state: 'failed' }); assert.equal(meCalls, 0, '다른 오류는 연동 상태를 다시 읽지 않는다');
  area.dispose();
});
