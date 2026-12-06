// U4 제출 2 — 발행본 목록·상세·중지·삭제 화면(W5) 시험.
//
// 먼저 정한 시나리오·기대 결과·실패 조건(U4 기능 명세 S9 작성자 쪽·S11~S13, BR7.2·BR7.3·BR8.1~BR8.4, 신뢰성 설계 「작성자 실패 안내」,
// 보안 설계 「web 화면 출력」, #416 2026-10-29 Q1 B·2026-11-02·11-03 [링크 열기] 결정). 세부 시험 코드는 구현 뒤 쓴다.
//
// - 기대: 목록은 본인 발행본을 서버가 준 최신순 그대로 보이고 [더 보기]로 이어 읽는다. 제목·상태·만료·링크 주소와 [URL 복사]는 상태와 관계없이,
//         [링크 열기]는 서버가 돌려준 상태가 `ACTIVE`일 때만 보이며 [URL 복사]와 같은 `url`을 `target="_blank"`·`rel="noopener noreferrer"`로 연다.
//         상세는 사본을 항목 순서대로 보이고 Catch는 기록 확인 내용·작성자 설명·AI 설명 초안·불일치 표지를 나눈다. 텍스트 자료 본문과 작성자 설명 안의
//         `https://github.com/…`만 새 탭 링크이고 그 밖의 주소·`aiDraft`·제목은 글자다. 고정 안내(BR7.2)와 비공개 전환 안내(BR7.3)가 보인다.
//         중지는 확인 뒤 `PUT .../stop` 응답의 state·stoppedAt을 반영하고(만료면 `{EXPIRED, null}`), 삭제는 확인 뒤 204일 때만 목록으로 간다.
// - 실패 조건: 중지·삭제 확인을 취소하면 요청하지 않는다. 삭제 실패는 "삭제되지 않았습니다"와 다시 시도이고 발행본은 화면에 그대로다.
//         조회 실패를 0건으로 보이지 않는다. 남의 것·없는 것(404)은 열 수 없다고 안내한다. 로그인이 바뀐 뒤 도착한 응답은 반영하지 않는다.
// - 실패로 보는 것: 접수만으로 중지·삭제 표시, `aiDraft`·GitHub가 아닌 주소가 링크로 그려짐, [링크 열기]가 `ACTIVE`가 아닌데 보임, 색인 상태·[검색 다시 준비]가 보임,
//         조작 요소에 data-testid 없음.
//
// 원본 tsx를 변환해 불러온다. 서버는 계약 모양 대역이며 실제 브라우저·api·DB 검증이 아니다. 받은 사람 판정(비밀번호·중지·만료·삭제)의 브라우저 확인은 제출 3이다.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { isGithubSourceUrl, splitGithubLinks } from "../src/lib/github-source-url.ts";
import { isGithubSourceUrl as recipientIsGithubSourceUrl } from "../src/features/recipient/recipient-format.ts";
import { createPublicationsApi, deleteErrorText, publicationListErrorText, publicationOpenErrorText, stopErrorText } from "../src/features/publications/publications-api.ts";
import { FIXED_COPY_NOTICE, SOURCE_PRIVATE_NOTICE, formatKst } from "../src/features/publications/publication-format.ts";

const srcUrl = new URL("../src/", import.meta.url);
const listScreenUrl = new URL("../src/features/publications/publications-list-screen.tsx", import.meta.url);
const listViewUrl = new URL("../src/features/publications/publications-list-view.tsx", import.meta.url);
const detailScreenUrl = new URL("../src/features/publications/publication-detail-screen.tsx", import.meta.url);
const detailViewUrl = new URL("../src/features/publications/publication-detail-view.tsx", import.meta.url);
const snapshotViewUrl = new URL("../src/features/publications/snapshot-view.tsx", import.meta.url);
const API_STUB = new URL("./__publications-stubs__/api.mjs", import.meta.url).href;
const NAVIGATION_STUB = new URL("./__publications-stubs__/navigation.mjs", import.meta.url).href;
const LINK_STUB = new URL("./u2-next-link-stub.mjs", import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/api") return { url: API_STUB, shortCircuit: true };
    if (specifier === "next/navigation") return { url: NAVIGATION_STUB, shortCircuit: true };
    if (specifier === "next/link") return { url: LINK_STUB, shortCircuit: true };
    const candidates = (base) => [".tsx", ".ts"].map((ext) => new URL(base.href + ext)).find((candidate) => existsSync(candidate));
    if (specifier.startsWith("@/")) return { url: candidates(new URL(specifier.slice(2), srcUrl)).href, shortCircuit: true };
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.endsWith(".tsx")) {
      const base = new URL(specifier, context.parentURL);
      if (!/\.(tsx?|css|mjs|js)$/.test(base.pathname)) {
        const url = candidates(base);
        if (url) return { url: url.href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === API_STUB) return { format: "module", shortCircuit: true, source: "export const api = { member: async () => ({ kind: 'lookup-failed', status: null, code: 'LOOKUP_FAILED' }) };" };
    if (url === NAVIGATION_STUB) return { format: "module", shortCircuit: true, source: "export const useRouter = () => ({ replace() {}, push() {} });" };
    if (url.endsWith(".module.css")) return { format: "module", shortCircuit: true, source: "export default {};" };
    if (url.endsWith(".tsx")) {
      return {
        format: "module", shortCircuit: true,
        source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
          compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
        }).outputText,
      };
    }
    return nextLoad(url, context);
  },
});
const { PublicationsListScreen, createPublicationsListModel } = await import(listScreenUrl.href);
const { PublicationsListView } = await import(listViewUrl.href);
const { DELETE_CONFIRM_MESSAGE, PublicationDetailScreen, STOP_CONFIRM_MESSAGE, createPublicationDetailModel } = await import(detailScreenUrl.href);
const { PublicationDetailView } = await import(detailViewUrl.href);
const { LinkedText, PublishedSnapshotView } = await import(snapshotViewUrl.href);
const { copyUrl } = await import(new URL("../src/features/publications/publication-link-actions.tsx", import.meta.url).href);
const { INITIAL_JUMP_STATE, jumpToEvidence } = await import(new URL("../src/features/publications/snapshot-jump.ts", import.meta.url).href);
hooks.deregister();

const AT = "2026-11-03T01:02:03.456Z";
const EXPIRES = "2027-02-01T01:02:03.456Z";
const STOPPED_AT = "2026-11-04T00:00:00.000Z";
const P1 = "99999999-9999-4999-8999-999999999991";
const P2 = "99999999-9999-4999-8999-999999999992";
const P3 = "99999999-9999-4999-8999-999999999993";
const url = (n) => `https://web.example/s/synthetic-token-${n}000000000000000000000000000`;
const link = (publicationId, state = "ACTIVE", title = "발행본") => ({ publicationId, title, url: url(publicationId.at(-1)), state, publishedAt: AT, expiresAt: EXPIRES, passwordProtected: false });
// 발행 프리셋 U3: 사본 항목마다 프리셋 칸(계약 P-3)이 있다. 따로 정하지 않으면 모두 첫 프리셋이다.
const PRESET = { presetOrdinal: 1, presetName: "기본 프리셋" };
const catchItem = (overrides = {}) => ({
  publishedItemId: "i1", position: 2, ...PRESET, itemKind: "CATCH", title: "Catch https://github.com/o/r",
  snapshot: {
    workFacts: ["사실 1"], subjectContribution: "기여",
    evidence: [{ sourceUrl: "https://github.com/o/r/pull/1", sourceRevision: "abc", representedFacts: ["사실 1"] }, { sourceUrl: "http://evil.example/x", sourceRevision: "def", representedFacts: [] }],
    authorDescription: "설명 https://github.com/o/r/issues/2. 그리고 https://example.com/x",
    aiDraft: "초안 https://github.com/o/r/pull/3",
    mismatch: true,
    ...overrides,
  },
});
const textItem = (body = "본문 https://github.com/o/r/blob/main/README.md 와 http://github.com/o/r") =>
  ({ publishedItemId: "i2", position: 1, ...PRESET, itemKind: "TEXT_MATERIAL", title: "자기소개 https://github.com/o/r", snapshot: { body } });
const snapshot = (items = [catchItem(), textItem()]) => ({ title: "발행본 제목", publishedAt: AT, expiresAt: EXPIRES, items });
const detail = (overrides = {}) => ({ publicationId: P1, url: url(1), state: "ACTIVE", passwordProtected: true, snapshot: snapshot(), ...overrides });
const page = (items, nextCursor = null) => ({ items, page: { nextCursor } });
const success = (data, status = 200) => ({ kind: "success", status, data });
const apiError = (status, code) => ({ kind: "api-error", status, code, message: "합성 메시지" });
const ok = (value) => ({ kind: "ok", value });
const failed = (failure) => ({ kind: "failed", failure });
const tick = () => new Promise((resolve) => setImmediate(resolve));
function deferred() { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; }

function fakeMember(...responses) {
  const calls = [];
  return {
    calls,
    member: async (path, request) => {
      calls.push({ path, method: request?.method, body: request?.body });
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return next;
    },
  };
}

function fakeApi(responses = {}) {
  const calls = [];
  const queue = Object.fromEntries(Object.entries(responses).map(([k, v]) => [k, [...v]]));
  const next = (name) => {
    const value = queue[name]?.shift();
    if (value === undefined) throw new Error(`no response for ${name}`);
    return value && typeof value.promise === "object" ? value.promise : Promise.resolve(value);
  };
  return {
    calls,
    list: (cursor, signal) => { calls.push({ name: "list", cursor, signal }); return next("list"); },
    get: (id, signal) => { calls.push({ name: "get", id, signal }); return next("get"); },
    stop: (id) => { calls.push({ name: "stop", id }); return next("stop"); },
    remove: (id) => { calls.push({ name: "remove", id }); return next("remove"); },
  };
}

function deps({ confirm = () => true } = {}) {
  const d = { token: "session-a", confirms: [], session: () => d.token, confirm: (message) => { d.confirms.push(message); return confirm(message); } };
  return d;
}

test("API: 목록·상세·중지·삭제를 정한 경로·메서드로 부르고 성공 상태·모양이 맞을 때만 성공이다. indexState가 없어도 되고 있어도 무시한다", async () => {
  const fake = fakeMember(success(page([link(P1)], "next")), success({ ...detail(), indexState: "PENDING" }), success({ state: "STOPPED", stoppedAt: STOPPED_AT }), success(null, 204));
  const api = createPublicationsApi(fake.member);
  assert.deepEqual(await api.list("c u"), ok(page([link(P1)], "next")));
  const got = await api.get(P1);
  assert.equal(got.kind, "ok");
  assert.equal(got.value.snapshot.items.length, 2);
  assert.deepEqual(await api.stop(P1), ok({ state: "STOPPED", stoppedAt: STOPPED_AT }));
  assert.deepEqual(await api.remove(P1), ok(null));
  assert.deepEqual(fake.calls, [
    { path: "/publications?limit=20&cursor=c+u", method: "GET", body: undefined },
    { path: `/publications/${P1}`, method: "GET", body: undefined },
    { path: `/publications/${P1}/stop`, method: "PUT", body: undefined },
    { path: `/publications/${P1}`, method: "DELETE", body: undefined },
  ]);
  // 다른 ID 상세·모르는 상태·삭제 200·만료 중지 `{EXPIRED, null}`은 각각 실패·실패·실패·성공이다.
  const wrong = createPublicationsApi(fakeMember(success(detail({ publicationId: P2 })), success(page([{ ...link(P1), state: "PENDING" }])), success(null, 200), success({ state: "EXPIRED", stoppedAt: null })).member);
  assert.deepEqual(await wrong.get(P1), failed("unknown"));
  assert.deepEqual(await wrong.list(null), failed("unknown"));
  assert.deepEqual(await wrong.remove(P1), failed("unknown"));
  assert.deepEqual(await wrong.stop(P1), ok({ state: "EXPIRED", stoppedAt: null }));
  // 실패 구분과 안내.
  const cases = [[apiError(401, "AUTH_REQUIRED"), "login-expired"], [apiError(404, "RESOURCE_UNAVAILABLE"), "not-found"], [apiError(500, "INTERNAL_ERROR"), "server"], [new Error("network"), "unknown"]];
  for (const [response, failure] of cases) assert.deepEqual(await createPublicationsApi(fakeMember(response).member).remove(P1), failed(failure));
  assert.match(publicationListErrorText("server"), /발행본이 없다는 뜻은 아닙니다/);
  assert.match(publicationOpenErrorText("not-found"), /열 수 없습니다/);
  assert.match(stopErrorText("server"), /^링크가 중지되지 않았습니다/);
  assert.match(deleteErrorText("server"), /^삭제되지 않았습니다\. 다시 시도해 주세요/);
  assert.match(deleteErrorText("login-expired"), /로그인이 만료되었습니다/);
});

test("목록 모델: 조회 실패를 0건으로 보이지 않고, [더 보기]는 서버 순서대로 이어 붙이며, 다시 읽은 뒤의 늦은 다음 쪽과 로그인이 바뀐 뒤 응답은 버린다", async () => {
  const api = fakeApi({ list: [failed("server"), ok(page([link(P1), link(P2, "STOPPED")], "cursor-1")), failed("server"), ok(page([link(P3, "EXPIRED")]))] });
  const model = createPublicationsListModel(api, deps());
  await model.load();
  assert.equal(model.store.get().list.state, "error");
  assert.equal(model.store.get().list.errorText, publicationListErrorText("server"));
  await model.load();
  assert.deepEqual(model.store.get().list.items.map((i) => i.publicationId), [P1, P2]);
  await model.loadMore();
  assert.equal(model.store.get().moreState, "error");
  await model.loadMore();
  assert.deepEqual(model.store.get().list.items.map((i) => i.publicationId), [P1, P2, P3]);
  assert.equal(model.store.get().list.nextCursor, null);
  await model.loadMore();
  assert.equal(api.calls.filter((c) => c.name === "list").length, 4);

  const more = deferred();
  const api2 = fakeApi({ list: [ok(page([link(P1)], "cursor-1")), more, ok(page([link(P2)]))] });
  const model2 = createPublicationsListModel(api2, deps());
  await model2.load();
  const loadingMore = model2.loadMore();
  await model2.load();
  more.resolve(ok(page([link(P3)])));
  await loadingMore;
  assert.deepEqual(model2.store.get().list.items.map((i) => i.publicationId), [P2]);

  const d = deps();
  const pending = deferred();
  const model3 = createPublicationsListModel(fakeApi({ list: [pending] }), d);
  const loading = model3.load();
  d.token = "session-b";
  pending.resolve(ok(page([link(P1)])));
  await loading;
  assert.equal(model3.store.get().list.state, "loading");
  model3.dispose();
});

test("목록 화면: 제목·상태·만료·주소와 [URL 복사]는 늘 보이고 [링크 열기]는 ACTIVE 행에만 있으며, 조회 실패·0건·더 보기를 구분한다", () => {
  const view = (props) => renderToStaticMarkup(createElement(PublicationsListView, {
    state: "ready", items: [], hasMore: false, moreState: "idle", onRetry() {}, onLoadMore() {}, ...props,
  }));
  const list = view({ items: [link(P1, "ACTIVE", "유효한 것"), link(P2, "STOPPED", "중지한 것"), link(P3, "EXPIRED", "만료된 것")], hasMore: true });
  const rows = list.split('data-testid="publication-row"').slice(1);
  assert.equal(rows.length, 3);
  assert.match(rows[0], new RegExp(`<a[^>]*href="${url(1)}"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*data-testid="publication-open-link"`));
  assert.ok(rows[0].includes(`data-testid="publication-item-url">${url(1)}<`));
  assert.doesNotMatch(rows[1], /publication-open-link/);
  assert.doesNotMatch(rows[2], /publication-open-link/);
  for (const row of rows) assert.ok(row.includes('data-testid="publication-copy-url"'));
  assert.ok(rows[1].includes("중지됨") && rows[1].includes("되살릴 수 없습니다"));
  assert.ok(rows[2].includes("만료됨"));
  assert.ok(list.includes(`href="/publications/${P1}"`));
  assert.ok(list.includes(formatKst(EXPIRES)));
  assert.ok(list.includes('data-testid="publications-load-more"'));
  assert.ok(list.includes('data-testid="publications-new-link"'));
  assert.doesNotMatch(list, /indexState|검색 다시 준비/);

  const failedView = view({ state: "error", errorText: publicationListErrorText("server") });
  assert.ok(failedView.includes('data-testid="publications-list-retry"'));
  assert.doesNotMatch(failedView, /publications-empty/);
  assert.ok(view({}).includes('data-testid="publications-empty"'));
  assert.doesNotMatch(view({ state: "loading" }), /publications-empty/);

  const screen = renderToStaticMarkup(createElement(PublicationsListScreen, { api: fakeApi(), deps: deps() }));
  assert.match(screen, /<h1>발행본<\/h1>/);
  assert.match(screen, /발행본 목록을 불러오고 있습니다/);
});

test("상세 모델: 불러와 보이고, 중지는 확인을 거쳐 응답의 state·stoppedAt을 반영한다. 취소하면 요청하지 않고, 실패면 상태를 바꾸지 않으며, 만료는 {EXPIRED, null}이다", async () => {
  const cancelled = deps({ confirm: () => false });
  const api1 = fakeApi({ get: [ok(detail())] });
  const m1 = createPublicationDetailModel(api1, P1, cancelled);
  await m1.load();
  assert.equal(m1.store.get().load, "ready");
  assert.equal(m1.store.get().detail.state, "ACTIVE");
  await m1.stop();
  assert.deepEqual(cancelled.confirms, [STOP_CONFIRM_MESSAGE]);
  assert.match(STOP_CONFIRM_MESSAGE, /되살릴 수 없습니다/);
  assert.equal(api1.calls.some((c) => c.name === "stop"), false);

  const api2 = fakeApi({ get: [ok(detail())], stop: [failed("server"), ok({ state: "STOPPED", stoppedAt: STOPPED_AT })] });
  const m2 = createPublicationDetailModel(api2, P1, deps());
  await m2.load();
  await m2.stop();
  assert.equal(m2.store.get().stopState.error, stopErrorText("server"));
  assert.equal(m2.store.get().detail.state, "ACTIVE"); // 접수만으로 중지를 표시하지 않는다
  await m2.stop();
  assert.equal(m2.store.get().stopState, "idle");
  assert.equal(m2.store.get().detail.state, "STOPPED");
  assert.equal(m2.store.get().stoppedAt, STOPPED_AT);
  await m2.stop(); // 이미 중지된 발행본은 다시 보내지 않는다
  assert.equal(api2.calls.filter((c) => c.name === "stop").length, 2);

  const api3 = fakeApi({ get: [ok(detail())], stop: [ok({ state: "EXPIRED", stoppedAt: null })] });
  const m3 = createPublicationDetailModel(api3, P1, deps());
  await m3.load();
  await m3.stop();
  assert.equal(m3.store.get().detail.state, "EXPIRED");
  assert.equal(m3.store.get().stoppedAt, null);

  // 열기 실패(남의 것·없는 것 404)와 다시 불러오기, 늦은 응답·로그인 변경.
  const api4 = fakeApi({ get: [failed("not-found"), ok(detail())] });
  const m4 = createPublicationDetailModel(api4, P1, deps());
  await m4.load();
  assert.equal(m4.store.get().load.error, publicationOpenErrorText("not-found"));
  m4.retry();
  await tick();
  assert.equal(m4.store.get().load, "ready");
  const late = deferred();
  const d = deps();
  const m5 = createPublicationDetailModel(fakeApi({ get: [late] }), P1, d);
  const loading = m5.load();
  d.token = "session-b";
  late.resolve(ok(detail()));
  await loading;
  assert.equal(m5.store.get().load, "loading");
  m5.dispose();
});

test("상세 모델: 삭제는 확인을 거치고, 취소하면 요청하지 않으며, 실패하면 삭제되지 않았다고 알리고 발행본을 그대로 두고, 204일 때만 삭제됨이다", async () => {
  const cancelled = deps({ confirm: () => false });
  const api1 = fakeApi({ get: [ok(detail())] });
  const m1 = createPublicationDetailModel(api1, P1, cancelled);
  await m1.load();
  await m1.remove();
  assert.deepEqual(cancelled.confirms, [DELETE_CONFIRM_MESSAGE]);
  assert.equal(api1.calls.some((c) => c.name === "remove"), false);
  assert.equal(m1.store.get().deleteState, "idle");

  const api2 = fakeApi({ get: [ok(detail({ state: "STOPPED" }))], remove: [failed("server"), failed("login-expired"), ok(null)] });
  const m2 = createPublicationDetailModel(api2, P1, deps());
  await m2.load();
  await m2.remove();
  assert.equal(m2.store.get().deleteState.error, "삭제되지 않았습니다. 다시 시도해 주세요.");
  assert.equal(m2.store.get().detail.publicationId, P1); // 발행본은 그대로
  await m2.remove();
  assert.match(m2.store.get().deleteState.error, /로그인이 만료되었습니다/);
  await m2.remove();
  assert.equal(m2.store.get().deleteState, "deleted");
  await m2.remove();
  await m2.stop();
  assert.equal(api2.calls.filter((c) => c.name === "remove").length, 3);
  assert.equal(api2.calls.some((c) => c.name === "stop"), false);

  // 삭제 중에는 중지를 보내지 않고, 로그인이 바뀐 뒤 도착한 삭제 성공은 반영하지 않는다.
  const pending = deferred();
  const d = deps();
  const api3 = fakeApi({ get: [ok(detail())], remove: [pending] });
  const m3 = createPublicationDetailModel(api3, P1, d);
  await m3.load();
  const deleting = m3.remove();
  assert.equal(m3.store.get().deleteState, "deleting");
  await m3.stop();
  assert.equal(api3.calls.some((c) => c.name === "stop"), false);
  d.token = "session-b";
  pending.resolve(ok(null));
  await deleting;
  assert.equal(m3.store.get().deleteState, "deleting");
});

test("사본 화면: 항목 순서대로 보이고 Catch는 기록·작성자 설명·AI 초안·불일치 표지를 나누며, 본문·작성자 설명의 GitHub 주소만 링크이고 그 밖의 주소·AI 초안·제목·근거의 비GitHub 주소는 글자다", () => {
  const html = renderToStaticMarkup(createElement(PublishedSnapshotView, { snapshot: snapshot() }));
  const items = html.split('data-testid="snapshot-item"').slice(1);
  assert.equal(items.length, 2);
  assert.ok(items[0].includes('data-kind="TEXT_MATERIAL"')); // position 1이 먼저
  assert.ok(items[1].includes('data-kind="CATCH"'));
  for (const id of ["snapshot-catch-facts", "snapshot-catch-description", "snapshot-catch-ai-draft", "snapshot-catch-mismatch", "snapshot-text-body"]) {
    assert.ok(html.includes(`data-testid="${id}"`), id);
  }
  assert.ok(html.includes("기록에서 확인한 내용") && html.includes("작성자 설명") && html.includes("AI 설명 초안") && html.includes("불일치 표시됨"));
  const links = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
  for (const anchor of links) assert.match(anchor, /target="_blank"[^>]*rel="noopener noreferrer"/);
  const hrefs = links.map((anchor) => anchor.match(/href="([^"]+)"/)[1]);
  assert.deepEqual(hrefs, [
    "https://github.com/o/r/blob/main/README.md", // 텍스트 자료 본문(position 1)
    "https://github.com/o/r/issues/2", // 작성자 설명(끝의 마침표 제외)
    "https://github.com/o/r/pull/1", // 근거(#488: 기록은 작성자 설명 아래, 「근거 자세히 보기」 안)
  ]); // aiDraft의 pull/3은 링크가 없다
  // #488: 작성자 발행본 상세도 같은 부품이라 불일치 → AI 초안 → 작성자 설명 → 기록 순서이고 근거 목록은 처음에 접혀 있다.
  const catchHtml = items[1];
  const order = ["snapshot-catch-mismatch", "snapshot-catch-ai-draft", "snapshot-catch-description", "snapshot-catch-facts", "snapshot-catch-evidence-details"]
    .map((id) => catchHtml.indexOf(`data-testid="${id}"`));
  assert.ok(order.every((position) => position >= 0), String(order));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.equal(catchHtml.split("<details").length - 1, 1);
  assert.doesNotMatch(catchHtml.match(/<details[^>]*>/)[0], /\sopen/);
  assert.ok(catchHtml.includes("<summary>근거 자세히 보기</summary>"));
  assert.ok(html.includes("초안 https://github.com/o/r/pull/3"));
  assert.ok(html.includes("http://github.com/o/r") && !hrefs.includes("http://github.com/o/r"));
  assert.ok(html.includes("https://example.com/x") && !hrefs.includes("https://example.com/x"));
  assert.ok(html.includes("http://evil.example/x") && !hrefs.includes("http://evil.example/x"));
  assert.doesNotMatch(html, /<h3[^>]*>[^<]*<a /); // 제목에는 링크가 없다
  assert.ok(html.includes("Catch https://github.com/o/r"));

  // 빈 설명·초안은 다른 값으로 채우지 않고, 본문은 React 텍스트로만 그린다.
  const empty = renderToStaticMarkup(createElement(PublishedSnapshotView, { snapshot: snapshot([catchItem({ authorDescription: null, aiDraft: null, mismatch: false, evidence: [] }), textItem("<script>alert(1)</script>")]) }));
  assert.ok(empty.includes("작성자 설명이 없습니다."));
  // AI 설명 초안이 없으면 칸을 그리지 않는다(Catch 개편 CR3 BR7.1, 2026-11-08 팀장 결정).
  assert.ok(!empty.includes("snapshot-catch-ai-draft") && !empty.includes("AI 설명 초안"));
  assert.doesNotMatch(empty, /snapshot-catch-mismatch/);
  assert.ok(empty.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  const pdf = renderToStaticMarkup(createElement(PublishedSnapshotView, { snapshot: snapshot([{ publishedItemId: "p", position: 1, ...PRESET, itemKind: "PDF_MATERIAL", title: "PDF", snapshot: {} }]) }));
  // U8 계획 10.3으로 "준비 중" 자리가 PDF 항목 표시로 바뀌었다. 쪽 사본이 없는 응답은 0쪽으로 보이고, 요청 방법을 넘기지 않으면 열기 단추가 없다
  // (세부 표시는 recipient-pdf.test.mjs).
  assert.ok(!pdf.includes("준비 중"));
  assert.match(pdf, /data-testid="snapshot-pdf"/);
  assert.match(pdf, /data-testid="snapshot-pdf-page-count">0쪽</);
  assert.doesNotMatch(pdf, /snapshot-pdf-viewer/);
});

test("GitHub 주소 판정: 받은 사람 화면의 isGithubSourceUrl과 같은 함수이고, 본문 나누기는 https://github.com/… 만 링크로, 끝 문장 부호·비GitHub·http·계정 정보가 든 주소는 글자로 둔다", () => {
  assert.equal(recipientIsGithubSourceUrl, isGithubSourceUrl);
  assert.equal(isGithubSourceUrl("https://github.com/o/r/pull/1"), true);
  for (const value of ["http://github.com/o/r", "https://github.com.evil/o", "https://user:pw@github.com/o", "github.com/o/r", "https://gist.github.com/x", ""]) {
    assert.equal(isGithubSourceUrl(value), false, value);
  }
  assert.deepEqual(splitGithubLinks("앞 https://github.com/o/r/pull/1. 뒤"), [
    { kind: "text", text: "앞 " }, { kind: "link", url: "https://github.com/o/r/pull/1" }, { kind: "text", text: ". 뒤" },
  ]);
  assert.deepEqual(splitGithubLinks("(https://github.com/o/r)와 https://github.com.evil/x 그리고 http://github.com/o"), [
    { kind: "text", text: "(" }, { kind: "link", url: "https://github.com/o/r" }, { kind: "text", text: ")와 https://github.com.evil/x 그리고 http://github.com/o" },
  ]);
  assert.deepEqual(splitGithubLinks("https://github.com:443/o/r?x=1#f\nhttps://github.com"), [
    { kind: "link", url: "https://github.com:443/o/r?x=1#f" }, { kind: "text", text: "\n" }, { kind: "link", url: "https://github.com" },
  ]);
  assert.deepEqual(splitGithubLinks("주소 없음"), [{ kind: "text", text: "주소 없음" }]);
  assert.deepEqual(splitGithubLinks("https://github.com/o/r의 코드와 https://github.coma/x"), [
    { kind: "link", url: "https://github.com/o/r" }, { kind: "text", text: "의 코드와 https://github.coma/x" },
  ]);
  assert.deepEqual(splitGithubLinks("https://user:pw@github.com/o/r 끝"), [{ kind: "text", text: "https://user:pw@github.com/o/r 끝" }]);
  const html = renderToStaticMarkup(createElement(LinkedText, { text: "a https://github.com/o/r b", testId: "t" }));
  assert.match(html, /<a href="https:\/\/github\.com\/o\/r" target="_blank" rel="noopener noreferrer" data-testid="snapshot-github-link">https:\/\/github\.com\/o\/r<span class="visually-hidden"> \(새 탭\)<\/span><\/a>/);
});

test("상세 화면: 주소·상태·만료·[URL 복사]와 고정 안내·비공개 전환 안내를 보이고, [링크 열기]·[링크 중지]는 ACTIVE에만 있으며, 요약 패널 자리에 U5 작성자 요약 패널이 있고 실패 안내가 보인다", () => {
  const view = (props) => renderToStaticMarkup(createElement(PublicationDetailView, {
    detail: detail(), stoppedAt: null, stopState: "idle", deleteState: "idle", onStop() {}, onDelete() {}, highlight: null, showEvidence() {}, ...props,
  }));
  const active = view({});
  assert.match(active, new RegExp(`<a[^>]*href="${url(1)}"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*data-testid="publication-open-link"`));
  assert.ok(active.includes(`data-testid="publication-detail-url">${url(1)}<`));
  assert.ok(active.includes('data-testid="publication-copy-url"'));
  assert.ok(active.includes(formatKst(EXPIRES)));
  assert.ok(active.includes("설정됨"));
  assert.ok(active.includes(FIXED_COPY_NOTICE) && active.includes('data-testid="publication-fixed-notice"'));
  assert.ok(active.includes(SOURCE_PRIVATE_NOTICE) && active.includes('data-testid="publication-private-notice"'));
  assert.ok(active.includes('data-testid="publication-stop-button"') && active.includes('data-testid="publication-delete-button"'));
  // U5 작성자 모드 패널(C-11 owner-summary)이 자리 안에 있다. 서버 렌더에서는 아직 읽기 전이라 불러오는 중이다.
  assert.match(active, /<div data-testid="publication-summary-slot"><section[^>]*data-testid="base-summary-panel"/);
  assert.doesNotMatch(active, /snapshot-highlight/);
  // 요약 근거 단추로 받은 강조 범위는 사본에 <mark>로 그린다(C-11 evidence-highlight).
  const highlighted = view({ highlight: { publishedItemId: "i1", fieldPath: "subjectContribution", charStart: 0, charEnd: 2 } });
  assert.match(highlighted, /<mark[^>]*data-testid="snapshot-highlight">기여<\/mark>/);
  assert.match(highlighted.match(/<details[^>]*>/)[0], /\sopen=""/, "강조가 본인 기여를 가리키면 근거 칸을 펼친다(#488)");
  assert.ok(active.includes('data-testid="publication-snapshot"'));
  assert.doesNotMatch(active, /indexState|검색 다시 준비/);

  const stopped = view({ detail: detail({ state: "STOPPED" }), stoppedAt: STOPPED_AT });
  assert.doesNotMatch(stopped, /publication-open-link|publication-stop-button/);
  assert.ok(stopped.includes('data-testid="publication-copy-url"'));
  assert.ok(stopped.replace(/<[^>]*>/g, "").includes(`중지됨 (${formatKst(STOPPED_AT)})`), "상태 표지 뒤에도 중지 시각이 남는다");
  assert.ok(stopped.includes('data-testid="publication-delete-button"'));
  const expired = view({ detail: detail({ state: "EXPIRED" }) });
  assert.doesNotMatch(expired, /publication-open-link|publication-stop-button/);
  assert.ok(expired.includes("만료됨"));
  // 텍스트 자료만 있는 발행본에는 저장소 비공개 전환 안내를 두지 않는다.
  assert.doesNotMatch(view({ detail: detail({ snapshot: snapshot([textItem()]) }) }), /publication-private-notice/);

  const failing = view({ stopState: { error: stopErrorText("server") }, deleteState: { error: deleteErrorText("server") } });
  assert.ok(failing.includes('data-testid="publication-stop-error"') && failing.includes('data-testid="publication-delete-error"'));
  assert.ok(failing.includes("삭제되지 않았습니다. 다시 시도해 주세요."));
  assert.match(view({ deleteState: "deleting" }), /data-testid="publication-delete-button"[^>]*disabled=""/);

  const screen = renderToStaticMarkup(createElement(PublicationDetailScreen, { api: fakeApi(), publicationId: P1, deps: deps() }));
  assert.match(screen, /발행본을 불러오고 있습니다/);
});

test("[URL 복사]: 클립보드 쓰기가 실제로 성공했을 때만 완료이고, 클립보드가 없거나 쓰기가 거부되면 실패로 돌려 수동 복사를 안내한다", async () => {
  const written = [];
  assert.equal(await copyUrl({ writeText: async (text) => { written.push(text); } }, url(1)), true);
  assert.deepEqual(written, [url(1)]);
  assert.equal(await copyUrl(undefined, url(1)), false);
  assert.equal(await copyUrl({}, url(1)), false);
  assert.equal(await copyUrl({ writeText: async () => { throw new Error("denied"); } }, url(1)), false);
});

// 새 Catch NC1 — 사본의 작성자 설명 칸별 보기·링크 이름·강조 맞추기(US1.4·US2.2, BR7.1~BR7.5, BR2.6·BR2.7, NFR2.1·NFR5.1).
//   - 기대: 작성자 발행본 상세도 받은 사람 화면과 같은 칸별 보기다. 작성자 설명 속 링크만 이름이고 텍스트 자료 본문은 주소 전체다.
//           AI 답의 근거 범위(저장된 글 전체의 UTF-16 위치)를 칸 안 범위로 바꿔, 링크가 이름으로 바뀐 뒤에도 같은 문장 범위를 강조한다.
//   - 실패 조건: 강조가 다른 글자에 걸림, 칸 제목 줄·칸 사이 빈 줄·이은 칸이 강조됨, 텍스트 자료 본문 링크가 이름으로 바뀜, 사본 글이 바뀜, 태그 꼴 글이 HTML로 해석됨.
const descriptionHtml = (authorDescription, highlight = null) => {
  const html = renderToStaticMarkup(createElement(PublishedSnapshotView, { snapshot: snapshot([catchItem({ authorDescription })]), highlight }));
  return html.slice(html.indexOf('data-testid="snapshot-catch-description"'), html.indexOf('data-testid="snapshot-catch-facts"'));
};
const at = (authorDescription, needle, length = needle.length) => {
  const charStart = authorDescription.indexOf(needle);
  assert.ok(charStart >= 0, needle);
  return { publishedItemId: "i1", fieldPath: "authorDescription", charStart, charEnd: charStart + length };
};
const marks = (html) => [...html.matchAll(/<mark[^>]*>([\s\S]*?)<\/mark>/g)].map((match) => match[1]);

test("AC1.4.5·#634 작성자 발행본 상세는 받은 사람 화면과 같은 칸 제목별 보기를 쓰고, 새 칸과 옛 칸이 함께 칸 제목으로 보인다", () => {
  const authorDescription = "【이 작업에서 정한 것】\n줄여 올리기로 했다.\n\n【맡은 부분】\n게시글 작성 화면\n\n【어떻게 확인했고 무엇을 고쳤나】\n화면에서 확인했다.\n\n【더 쓰기】\n덧붙임";
  const value = snapshot([catchItem({ authorDescription })]);
  const owner = renderToStaticMarkup(createElement(PublicationDetailView, {
    detail: detail({ snapshot: value }), stoppedAt: null, stopState: "idle", deleteState: "idle", onStop() {}, onDelete() {}, highlight: null, showEvidence() {},
  }));
  const direct = renderToStaticMarkup(createElement(PublishedSnapshotView, { snapshot: value }));
  const section = (html) => html.slice(html.indexOf('data-testid="snapshot-catch-description"'), html.indexOf('data-testid="snapshot-catch-facts"'));
  assert.equal(section(owner), section(direct));
  assert.deepEqual([...section(owner).matchAll(/<h5[^>]*>([^<]*)<\/h5>/g)].map((m) => m[1]), ["이 작업에서 정한 것", "맡은 부분", "어떻게 확인했고 무엇을 고쳤나", "덧붙인 말"]);
  assert.doesNotMatch(section(owner), /【/);
});

test("AC2.2.9 같은 GitHub 링크라도 텍스트 자료 본문은 지금처럼 주소 전체이고 작성자 설명에서만 이름이다", () => {
  const link = "https://github.com/o/r/blob/ba6bba8/a.ts#L3";
  const html = renderToStaticMarkup(createElement(PublishedSnapshotView, {
    snapshot: snapshot([catchItem({ authorDescription: `설명 ${link}` }), textItem(`본문 ${link}`)]),
  }));
  const body = html.slice(html.indexOf('data-testid="snapshot-text-body"'));
  assert.ok(body.includes(`data-testid="snapshot-github-link">${link}<span`));
  assert.doesNotMatch(body.slice(0, body.indexOf("</p>")), /data-testid="github-link"/);
  const description = html.slice(html.indexOf('data-testid="snapshot-catch-description"'), html.indexOf('data-testid="snapshot-catch-facts"'));
  assert.ok(description.includes('data-testid="github-link">a.ts · L3 · 판본 ba6bba8<span'));
});

test("AC2.2.10 링크가 든 문장을 가리키는 근거는 링크가 이름으로 바뀐 뒤에도 같은 문장 범위를 강조하고 사본 글은 바뀌지 않는다", () => {
  const link = "https://github.com/o/r/pull/1";
  const authorDescription = `【맡은 부분】\n앞 문장. 링크 ${link} 가 든 문장. 뒤 문장.\n\n【짚어 볼 곳】\n둘째 칸 글`;
  const value = snapshot([catchItem({ authorDescription })]);
  const before = structuredClone(value);
  const sentence = `링크 ${link} 가 든 문장.`;
  const html = renderToStaticMarkup(createElement(PublishedSnapshotView, { snapshot: value, highlight: at(authorDescription, sentence) }));
  const description = html.slice(html.indexOf('data-testid="snapshot-catch-description"'), html.indexOf('data-testid="snapshot-catch-facts"'));
  const marked = marks(description);
  assert.equal(marked.length, 3);
  assert.equal(marked[0], "링크 ");
  assert.match(marked[1], /^<a href="https:\/\/github\.com\/o\/r\/pull\/1"[^>]*data-testid="github-link">PR #1<span/);
  assert.equal(marked[2], " 가 든 문장.");
  assert.ok(description.includes("앞 문장. <mark") && description.includes("</mark> 뒤 문장."));
  assert.deepEqual(value, before, "이름 계산과 칸 나누기는 사본 글을 바꾸지 않는다(NFR2.1)");
  // 둘째 칸 안의 범위도 그 칸 안 위치로 바뀐다.
  assert.deepEqual(marks(descriptionHtml(authorDescription, at(authorDescription, "둘째 칸"))), ["둘째 칸"]);
});

test("BR7.5 칸 제목 줄·칸 사이 빈 줄에만 걸친 강조는 없고, 걸쳐 있으면 칸 글과 겹치는 부분만 강조하며, 이은 칸은 강조하지 않는다", () => {
  const authorDescription = "【맡은 부분】\n첫 칸 글\n\n【짚어 볼 곳】\n둘째 칸 글";
  assert.deepEqual(marks(descriptionHtml(authorDescription, at(authorDescription, "【맡은 부분】"))), []);
  assert.deepEqual(marks(descriptionHtml(authorDescription, at(authorDescription, "\n\n【짚어 볼 곳】\n"))), []);
  assert.deepEqual(marks(descriptionHtml(authorDescription, at(authorDescription, "글\n\n【짚어 볼 곳】\n둘째"))), ["글", "둘째"]);
  const joined = "【맡은 부분】\n첫 조각\n\n【짚어 볼 곳】\n링크 칸\n\n【맡은 부분】\n둘째 조각";
  assert.deepEqual(marks(descriptionHtml(joined, at(joined, "첫 조각"))), []);
  assert.deepEqual(marks(descriptionHtml(joined, at(joined, "링크 칸"))), ["링크 칸"]);
  // 옛 자유 글은 지금처럼 같은 위치를 강조한다.
  const old = "옛 글 앞 강조할 곳 뒤";
  assert.deepEqual(marks(descriptionHtml(old, at(old, "강조할 곳"))), ["강조할 곳"]);
});

test("AC2.2.11 아주 긴 경로의 링크 이름은 자르지 않고, 링크 이름·칸 글은 overflow-wrap: anywhere로 줄을 바꾼다", () => {
  const leaf = "VeryLongComponentFileNameThatKeepsGoingWithoutAnyBreakOpportunity".repeat(3) + ".vue";
  const html = descriptionHtml(`https://github.com/o/r/blob/ba6bba8/src/${"deep/".repeat(20)}${leaf}#L1-L2`);
  assert.ok(html.includes(`>${leaf} · L1–2 · 판본 ba6bba8<span`));
  const css = readFileSync(new URL("../src/features/publications/publications.module.css", import.meta.url), "utf8");
  assert.match(css, /\.githubLink\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(css, /\.freeText\s*\{[^}]*overflow-wrap:\s*anywhere/);
});

test("NFR5.1 칸 글의 태그 꼴 글은 HTML로 해석하지 않고 글자로 보이며 h5 칸 제목은 상수에서만 온다", () => {
  const html = descriptionHtml("【맡은 부분】\n<script>alert(1)</script><b>굵게</b>\n\n【짚어 볼 곳】\n<img src=x onerror=alert(1)>");
  assert.doesNotMatch(html, /<script>|<b>굵게|<img/);
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;&lt;b&gt;굵게&lt;/b&gt;"));
  assert.deepEqual([...html.matchAll(/<h5[^>]*>([^<]*)<\/h5>/g)].map((m) => m[1]), ["맡은 부분", "짚어 볼 곳"]);
});

// 새 Catch NC2 — 작성자 발행본 상세의 사본 세 칸과 본인 커밋 표지(US6.1·US6.4·US7.1·US7.2, BR2.1·BR3.1~BR3.4·BR4.4~BR4.7).
//   먼저 정한 시나리오·기대 결과·실패 조건. 세부 시험 코드는 구현 뒤 쓴다.
//   - 기대: 작성자 발행본 상세도 받은 사람 화면과 같은 부품이라 저장소 줄이 제목(h3) 바로 아래·불일치 표지 위에 있다(AC6.1.2). 작성 시점·한계 목록도 같다.
//           옛 사본(새 칸 없음)은 지금 그대로다(AC6.4.1). 모양 틀린 새 칸(빈 저장소 이름·"2026-13"·빈 한계 배열·글자 ownCommit)은 올바르지 않은 응답이다.
//           본인 커밋 링크 뒤 표지는 링크 요소 밖이고, 강조가 링크와 겹쳐도 표지는 <mark> 밖이다. 텍스트 자료 본문 링크에는 표지가 없다(BR4.7).
//   - 실패 조건: 작성자 상세와 받은 사람 화면이 다름, 옛 사본이 오류·모양 바뀜, 모양 틀린 칸이 받아들여짐, 표지가 링크·강조 안에 있음, 본문에 표지.
const OWN = "ba6bba8c0123456789abcdef0123456789abcdef";
const nc2Catch = (overrides = {}) => catchItem({
  evidence: [{ sourceUrl: `https://github.com/o/r/commit/${OWN}`, sourceRevision: OWN, representedFacts: ["커밋 사실"], ownCommit: true }],
  repositoryName: "o/r", authorDescriptionEditedMonth: "2026-11", workLimits: ["같은 작업을 다시 낸 것일 수 있다(PR #3·#5, …)"],
  ...overrides,
});

test("NC2 BR2.1 작성자 상세 API: 새 칸 넷이 든 사본과 옛 사본은 받고, 모양 틀린 새 칸이 든 사본은 실패다", async () => {
  const good = await createPublicationsApi(fakeMember(success(detail({ snapshot: snapshot([nc2Catch(), textItem()]) }))).member).get(P1);
  assert.equal(good.kind, "ok");
  assert.equal(good.value.snapshot.items[0].snapshot.repositoryName, "o/r");
  for (const patch of [{ repositoryName: "" }, { authorDescriptionEditedMonth: "2026-00" }, { workLimits: [] },
    { evidence: [{ sourceUrl: "https://github.com/o/r/pull/1", sourceRevision: "a", representedFacts: [], ownCommit: 1 }] }]) {
    const response = await createPublicationsApi(fakeMember(success(detail({ snapshot: snapshot([nc2Catch(patch)]) }))).member).get(P1);
    assert.deepEqual(response, failed("unknown"), JSON.stringify(patch));
  }
});

const ownerView = (value) => renderToStaticMarkup(createElement(PublicationDetailView, {
  detail: detail({ snapshot: value }), stoppedAt: null, stopState: "idle", deleteState: "idle", onStop() {}, onDelete() {}, highlight: null, showEvidence() {},
}));
const catchPart = (html) => html.slice(html.indexOf('data-kind="CATCH"'), html.indexOf("</li>", html.indexOf("</details>")));

test("NC2 AC6.1.2 작성자 발행본 상세도 제목 바로 아래 같은 저장소 줄이고 작성 시점·한계 목록까지 받은 사람 화면과 같은 표시다", () => {
  const value = snapshot([nc2Catch(), textItem()]);
  const owner = catchPart(ownerView(value));
  assert.equal(owner, catchPart(renderToStaticMarkup(createElement(PublishedSnapshotView, { snapshot: value }))));
  const order = ["</h3>", 'data-testid="snapshot-catch-repository">o/r</p>', 'data-testid="snapshot-catch-mismatch"', 'data-testid="snapshot-catch-description-edited"',
    'data-testid="snapshot-catch-work-limits"'].map((needle) => owner.indexOf(needle));
  assert.ok(order.every((position) => position >= 0), String(order));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(owner.includes(">2026년 11월에 마지막으로 고침</span></h4>"));
});

test("NC2 AC6.4.1 작성자 발행본 상세의 옛 사본은 세 칸 없이 지금 그대로다", () => {
  const legacy = ownerView(snapshot());
  assert.doesNotMatch(legacy, /snapshot-catch-repository|snapshot-catch-description-edited|snapshot-catch-work-limits|own-commit-mark/);
  assert.ok(legacy.includes("<h4>작성자 설명</h4>"));
});

test("NC2 AC7.1.1·BR4.7 작성자 발행본 상세도 본인 커밋 링크 뒤 링크 밖에 표지를 두고, 텍스트 자료 본문의 같은 링크에는 두지 않는다", () => {
  const link = "https://github.com/o/r/blob/ba6bba8/a.ts#L3";
  const html = ownerView(snapshot([nc2Catch({ authorDescription: `설명 ${link}` }), textItem(`본문 ${link}`)]));
  const description = html.slice(html.indexOf('data-testid="snapshot-catch-description"'), html.indexOf('data-testid="snapshot-catch-facts"'));
  assert.ok(description.includes('>a.ts · L3 · 판본 ba6bba8<span class="visually-hidden"> (새 탭)</span></a><span data-testid="own-commit-mark">이 작업의 본인 커밋</span>'));
  const body = html.slice(html.indexOf('data-testid="snapshot-text-body"'));
  assert.doesNotMatch(body.slice(0, body.indexOf("</p>")), /own-commit-mark/);
});

test("#672 작성자 발행본 상세도 커밋·커밋 화면 바뀐 줄 링크 이름에 식별값이 없고, 본인 커밋이면 표지가 붙는다", () => {
  const diff = `https://github.com/o/r/commit/${OWN}#diff-${"a".repeat(64)}R16-R23`;
  const html = ownerView(snapshot([nc2Catch({ authorDescription: `설명 ${diff} 그리고 https://github.com/o/r/commit/${OWN}` })]));
  const description = html.slice(html.indexOf('data-testid="snapshot-catch-description"'), html.indexOf('data-testid="snapshot-catch-facts"'));
  const mark = '<span class="visually-hidden"> (새 탭)</span></a><span data-testid="own-commit-mark">이 작업의 본인 커밋</span>';
  assert.ok(description.includes(`>바뀐 줄 16–23${mark}`));
  assert.ok(description.includes(`>커밋${mark}`));
});

// 발행 프리셋 U3 M6(US3.5, BR2.1·BR2.2·BR4.1~BR4.3) — 작성자 발행본 상세의 발행본 자료도 받은 사람 화면과 같은 탭 줄이다.
//   - 기대: 같은 탭 줄(「발행본 자료」, 프리셋 이름, 열린 탭만 tabindex 0, 패널 tabindex 0·hidden), 요약이 위·자료가 아래인 순서는 그대로,
//           요약의 출처가 다른 탭 항목이면 탭과 대상이 한 번에 바뀌고 알림 칸에 「(이름) 탭을 열었습니다」. 돌아가기 단추 없음.
//   - 실패 조건: 탭 줄이 없음·받은 사람 화면과 다른 표시, 요약이 자료 아래, 출처가 탭만 바꿈, 돌아가기 단추.
test("U3 M6 작성자 상세: 받은 사람 화면과 같은 프리셋 탭 줄이고, 요약 출처가 다른 탭이면 탭과 대상이 한 번에 바뀌어 그 패널이 열린다", () => {
  const value = snapshot([
    catchItem(), textItem(),
    { ...textItem("둘째 프리셋 본문"), publishedItemId: "i3", position: 3, presetOrdinal: 2, presetName: "포트폴리오" },
  ]);
  const first = ownerView(value);
  assert.match(first, /<div role="tablist" aria-label="발행본 자료">/);
  assert.equal(first.split('role="tab"').length - 1, 2);
  assert.match(first, /id="publication-snapshot-tab-1" aria-selected="true" aria-controls="publication-snapshot-panel-1" tabindex="0"/);
  assert.match(first, /id="publication-snapshot-tab-2" aria-selected="false" aria-controls="publication-snapshot-panel-2" tabindex="-1"/);
  assert.match(first, /id="publication-snapshot-panel-2" aria-labelledby="publication-snapshot-tab-2" tabindex="0" hidden="">/);
  assert.ok(first.indexOf('data-testid="publication-summary-slot"') < first.indexOf('data-testid="publication-snapshot"'), "요약 위, 자료 아래(그대로)");
  // 받은 사람 화면과 같은 부품이라 발행본 자료 부분이 같다.
  assert.ok(first.includes(renderToStaticMarkup(createElement(PublishedSnapshotView, { snapshot: value }))));

  const state = jumpToEvidence(INITIAL_JUMP_STATE, value, { publishedItemId: "i3", fieldPath: "body", charStart: 0, charEnd: 2, pdfPage: null });
  assert.equal(state.preset, 2);
  const jumped = renderToStaticMarkup(createElement(PublicationDetailView, {
    detail: detail({ snapshot: value }), stoppedAt: null, stopState: "idle", deleteState: "idle", onStop() {}, onDelete() {},
    highlight: state.target.highlight, showEvidence() {}, activePreset: state.preset, tabNotice: state.notice,
  }));
  assert.match(jumped, /id="publication-snapshot-panel-2" aria-labelledby="publication-snapshot-tab-2" tabindex="0">/);
  assert.match(jumped, /id="publication-snapshot-panel-1" aria-labelledby="publication-snapshot-tab-1" tabindex="0" hidden="">/);
  assert.match(jumped, /<mark[^>]*>둘째<\/mark> 프리셋 본문/);
  // 이름과 고정 글은 글자 조각으로 이어 그린다(서버 렌더링은 두 조각 사이에 빈 주석을 둔다).
  assert.match(jumped.replaceAll("<!-- -->", ""), /data-testid="snapshot-tab-notice"><span>포트폴리오 탭을 열었습니다<\/span><\/p>/);
  assert.doesNotMatch(jumped, /돌아가기/);
});
