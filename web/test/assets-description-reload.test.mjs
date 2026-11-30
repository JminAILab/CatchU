/**
 * U4 W1 Catch 상세의 [현재 상태 다시 불러오기]와 작성자 설명 미저장 확인(`assets-connected.tsx`의 `reloadDetail`, BR2.2).
 *
 * 확인·불일치·공개 변경이 실패하면 상세에 [현재 상태 다시 불러오기]가 보인다. 다시 읽는 동안 B 상태(`assets-store.ts`)가
 * 상세를 비우므로 설명 편집기가 해제되고, 조회가 끝나면 서버 설명으로 새로 열린다(#461 리뷰 지적).
 * - 저장하지 않은 설명이 있으면 다시 읽기 전에 묻는다. 머무르면 다시 읽지 않아 입력·미저장 상태가 남는다.
 * - 계속하면 다시 읽는다. 저장하지 않은 설명이 없으면 묻지 않고 다시 읽는다.
 * - 같은 Catch를 다시 읽어 상세가 보이면 저장하려던 전환 단추로 초점을 돌려준다(#650). 머물렀거나
 *   그 사이 상세가 닫히거나 다른 Catch로 바뀌면 돌려주지 않고, 사용자가 다른 곳으로 옮긴 초점은 빼앗지 않는다.
 * - 본문의 [다시 불러오기]도 같은 함수를 지난다(#666). 저장하려던 것 없이 읽지 못했다가 다시 읽으면 기록 칸으로,
 *   다시 읽지 못하면 본문의 [다시 불러오기]로 초점을 둔다. 결정 줄의 재조회가 읽지 못한 뒤 본문에서 다시 읽으면 저장하려던 전환 단추다.
 *   초점 시험의 화면 요소는 대역이다. 브라우저의 실제 초점과 화면 낭독기 낭독은 이 시험으로 확인하지 않는다.
 * 원본 tsx를 변환해 불러온다. Catch·설명 서버는 계약 모양 대역이며 실제 브라우저·api·DB 검증이 아니다.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import ts from "typescript";
import { previewCatches } from "../src/features/assets/fixtures.ts";
import { createUnsavedRegistry } from "../src/lib/unsaved-changes.ts";

const srcUrl = new URL("../src/", import.meta.url);
const NAVIGATION_STUB = new URL("./__assets-connected-stubs__/navigation.mjs", import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/navigation") return { url: NAVIGATION_STUB, shortCircuit: true };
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
    if (url === NAVIGATION_STUB) return { format: "module", shortCircuit: true, source: "export const usePathname = () => '/'; export const useSearchParams = () => new URLSearchParams(); export const useRouter = () => ({ push() {} });" };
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
const { reloadDetail, returnFocusAfterReload } = await import(new URL("../src/features/assets/assets-connected.tsx", import.meta.url).href);
const { createAssetsStore } = await import(new URL("../src/features/assets/assets-store.ts", import.meta.url).href);
const { createDescriptionEditorModel } = await import(new URL("../src/features/assets/author-description-editor.tsx", import.meta.url).href);
const { UNSAVED_MESSAGE } = await import(new URL("../src/features/profile/use-unsaved-guard.ts", import.meta.url).href);
const { isDescriptionDirty } = await import(new URL("../src/features/assets/author-description-api.ts", import.meta.url).href);
hooks.deregister();

const item = previewCatches[0];
const tick = () => new Promise((resolve) => setImmediate(resolve));

/** 상세 조회는 성공하고 상태 변경은 실패하는 Catch 대역. 상세 조회 횟수를 센다. */
function catchApi() {
  const calls = { detail: 0 };
  return {
    calls,
    list: async () => ({ kind: "success", data: { items: [item], page: { nextCursor: null } } }),
    detail: async () => { calls.detail += 1; return { kind: "success", data: item }; },
    update: async () => ({ kind: "lookup-failed", status: 500, code: "INTERNAL_ERROR" }),
  };
}

/** 변경 실패로 [현재 상태 다시 불러오기]가 보이는 상세와, 화면처럼 미저장 판정을 등록한 설명 편집기. */
async function failedDetailWithEditor(typed) {
  const api = catchApi();
  const store = createAssetsStore(api);
  await store.openDetail(item.catchId);
  const descriptions = {
    read: async () => ({ kind: "loaded", value: { authorDescription: "서버 설명", authorDescriptionUpdatedAt: null } }),
    save: async () => ({ kind: "failed", failure: "server" }),
  };
  const editor = createDescriptionEditorModel(item.catchId, descriptions, { session: () => "session-a" });
  await editor.load();
  // 새 Catch NC1·#634: 칸 제목 줄이 없는 옛 글은 「더 쓰기」 칸에 열리고, 저장된 글이 있어 그 칸이 편집 화면에 보인다.
  if (typed !== undefined) editor.change("더 쓰기", typed);
  const registry = createUnsavedRegistry();
  registry.register(() => isDescriptionDirty(editor.store.get().edit));
  await store.update({ kind: "mismatch", mismatch: true });
  assert.equal(store.getSnapshot().mutation.status, "error");
  return { api, store, editor, registry };
}
const confirmer = (answer) => { const asked = []; return { asked, confirm: (message) => { asked.push(message); return answer; } }; };

test("다시 불러오기: 저장하지 않은 설명이 있을 때 머무르면 다시 읽지 않고 상세·입력·미저장 상태가 그대로다", async () => {
  const { api, store, editor, registry } = await failedDetailWithEditor("미저장 입력");
  const dialog = confirmer(false);
  reloadDetail(store, item.catchId, dialog.confirm, registry);
  await tick();
  assert.deepEqual(dialog.asked, [UNSAVED_MESSAGE]);
  assert.equal(api.calls.detail, 1);
  const snapshot = store.getSnapshot();
  assert.equal(snapshot.detail?.catchId, item.catchId);
  assert.equal(snapshot.mutation.status, "error"); // [현재 상태 다시 불러오기]가 남는다
  assert.equal(editor.store.get().edit.texts["더 쓰기"], "미저장 입력");
  assert.equal(registry.hasUnsaved(), true);
});

test("다시 불러오기: 계속하면 다시 읽는다(읽는 동안 상세가 비어 편집기가 해제된다)", async () => {
  const { api, store, registry } = await failedDetailWithEditor("미저장 입력");
  const dialog = confirmer(true);
  reloadDetail(store, item.catchId, dialog.confirm, registry);
  assert.deepEqual(dialog.asked, [UNSAVED_MESSAGE]);
  assert.equal(store.getSnapshot().detail, undefined);
  await tick();
  assert.equal(api.calls.detail, 2);
  assert.equal(store.getSnapshot().detailState, "ready");
  assert.equal(store.getSnapshot().mutation, null);
});

test("다시 불러오기: 저장하지 않은 설명이 없으면 묻지 않고 다시 읽는다", async () => {
  const { api, store, registry } = await failedDetailWithEditor();
  const dialog = confirmer(false);
  reloadDetail(store, item.catchId, dialog.confirm, registry);
  await tick();
  assert.deepEqual(dialog.asked, []);
  assert.equal(api.calls.detail, 2);
  assert.equal(store.getSnapshot().mutation, null);
});

/** 처음 연 뒤의 상세 조회 결과를 시험이 정하는 Catch 대역. `detailResults`에서 차례로 꺼내 쓰고, 다 쓰면 성공이다. */
async function failedDetail(kind, detailResults = []) {
  const api = catchApi();
  api.detail = async (catchId) => {
    api.calls.detail += 1;
    const next = api.calls.detail > 1 ? detailResults.shift() : undefined;
    return next ? next() : { kind: "success", data: { ...item, catchId } };
  };
  const store = createAssetsStore(api);
  await store.openDetail(item.catchId);
  await store.update(kind === "mismatch" ? { kind, mismatch: true } : { kind, visibility: "PUBLIC" });
  assert.equal(store.getSnapshot().mutation.status, "error");
  return { api, store, registry: createUnsavedRegistry() };
}

test("다시 불러오기: 같은 Catch를 다시 읽으면 저장하려던 전환 단추의 종류를 돌려준다(공개·불일치)", async () => {
  for (const kind of ["visibility", "mismatch"]) {
    const { store, registry } = await failedDetail(kind);
    assert.equal(await reloadDetail(store, item.catchId, confirmer(true).confirm, registry), kind);
    assert.equal(store.getSnapshot().mutation, null); // 오류 안내가 사라지고 전환 단추를 다시 누를 수 있다
  }
});

test("다시 불러오기: 머무르면 초점을 돌려줄 곳이 없다(다시 읽지 않는다)", async () => {
  const { api, store, registry } = await failedDetailWithEditor("미저장 입력");
  assert.equal(await reloadDetail(store, item.catchId, confirmer(false).confirm, registry), null);
  assert.equal(api.calls.detail, 1);
});

const lookupFailed = async () => ({ kind: "lookup-failed", status: 500, code: "INTERNAL_ERROR" });

test("다시 불러오기: 읽지 못하면 본문의 [다시 불러오기]로 초점을 두고 저장 잠금은 그대로다", async () => {
  const { store, registry } = await failedDetail("visibility", [lookupFailed]);
  assert.equal(await reloadDetail(store, item.catchId, confirmer(true).confirm, registry), "retry");
  assert.equal(store.getSnapshot().detailState, "error");
  assert.equal(store.getSnapshot().mutation.status, "error");
});

test("본문 다시 불러오기: 결정 줄의 재조회가 읽지 못한 뒤 본문에서 다시 읽으면 저장하려던 전환 단추다(반복 실패는 [다시 불러오기])", async () => {
  for (const kind of ["visibility", "mismatch"]) {
    const { store, registry } = await failedDetail(kind, [lookupFailed, lookupFailed]);
    const dialog = confirmer(false);
    assert.equal(await reloadDetail(store, item.catchId, dialog.confirm, registry), "retry"); // 결정 줄의 재조회 실패
    assert.equal(await reloadDetail(store, item.catchId, dialog.confirm, registry), "retry"); // 본문에서 다시 실패
    assert.equal(await reloadDetail(store, item.catchId, dialog.confirm, registry), kind);    // 본문에서 성공
    assert.deepEqual(dialog.asked, []); // 읽지 못한 상세에는 편집기가 없어 묻지 않는다
    assert.equal(store.getSnapshot().mutation, null);
  }
});

/** 상세를 처음부터 읽지 못한 Catch 대역. `detailResults`에서 차례로 꺼내 쓰고, 다 쓰면 성공이다. */
async function unreadableDetail(detailResults) {
  const api = catchApi();
  api.detail = async (catchId) => {
    api.calls.detail += 1;
    const next = detailResults.shift();
    return next ? next() : { kind: "success", data: { ...item, catchId } };
  };
  const store = createAssetsStore(api);
  await store.openDetail(item.catchId);
  assert.equal(store.getSnapshot().detailState, "error");
  return { api, store, registry: createUnsavedRegistry() };
}

test("본문 다시 불러오기: 처음 읽지 못한 상세를 다시 읽으면 기록 칸이다(반복 실패는 [다시 불러오기])", async () => {
  const { api, store, registry } = await unreadableDetail([lookupFailed, lookupFailed]);
  const dialog = confirmer(false);
  assert.equal(await reloadDetail(store, item.catchId, dialog.confirm, registry), "retry");
  assert.equal(store.getSnapshot().detailState, "error");
  assert.equal(await reloadDetail(store, item.catchId, dialog.confirm, registry), "record");
  assert.equal(store.getSnapshot().detailState, "ready");
  assert.equal(api.calls.detail, 3);
  assert.deepEqual(dialog.asked, []);
});

test("본문 다시 불러오기: 읽는 동안 상세를 닫거나 다른 Catch로 옮기면 초점을 옮기지 않는다", async () => {
  for (const next of [null, "synthetic-catch-other"]) {
    let release;
    const { store, registry } = await unreadableDetail([lookupFailed, () => new Promise((resolve) => { release = () => resolve({ kind: "success", data: item }); })]);
    const retrying = reloadDetail(store, item.catchId, confirmer(true).confirm, registry);
    await tick();
    const moved = store.openDetail(next);
    release();
    assert.equal(await retrying, null);
    await moved;
  }
});

test("다시 불러오기: 읽는 동안 상세를 닫거나 다른 Catch로 옮기면 초점을 돌려주지 않는다", async () => {
  for (const next of [null, "synthetic-catch-other"]) {
    let release;
    const { store, registry } = await failedDetail("mismatch", [() => new Promise((resolve) => { release = () => resolve({ kind: "success", data: item }); })]);
    const reloading = reloadDetail(store, item.catchId, confirmer(true).confirm, registry);
    await tick();
    const moved = store.openDetail(next);
    release();
    assert.equal(await reloading, null);
    await moved;
    assert.equal(store.getSnapshot().selectedId, next);
  }
});

/** 화면 요소 대역. 초점을 받은 횟수와 그때의 선택 사항만 기록한다. */
function fakeScreen() {
  const body = { isConnected: true };
  const element = (attributes = {}) => ({
    isConnected: true, focused: 0, options: null, attributes, focus(options) { this.focused += 1; this.options = options; },
    hasAttribute(name) { return name in this.attributes; },
  });
  const switches = { mismatch: element(), visibility: element() };
  const others = { record: element(), retry: element() };
  const root = { querySelector: (selector) => switches[/catch-(\w+)-switch/.exec(selector)?.[1]]
    ?? (selector === 'section[aria-label="Catch 기록과 초안"]' ? others.record : selector === '[data-testid="catch-detail-retry"]' ? others.retry : null) };
  return { body, switches, others, root };
}

test("초점 복귀: 초점이 문서로 빠져 있으면 저장하려던 전환 단추로 옮긴다", () => {
  for (const active of ["body", "null", "removed"]) {
    const { body, switches, root } = fakeScreen();
    const activeElement = active === "body" ? body : active === "null" ? null : { isConnected: false };
    assert.equal(returnFocusAfterReload(root, "visibility", { activeElement, body }), switches.visibility, active);
    assert.equal(switches.visibility.focused, 1);
    assert.equal(switches.mismatch.focused, 0);
  }
  const { body, switches, root } = fakeScreen();
  assert.equal(returnFocusAfterReload(root, "mismatch", { activeElement: body, body }), switches.mismatch);
  assert.equal(switches.mismatch.focused, 1);
});

test("초점 복귀: 사용자가 다른 곳으로 옮긴 초점은 빼앗지 않는다", () => {
  const { body, switches, root } = fakeScreen();
  const closeButton = { isConnected: true };
  assert.equal(returnFocusAfterReload(root, "visibility", { activeElement: closeButton, body }), null);
  assert.equal(switches.visibility.focused, 0);
});

test("초점 복귀: 전환 단추가 화면에 없으면 아무것도 하지 않는다", () => {
  const { body } = fakeScreen();
  assert.equal(returnFocusAfterReload({ querySelector: () => null }, "visibility", { activeElement: body, body }), null);
  assert.equal(returnFocusAfterReload(null, "visibility", { activeElement: body, body }), null);
});

test("초점 복귀: 기록 칸과 본문의 [다시 불러오기]도 초점이 문서로 빠져 있을 때만 옮긴다(#666)", () => {
  for (const where of ["record", "retry"]) {
    const { body, switches, others, root } = fakeScreen();
    assert.equal(returnFocusAfterReload(root, where, { activeElement: body, body }), others[where], where);
    assert.equal(others[where].focused, 1);
    assert.equal(switches.visibility.focused + switches.mismatch.focused, 0);
    const kept = fakeScreen();
    assert.equal(returnFocusAfterReload(kept.root, where, { activeElement: { isConnected: true }, body: kept.body }), null);
    assert.equal(kept.others[where].focused, 0);
  }
});

test("초점 복귀: 기록 칸은 초점을 받지 않는 배치에서만 Tab 순서 밖(-1)으로 초점을 받게 한다(#666)", () => {
  const narrow = fakeScreen();
  returnFocusAfterReload(narrow.root, "record", { activeElement: narrow.body, body: narrow.body });
  assert.equal(narrow.others.record.tabIndex, -1);
  const wide = fakeScreen();
  wide.others.record.attributes.tabindex = "0"; // 두 칸 배치에서는 이미 Tab 순서에 있어 건드리지 않는다
  returnFocusAfterReload(wide.root, "record", { activeElement: wide.body, body: wide.body });
  assert.equal(wide.others.record.tabIndex, undefined);
  const failed = fakeScreen();
  returnFocusAfterReload(failed.root, "retry", { activeElement: failed.body, body: failed.body });
  assert.equal(failed.others.retry.tabIndex, undefined);
});

test("초점 복귀: 기다리는 동안 사용자가 화면을 움직였으면 초점만 옮기고 스크롤하지 않는다(#666)", () => {
  const { body, others, switches, root } = fakeScreen();
  returnFocusAfterReload(root, "record", { activeElement: body, body }, true);
  assert.deepEqual(others.record.options, { preventScroll: true });
  returnFocusAfterReload(root, "visibility", { activeElement: body, body });
  assert.deepEqual(switches.visibility.options, { preventScroll: false });
});
