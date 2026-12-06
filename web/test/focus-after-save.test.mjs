/**
 * 저장 뒤 초점 지키기(`src/lib/focus-after-save.ts`) 시험. 텍스트 자료·JD 편집이 함께 쓴다.
 *
 * 시나리오:
 * - 저장하는 동안 잠긴 요소 때문에 초점이 문서로 빠졌으면, 저장이 끝난 뒤 누른 곳으로 돌려준다.
 * - 기다리는 동안 사용자가 다른 곳으로 옮겼으면 되돌리지 않는다.
 * - 화면을 떠났거나(요소가 사라짐) 아직 잠겨 있으면 되돌리지 않는다.
 * - 잠긴 [저장]이나 빈 곳을 눌러 초점이 문서·감싼 구역으로 간 것은 옮긴 것으로 보지 않는다.
 * - 두 화면이 폼을 제출할 때 초점을 기억하고, 저장 상태만 넘긴다(삭제 잠금은 넘기지 않는다).
 * 화면 요소는 대역이다. 실제 브라우저의 초점 이동은 이 시험이 대신하지 않는다.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { focusHolderOf, isFocusMovedAway, returnFocusAfterSave } from "../src/lib/focus-after-save.ts";

/** 화면 요소 대역. 초점을 받은 횟수와 그때의 선택 사항을 기록한다. */
function element({ inside = [], ...rest } = {}) {
  return {
    isConnected: true, disabled: false, focused: 0, options: null,
    focus(options) { this.focused += 1; this.options = options; },
    contains(other) { return other === this || inside.includes(other); },
    ...rest,
  };
}

test("기억: 초점이 있던 요소를 기억하고, 초점이 문서에 있으면 기억할 곳이 없다", () => {
  const body = element(), save = element();
  assert.equal(focusHolderOf({ activeElement: save, body }), save);
  assert.equal(focusHolderOf({ activeElement: body, body }), null);
  assert.equal(focusHolderOf({ activeElement: null, body }), null);
});

test("복귀: 초점이 문서로 빠져 있으면 누른 곳으로 돌려주고 화면은 스크롤하지 않는다", () => {
  for (const active of ["body", "null", "gone"]) {
    const body = element(), save = element();
    const activeElement = active === "body" ? body : active === "null" ? null : element({ isConnected: false });
    assert.equal(returnFocusAfterSave(save, { activeElement, body }), save, active);
    assert.equal(save.focused, 1);
    assert.deepEqual(save.options, { preventScroll: true });
  }
});

test("복귀: 기다리는 동안 다른 조작 요소로 옮긴 초점은 빼앗지 않는다", () => {
  const body = element(), save = element(), menu = element();
  assert.equal(returnFocusAfterSave(save, { activeElement: menu, body }), null);
  // 옮겨 간 단추가 스스로 잠겨 초점이 다시 문서로 빠졌어도, 옮긴 적이 있으면 되돌리지 않는다.
  assert.equal(returnFocusAfterSave(save, { activeElement: body, body }, true), null);
  assert.equal(save.focused, 0);
});

test("복귀: 화면을 떠났거나 아직 잠겨 있거나 기억한 곳이 없으면 아무것도 하지 않는다", () => {
  const body = element();
  const gone = element({ isConnected: false }), locked = element({ disabled: true });
  assert.equal(returnFocusAfterSave(gone, { activeElement: body, body }), null);
  assert.equal(returnFocusAfterSave(locked, { activeElement: body, body }), null);
  assert.equal(returnFocusAfterSave(null, { activeElement: body, body }), null);
  assert.equal(gone.focused + locked.focused, 0);
});

test("복귀: 잠긴 [저장]이나 빈 곳을 눌러 초점이 감싼 구역에 가 있으면 [저장]으로 돌려준다", () => {
  const body = element(), save = element(), panel = element({ inside: [save] });
  assert.equal(returnFocusAfterSave(save, { activeElement: panel, body }), save);
  assert.equal(save.focused, 1);
  // 초점이 이미 그 요소에 있으면 다시 옮기지 않는다.
  assert.equal(returnFocusAfterSave(save, { activeElement: save, body }), null);
  assert.equal(save.focused, 1);
});

test("옮김 판정: 다른 조작 요소가 초점을 받은 것만 옮긴 것이다", () => {
  const save = element(), panel = element({ inside: [save] }), other = element();
  assert.equal(isFocusMovedAway(save, other), true);
  // 빈 곳을 눌러 감싼 구역이 초점을 받은 것, 기억한 요소가 다시 받은 것은 옮긴 것이 아니다.
  assert.equal(isFocusMovedAway(save, panel), false);
  assert.equal(isFocusMovedAway(save, save), false);
  assert.equal(isFocusMovedAway(null, other), false);
});

test("연결: 텍스트 자료·JD 편집은 폼을 제출할 때 초점을 기억하고 저장 상태만 넘긴다", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const materials = read("../src/features/materials/materials-view.tsx");
  assert.match(materials, /useFocusAfterSave\(status\.kind === "saving"\)/);
  assert.match(materials, /onSubmit=\{\(event\) => \{ event\.preventDefault\(\); rememberFocus\(\); props\.onSave\(\); \}\}/);
  const jd = read("../src/features/jd/jd-management-view.tsx");
  assert.match(jd, /useFocusAfterSave\(state\.editState === "saving"\)/);
  assert.match(jd, /onSubmit=\{\(event\) => \{ event\.preventDefault\(\); rememberFocus\(\); void model\.save\(\); \}\}/);
});
