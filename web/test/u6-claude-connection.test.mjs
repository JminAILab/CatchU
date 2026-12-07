import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { API_ERROR, CONNECTION_PATH, load, recordFetch, signIn, until } from "./u6-harness.mjs";
import { createHookHarness } from "./u7-hooks.mjs";

// 12월 intent U6 연결 관리 화면(기능 설계 W6·BR7.1·BR7.2·BR7.5, 시나리오 S21).
// 실제 api·브라우저 없이 본다. 기록용 fetch·기록용 copy로 경로와 결과 처리를 확인한다.
const {
  CONNECTION_TEXT, classifyDisconnect, confirmDisconnect, copyConnectionUrl, formatExpiresAt,
} = await load("features/claude-connection/claude-connection.ts");
const { ClaudeConnectionView } = await load("features/claude-connection/claude-connection-view.tsx");
const { ClaudeConnectionPanel } = await load("features/claude-connection/claude-connection-panel.tsx");
const { copyText } = await load("lib/copy-text.ts");

const MCP_URL = "https://catchu.example/v1/mcp";
const EXPIRES_AT = "2026-11-09T03:04:05.000Z";
const statusOf = (state) => ({ state, expiresAt: state === "NONE" ? null : EXPIRES_AT, mcpUrl: MCP_URL });
const loaded = (state) => ({ kind: "loaded", status: statusOf(state) });
const noContent = { kind: "success", status: 204, data: null };

function view(props) {
  return renderToStaticMarkup(createElement(ClaudeConnectionView, {
    lookup: loaded("ACTIVE"), phase: "idle", notice: null, copyResult: null, onCopy() {}, onOpen() {}, onConfirm() {}, onCancel() {}, onRetry() {}, ...props,
  }));
}

test("S21 상태 셋: 문구와 만료 시각을 보이고 복사 주소는 api의 mcpUrl 그대로다", () => {
  const none = view({ lookup: loaded("NONE") });
  assert.ok(none.includes(CONNECTION_TEXT.state.NONE));
  assert.ok(!none.includes("claude-connection-expires"), "NONE에는 만료 시각이 없다");
  const active = view({ lookup: loaded("ACTIVE") });
  assert.ok(active.includes(CONNECTION_TEXT.state.ACTIVE));
  assert.ok(active.includes(formatExpiresAt(EXPIRES_AT)));
  assert.ok(!active.includes(EXPIRES_AT), "원문 시각을 그대로 보이지 않는다");
  const expired = view({ lookup: loaded("EXPIRED") });
  assert.ok(expired.includes(CONNECTION_TEXT.state.EXPIRED));
  for (const html of [none, active, expired]) {
    assert.ok(html.includes(`data-testid="claude-connection-url">${MCP_URL}<`));
    assert.ok(html.includes('data-testid="claude-connection-copy-button"'));
    assert.ok(html.includes('data-testid="claude-connection-disconnect-button"'), "상태와 상관없이 해제할 수 있다");
  }
});

test("S21 조회 중과 조회 실패를 NONE으로 보이지 않는다", () => {
  const loading = view({ lookup: null });
  assert.ok(loading.includes(CONNECTION_TEXT.loading) && loading.includes('role="status"'));
  const failed = view({ lookup: { kind: "failed" } });
  assert.ok(failed.includes(CONNECTION_TEXT.lookupFailed) && failed.includes('role="alert"') && failed.includes("다시 불러오기"));
  for (const html of [loading, failed]) {
    assert.ok(!html.includes(CONNECTION_TEXT.state.NONE));
    assert.ok(!html.includes("claude-connection-disconnect-button") && !html.includes("claude-connection-copy-button"));
  }
});

test("S21 복사: mcpUrl을 그대로 넘기고 성공·실패를 각각 표시한다", async () => {
  const copied = [];
  const results = [];
  await copyConnectionUrl(async (text) => { copied.push(text); return true; }, MCP_URL, (result) => results.push(result));
  await copyConnectionUrl(async () => false, MCP_URL, (result) => results.push(result));
  assert.deepEqual(copied, [MCP_URL]);
  assert.deepEqual(results, ["copied", "failed"]);
  const ok = view({ copyResult: "copied" });
  assert.ok(ok.includes(CONNECTION_TEXT.copied) && ok.includes('role="status"'));
  const failed = view({ copyResult: "failed" });
  assert.ok(failed.includes(CONNECTION_TEXT.copyFailed) && failed.includes('role="alert"'));
  assert.ok(!view().includes(CONNECTION_TEXT.copied) && !view().includes(CONNECTION_TEXT.copyFailed));
  // 낭독 자리는 복사 전부터 있고 글자만 들어간다(#680: 자리와 글자를 함께 넣으면 화면 낭독기가 읽지 않았다).
  assert.ok(view().includes('<div role="status" data-testid="claude-connection-copy-status"></div>'));
  assert.match(ok, /<div role="status" data-testid="claude-connection-copy-status"><p [^>]*data-testid="claude-connection-copied">/);
  // 공통 복사 함수의 실패 경로와 이어지는지 본다.
  assert.equal(await copyText(undefined, MCP_URL), false);
  assert.equal(await copyText({ writeText: async () => { throw new Error("synthetic denied"); } }, MCP_URL), false);
});

test("S21 해제 확인: [전체 연결 해제] → 확인창 → 보내는 중에는 버튼을 막고 성공으로 보이지 않는다", () => {
  const idle = view();
  assert.ok(idle.includes('data-testid="claude-connection-disconnect-button"') && !idle.includes("claude-connection-confirm-button"));
  assert.ok(!idle.includes("aria-expanded") && idle.includes('<div id="claude-disconnect-confirm" aria-live="polite"></div>'), "확인 상자가 들어갈 낭독 자리는 미리 있다");
  const confirming = view({ phase: "confirming" });
  assert.ok(confirming.includes(CONNECTION_TEXT.confirm) && confirming.includes('role="group"') && !confirming.includes("aria-expanded"), "펼침 상태는 알리지 않는다. 닫을 때 NVDA가 지난 상태를 읽었다(#680)");
  assert.ok(confirming.includes('data-testid="claude-connection-confirm-button"') && confirming.includes('data-testid="claude-connection-cancel-button"'));
  assert.ok(!confirming.includes("disabled=") && confirming.includes("claude-connection-disconnect-button"), "확인 중에도 [전체 연결 해제]를 남겨 초점을 둔다");
  assert.ok(confirming.indexOf("claude-connection-cancel-button") < confirming.indexOf("claude-connection-confirm-button"), "Tab 순서는 취소가 먼저다");
  const sending = view({ phase: "sending" });
  assert.equal((sending.match(/aria-disabled="true"/g) ?? []).length, 2);
  assert.ok(!sending.includes('disabled=""'), "disabled는 누른 버튼의 초점을 문서로 떨어뜨리므로 쓰지 않는다(#680)");
  assert.ok(sending.includes(CONNECTION_TEXT.sending));
  assert.ok(!sending.includes(CONNECTION_TEXT.disconnected), "요청 중을 성공으로 보이지 않는다");
});

test("S21 해제 결과 판정: 204만 성공이고 실패·결과 불명은 각각 다른 안내다", () => {
  assert.deepEqual(classifyDisconnect(noContent), { tone: "done", text: CONNECTION_TEXT.disconnected });
  assert.deepEqual(classifyDisconnect({ kind: "success", status: 200, data: {} }), { tone: "error", text: CONNECTION_TEXT.disconnectUnknown });
  assert.deepEqual(classifyDisconnect({ kind: "lookup-failed", status: null, code: "LOOKUP_FAILED" }), { tone: "error", text: CONNECTION_TEXT.disconnectUnknown });
  for (const code of ["INTERNAL_ERROR", "AUTH_ORIGIN_FORBIDDEN", "AUTH_INVALID"]) {
    assert.deepEqual(classifyDisconnect({ kind: "api-error", status: 500, code, message: "서버가 보낸 안내" }), { tone: "error", text: CONNECTION_TEXT.disconnectFailed });
  }
  const done = view({ notice: { tone: "done", text: CONNECTION_TEXT.disconnected } });
  assert.ok(done.includes(CONNECTION_TEXT.disconnected) && done.includes('role="status"'));
  const failed = view({ notice: { tone: "error", text: CONNECTION_TEXT.disconnectFailed } });
  assert.ok(failed.includes(CONNECTION_TEXT.disconnectFailed) && failed.includes('role="alert"'));
});

test("S21 해제 요청: DELETE를 본문 없이 보내고 성공하면 상태를 다시 읽으며, 실패하면 다시 보내지 않고 다시 읽지 않는다", async () => {
  async function run(result) {
    const record = { sent: [], phases: [], notices: [], reloads: 0 };
    await confirmDisconnect({
      member: async (path, request) => { record.sent.push({ path, request }); if (result instanceof Error) throw result; return result; },
      setPhase: (phase) => record.phases.push(phase),
      setNotice: (notice) => record.notices.push(notice),
      reload: () => { record.reloads += 1; },
    });
    return record;
  }
  const done = await run(noContent);
  assert.deepEqual(done.sent, [{ path: "/me/mcp-connection", request: { method: "DELETE" } }]);
  assert.deepEqual(done.phases, ["sending", "idle"]);
  assert.deepEqual(done.notices, [null, { tone: "done", text: CONNECTION_TEXT.disconnected }]);
  assert.equal(done.reloads, 1);
  for (const [result, text] of [
    [{ kind: "api-error", status: 500, code: "INTERNAL_ERROR", message: "서버가 보낸 안내" }, CONNECTION_TEXT.disconnectFailed],
    [{ kind: "lookup-failed", status: null, code: "LOOKUP_FAILED" }, CONNECTION_TEXT.disconnectUnknown],
    [new Error("synthetic failure"), CONNECTION_TEXT.disconnectUnknown],
  ]) {
    const failed = await run(result);
    assert.equal(failed.sent.length, 1);
    assert.deepEqual(failed.notices, [null, { tone: "error", text }]);
    assert.deepEqual(failed.phases, ["sending", "idle"]);
    assert.equal(failed.reloads, 0);
  }
});

test("서버 렌더링은 불러오는 중을 보이고 토큰이 없으면 요청을 보내지 않는다", async (t) => {
  const sent = recordFetch(t, () => ({ body: statusOf("NONE") }));
  const html = renderToStaticMarkup(createElement(ClaudeConnectionPanel));
  assert.ok(html.includes(CONNECTION_TEXT.loading));
  const harness = createHookHarness(ClaudeConnectionPanel, {});
  t.after(() => harness.dispose());
  harness.render();
  harness.effects();
  assert.equal(harness.render().props.lookup, null);
  assert.deepEqual(sent, []);
});

/** 연결 관리 화면을 hook 도우미로 돌린다. */
function mountPanel(t) {
  const harness = createHookHarness(ClaudeConnectionPanel, {});
  t.after(() => harness.dispose());
  const element = () => harness.render();
  element();
  harness.effects();
  return { harness, element };
}

test("S21 화면: 상태를 읽어 보이고 복사하면 클립보드에 mcpUrl을 쓰며 복사 실패도 표시한다", async (t) => {
  await signIn(t);
  recordFetch(t, () => ({ body: statusOf("ACTIVE") }));
  const written = [];
  let denied = false;
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { writeText: async (text) => {
    if (denied) throw new Error("synthetic denied");
    written.push(text);
  } } } });
  t.after(() => Object.defineProperty(globalThis, "navigator", original));
  const { element } = mountPanel(t);
  assert.equal(element().props.lookup, null);
  await until(() => element().props.lookup !== null);
  assert.deepEqual(element().props.lookup, loaded("ACTIVE"));
  element().props.onCopy();
  await until(() => element().props.copyResult === "copied");
  assert.deepEqual(written, [MCP_URL]);
  denied = true;
  element().props.onCopy();
  await until(() => element().props.copyResult === "failed");
});

test("S21 화면: 해제 확인 뒤 DELETE를 보내고 204면 상태를 다시 읽어 NONE을 보인다", async (t) => {
  await signIn(t);
  let connected = true;
  const sent = recordFetch(t, (request) => {
    if (request.method === "DELETE") {
      connected = false;
      return { status: 204 };
    }
    return { body: statusOf(connected ? "ACTIVE" : "NONE") };
  });
  const { harness, element } = mountPanel(t);
  await until(() => element().props.lookup !== null);
  element().props.onOpen();
  assert.equal(element().props.phase, "confirming");
  element().props.onCancel();
  assert.equal(element().props.phase, "idle");
  assert.equal(sent.length, 1, "취소하면 보내지 않는다");
  element().props.onOpen();
  element().props.onConfirm();
  assert.equal(element().props.phase, "sending");
  await until(() => element().props.notice !== null);
  assert.deepEqual(element().props.notice, { tone: "done", text: CONNECTION_TEXT.disconnected });
  assert.equal(element().props.lookup, null, "다시 읽는 동안 불러오는 중이다");
  harness.effects();
  await until(() => element().props.lookup !== null);
  assert.deepEqual(element().props.lookup, loaded("NONE"));
  assert.deepEqual(sent.map((request) => [request.method, request.path, request.body]), [
    ["GET", CONNECTION_PATH, undefined], ["DELETE", CONNECTION_PATH, undefined], ["GET", CONNECTION_PATH, undefined],
  ]);
});

test("#680 초점: 확인 상자를 열 때는 초점을 옮기지 않고, 닫히면(취소·실패·성공) [전체 연결 해제]로 되돌린다", async (t) => {
  await signIn(t);
  let fail = true;
  const sent = recordFetch(t, (request) => {
    if (request.method !== "DELETE") return { body: statusOf("ACTIVE") };
    return fail ? API_ERROR(500, "INTERNAL_ERROR") : { status: 204 };
  });
  const { harness, element } = mountPanel(t);
  await until(() => element().props.lookup !== null);
  let focused = 0;
  element().props.disconnectRef.current = { focus: () => { focused += 1; } };
  const settle = () => { element(); harness.effects(); };
  settle();
  element().props.onOpen(); settle();
  assert.equal(focused, 0, "열 때는 초점을 옮기지 않는다. 새로 넣은 버튼으로 옮기면 NVDA 탐색 위치가 따라오지 않았다");
  element().props.onCancel(); settle();
  assert.equal(focused, 1);
  element().props.onOpen(); settle();
  element().props.onOpen(); settle();
  assert.equal(element().props.phase, "idle", "열린 채 다시 누르면 닫는다");
  assert.equal(focused, 2);
  // 닫힘 안내(#680): 초점이 그대로라 안내가 없으면 들리지 않는다. 낭독 자리에 넣고, 다시 열면 지워 같은 글자도 다시 읽히게 한다.
  assert.deepEqual(element().props.notice, { tone: "info", text: CONNECTION_TEXT.cancelled });
  const closed = renderToStaticMarkup(element());
  assert.match(closed, /<div role="status" data-testid="claude-connection-notice-status"><p [^>]*data-testid="claude-connection-notice">연결 해제를 취소했습니다<\/p><\/div>/);
  assert.equal(closed.split(CONNECTION_TEXT.cancelled).length, 2, "취소 안내는 한 곳에만 있다");
  assert.ok(!closed.includes(CONNECTION_TEXT.confirm) && !closed.includes('role="alert"'));
  assert.equal(element().props.keepDisconnect, false, "취소 안내는 해제 성공으로 세지 않는다");
  element().props.onOpen(); settle();
  assert.equal(element().props.notice, null, "다시 열면 취소 안내를 지운다");
  const reopened = renderToStaticMarkup(element());
  assert.ok(reopened.includes(CONNECTION_TEXT.confirm) && !reopened.includes(CONNECTION_TEXT.cancelled), "열림 안내와 닫힘 안내가 함께 있지 않다");
  element().props.onCancel(); settle();
  assert.deepEqual(element().props.notice, { tone: "info", text: CONNECTION_TEXT.cancelled }, "[취소]·Esc도 같은 안내다");
  assert.equal(focused, 3);
  assert.deepEqual(sent.map((request) => request.method), ["GET"], "취소와 다시 누르기는 DELETE를 보내지 않는다");
  element().props.onOpen(); settle();
  element().props.onConfirm(); settle();
  element().props.onOpen(); settle();
  assert.equal(element().props.phase, "sending", "보내는 중에는 다시 눌러도 그대로다");
  assert.equal(focused, 3, "보내는 중에는 초점을 옮기지 않는다");
  await until(() => element().props.notice !== null);
  settle();
  assert.equal(focused, 4, "실패하면 버튼으로 돌아간다");
  fail = false;
  element().props.onOpen(); settle();
  element().props.onConfirm(); settle();
  await until(() => element().props.notice !== null);
  settle();
  assert.equal(focused, 5, "성공해도 같은 버튼으로 돌아간다");
  // 다시 읽는 동안에도 버튼과 완료 안내가 화면에 남는다.
  const done = view({ lookup: null, notice: element().props.notice, keepDisconnect: element().props.keepDisconnect });
  assert.ok(done.includes('data-testid="claude-connection-disconnect-button"'));
  assert.match(done, /<div role="status" data-testid="claude-connection-notice-status"><p [^>]*data-testid="claude-connection-notice">/);
  assert.ok(!view({ lookup: null }).includes("claude-connection-disconnect-button"), "처음 읽는 중에는 해제 구획을 보이지 않는다");
  assert.ok(view().includes('<div role="status" data-testid="claude-connection-notice-status"></div>'), "완료 안내 자리는 미리 있다");
  const error = view({ notice: { tone: "error", text: CONNECTION_TEXT.disconnectFailed } });
  assert.match(error, /<p [^>]*role="alert" data-testid="claude-connection-notice">/);
});

test("#680 재조회: 해제에 성공한 뒤 상태를 다시 읽는 중이거나 읽지 못해도 해제 구획이 남고, 버튼을 다시 눌러도 DELETE를 더 보내지 않는다", async (t) => {
  await signIn(t);
  let gets = 0;
  let release;
  const sent = recordFetch(t, async (request) => {
    if (request.method === "DELETE") return { status: 204 };
    gets += 1;
    if (gets === 1) return { body: statusOf("ACTIVE") };
    if (gets === 2) { await new Promise((resolve) => { release = resolve; }); return API_ERROR(500, "INTERNAL_ERROR"); }
    return { body: statusOf("NONE") };
  });
  const { harness, element } = mountPanel(t);
  await until(() => element().props.lookup !== null);
  let focused = 0;
  element().props.disconnectRef.current = { focus: () => { focused += 1; } };
  const settle = () => { element(); harness.effects(); };
  const html = () => renderToStaticMarkup(element());
  const deletes = () => sent.filter((request) => request.method === "DELETE").length;
  settle();
  assert.equal(element().props.keepDisconnect, false);
  element().props.onOpen(); settle();
  element().props.onConfirm(); settle();
  await until(() => element().props.notice !== null);
  settle();
  await until(() => release !== undefined);
  // 다시 읽는 중(지연): 완료 안내와 버튼이 함께 있다.
  assert.equal(element().props.lookup, null);
  assert.equal(element().props.keepDisconnect, true);
  assert.ok(html().includes("claude-connection-disconnect-button") && html().includes(CONNECTION_TEXT.disconnected) && html().includes(CONNECTION_TEXT.loading));
  // 버튼을 다시 누르면 완료 안내는 지워지지만 구획과 확인 상자는 남는다.
  element().props.onOpen(); settle();
  assert.equal(element().props.notice, null);
  assert.ok(html().includes("claude-connection-disconnect-button") && html().includes("claude-connection-confirm-button"), "안내가 지워져도 구획이 사라지지 않는다");
  element().props.onOpen(); settle();
  assert.equal(focused, 2, "성공 때와 다시 눌러 닫을 때 버튼으로 돌아간다");
  assert.equal(deletes(), 1, "열고 닫기만으로는 DELETE를 보내지 않는다");
  // 다시 읽기 실패: 조회 실패 안내와 해제 구획이 함께 있고, 해제는 실패로 바뀌지 않는다.
  release(); 
  await until(() => element().props.lookup !== null);
  settle();
  assert.deepEqual(element().props.lookup, { kind: "failed" });
  assert.ok(html().includes(CONNECTION_TEXT.lookupFailed) && html().includes("claude-connection-disconnect-button"));
  assert.ok(!html().includes(CONNECTION_TEXT.disconnectFailed) && !html().includes(CONNECTION_TEXT.disconnectUnknown), "조회 실패를 해제 실패로 보이지 않는다");
  element().props.onOpen(); settle();
  assert.ok(html().includes("claude-connection-confirm-button"));
  element().props.onCancel(); settle();
  assert.equal(focused, 3);
  assert.equal(deletes(), 1);
  // [다시 불러오기]로 읽으면 상태가 돌아오고 DELETE는 여전히 한 번이다.
  element().props.onRetry(); settle();
  await until(() => element().props.lookup !== null);
  assert.deepEqual(element().props.lookup, loaded("NONE"));
  assert.deepEqual(sent.map((request) => request.method), ["GET", "DELETE", "GET", "GET"]);
  // 해제한 적이 없으면 조회 실패 때 구획을 보이지 않는다(기존 동작).
  assert.ok(!view({ lookup: { kind: "failed" } }).includes("claude-connection-disconnect-button"));
  assert.ok(view({ lookup: { kind: "failed" }, keepDisconnect: true, notice: { tone: "done", text: CONNECTION_TEXT.disconnected } }).includes(CONNECTION_TEXT.disconnected));
});

test("#680 복사: 다시 복사하면 지난 안내를 지웠다가 넣어 같은 결과도 다시 읽히게 한다", async (t) => {
  await signIn(t);
  recordFetch(t, () => ({ body: statusOf("ACTIVE") }));
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { writeText: async () => {} } } });
  t.after(() => Object.defineProperty(globalThis, "navigator", original));
  const { element } = mountPanel(t);
  await until(() => element().props.lookup !== null);
  element().props.onCopy();
  await until(() => element().props.copyResult === "copied");
  element().props.onCopy();
  assert.equal(element().props.copyResult, null);
  await until(() => element().props.copyResult === "copied");
});

test("S21 화면: 해제가 실패하면 오류를 보이고 상태를 그대로 두며, 조회 실패는 다시 불러오기로 같은 조회만 한다", async (t) => {
  await signIn(t);
  const sent = recordFetch(t, (request, order) => {
    if (order === 1) return API_ERROR(500, "INTERNAL_ERROR");
    return request.method === "DELETE" ? API_ERROR(500, "INTERNAL_ERROR") : { body: statusOf("ACTIVE") };
  });
  const { harness, element } = mountPanel(t);
  await until(() => element().props.lookup !== null);
  assert.deepEqual(element().props.lookup, { kind: "failed" });
  element().props.onCopy();
  element().props.onRetry();
  element();
  harness.effects();
  await until(() => element().props.lookup?.kind === "loaded");
  assert.equal(element().props.copyResult, null, "조회 실패 때는 복사할 주소가 없다");
  element().props.onOpen();
  element().props.onConfirm();
  await until(() => element().props.notice !== null);
  assert.deepEqual(element().props.notice, { tone: "error", text: CONNECTION_TEXT.disconnectFailed });
  assert.equal(element().props.phase, "idle");
  assert.deepEqual(element().props.lookup, loaded("ACTIVE"), "실패를 해제로 보이지 않는다");
  assert.deepEqual(sent.map((request) => request.method), ["GET", "GET", "DELETE"]);
  element().props.onOpen();
  assert.equal(element().props.notice, null, "다시 열면 지난 안내를 지운다");
});

test("BR7.5 상세 프로필에서 연결 관리 화면으로 잇는다", () => {
  const source = readFileSync(new URL("../src/features/profile/profile-detail.tsx", import.meta.url), "utf8");
  assert.ok(source.includes("href={routes.profileClaude}"));
});
