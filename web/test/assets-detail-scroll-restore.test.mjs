/**
 * Catch 상세를 다시 읽은 뒤 기록 칸·쓰기 칸의 스크롤 위치 되돌리기(#667, `detail-scroll-restore.ts`).
 *
 * 화면의 두 칸은 대역이다. 대역 칸은 브라우저처럼 넘치는 값을 갈 수 있는 끝(`max`)으로 맞춘다.
 * 상세·작성자 설명이 「화면에 반영된 뒤」 부르는 순서는 `assets-connected.tsx`와 `author-description-editor.tsx`의 효과가 정하며,
 * 이 시험은 그 호출을 직접 흉내 낸다. 실제 브라우저의 스크롤·배치 전환은 이 시험으로 확인하지 않는다.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createDetailScrollRestore } from "../src/features/assets/detail-scroll-restore.ts";

const CATCH = "catch-a";
/** 스크롤 칸 대역. `max`는 지금 내용으로 갈 수 있는 끝이다. */
function column(max, top = 0) {
  let value = top;
  const scrolled = new Set();
  return {
    max, get scrollTop() { return value; }, set scrollTop(next) { value = Math.max(0, Math.min(this.max, next)); },
    addEventListener(type, listener) { if (type === "scroll") scrolled.add(listener); },
    removeEventListener(type, listener) { if (type === "scroll") scrolled.delete(listener); },
    listeners: () => scrolled.size,
    /** 위치를 옮기고 브라우저처럼 스크롤을 알린다. 0이면 위치는 그대로 두고 알리기만 한다. */
    scrollBy(delta) { this.scrollTop = value + delta; for (const listener of [...scrolled]) listener(); },
  };
}
/** 화면 대역. `show`는 두 칸을 새로 그리고, `hide`는 읽는 중·읽지 못한 화면처럼 두 칸을 없앤다. */
function screen() {
  const state = { wide: true, record: null, write: null };
  const restore = createDetailScrollRestore({ columns: () => ({ record: state.record, write: state.write }), isWide: () => state.wide });
  return {
    state, restore,
    show(recordMax, writeMax) { state.record = column(recordMax); state.write = column(writeMax); },
    hide() { state.record = null; state.write = null; },
    tops: () => [state.record.scrollTop, state.write.scrollTop],
  };
}
/** 두 칸을 250·300으로 내려 두고 다시 불러오기를 누른 화면. */
function pressed({ recordMax = 900, writeMax = 700 } = {}) {
  const view = screen();
  view.show(recordMax, writeMax);
  view.state.record.scrollTop = 250;
  view.state.write.scrollTop = 300;
  const round = view.restore.capture(null, CATCH);
  view.hide();
  return { ...view, round };
}

test("되돌리기: 상세가 다시 보이면 두 칸을 서로 다른 원래 위치로 되돌린다", () => {
  const view = pressed();
  view.show(900, 700);
  view.restore.detailShown(null, CATCH, false);
  assert.deepEqual(view.tops(), [250, 300]);
  assert.equal(view.restore.hasPending(), false);
});

test("되돌리기: 작성자 설명이 늦으면 쓰기 칸은 갈 수 있는 데까지 갔다가 설명이 보인 뒤 원래 위치로 간다", () => {
  const view = pressed();
  view.show(900, 120); // 설명을 읽는 동안 쓰기 칸이 짧다
  view.restore.detailShown(null, CATCH, true);
  assert.deepEqual(view.tops(), [250, 120]);
  assert.equal(view.restore.hasPending(), true);
  view.state.write.max = 700; // 설명이 보여 늘어났다
  view.restore.descriptionShown(null, CATCH);
  assert.deepEqual(view.tops(), [250, 300]);
  assert.equal(view.restore.hasPending(), false);
});

test("되돌리기: 작성자 설명을 읽지 못하면 쓰기 칸은 갈 수 있는 가장 가까운 자리에서 끝난다", () => {
  const view = pressed();
  view.show(900, 120);
  view.restore.detailShown(null, CATCH, true);
  view.state.write.max = 180; // 실패 안내는 글칸보다 짧다
  view.restore.descriptionShown(null, CATCH);
  assert.deepEqual(view.tops(), [250, 180]);
  assert.equal(view.restore.hasPending(), false);
  // 설명 칸의 [다시 불러오기]로 나중에 읽어도 다시 옮기지 않는다
  view.state.write.max = 700;
  view.restore.descriptionShown(null, CATCH);
  assert.deepEqual(view.tops(), [250, 180]);
});

test("되돌리기: 작성자 설명 편집기가 없으면 첫 복원으로 끝낸다", () => {
  const view = pressed();
  view.show(900, 120);
  view.restore.detailShown(null, CATCH, false);
  assert.deepEqual(view.tops(), [250, 120]);
  assert.equal(view.restore.hasPending(), false);
});

test("되돌리기: 쓰기 칸이 처음부터 원래 위치에 닿았으면 설명을 기다리지 않는다", () => {
  const view = pressed();
  view.show(900, 700);
  view.restore.detailShown(null, CATCH, true);
  assert.equal(view.restore.hasPending(), false);
});

test("짧아진 내용: 원래 위치가 새 범위를 넘으면 갈 수 있는 끝에 놓인다", () => {
  const view = pressed();
  view.show(140, 60);
  view.restore.detailShown(null, CATCH, true);
  view.restore.descriptionShown(null, CATCH);
  assert.deepEqual(view.tops(), [140, 60]);
  const none = pressed();
  none.show(0, 0); // 스크롤할 것이 없어졌다
  none.restore.detailShown(null, CATCH, false);
  assert.deepEqual(none.tops(), [0, 0]);
});

test("읽지 못한 뒤: 위치를 기억했다가 본문의 [다시 불러오기]로 읽으면 되돌린다(반복 실패 포함)", () => {
  const view = pressed();
  // 읽지 못한 화면에는 두 칸이 없다. 본문의 [다시 불러오기]를 두 번 더 누른다.
  const second = view.restore.capture(null, CATCH);
  const third = view.restore.capture(null, CATCH);
  assert.ok(view.round < second && second < third);
  assert.equal(view.restore.hasPending(), true);
  view.show(900, 700);
  view.restore.detailShown(null, CATCH, false);
  assert.deepEqual(view.tops(), [250, 300]);
});

test("처음부터 읽지 못한 상세: 기억한 위치가 없어 맨 위에서 시작한다", () => {
  const view = screen();
  view.restore.capture(null, CATCH); // 두 칸이 보인 적이 없다
  assert.equal(view.restore.hasPending(), false);
  view.show(900, 700);
  view.restore.detailShown(null, CATCH, true);
  assert.deepEqual(view.tops(), [0, 0]);
});

test("사용자 조작: 첫 복원 뒤 쓰기 칸을 옮겼으면 늦은 설명이 되돌리지 않는다", () => {
  for (const moved of [0, 40, 118]) {
    const view = pressed();
    view.show(900, 120);
    view.restore.detailShown(null, CATCH, true);
    view.state.write.scrollTop = moved; // 휠·터치·스크롤 막대·키보드·초점 이동 어느 것이든 위치가 바뀐다
    view.state.write.max = 700;
    view.restore.descriptionShown(null, CATCH);
    assert.deepEqual(view.tops(), [250, moved], String(moved));
    assert.equal(view.restore.hasPending(), false);
  }
});

test("사용자 조작: 위치를 바꾸지 않은 조작(Tab으로 초점만 옮김)은 되돌리기를 막지 않는다", () => {
  const view = pressed();
  view.show(900, 120);
  view.restore.detailShown(null, CATCH, true);
  view.state.write.max = 700;
  view.restore.descriptionShown(null, CATCH);
  assert.deepEqual(view.tops(), [250, 300]);
});

test("사용자 조작: 첫 복원 뒤 옮긴 기록 칸은 설명이 보여도 건드리지 않는다", () => {
  const view = pressed();
  view.show(900, 120);
  view.restore.detailShown(null, CATCH, true);
  view.state.record.scrollTop = 600;
  view.state.write.max = 700;
  view.restore.descriptionShown(null, CATCH);
  assert.deepEqual(view.tops(), [600, 300]);
});

test("연속 재조회: 설명을 기다리는 중에 다시 눌러도 쓰기 칸은 맨 처음 위치를 이어 간다", () => {
  const view = pressed();
  view.show(900, 120);
  view.restore.detailShown(null, CATCH, true); // 쓰기 칸 120에서 설명을 기다리는 중
  view.state.record.scrollTop = 400; // 기록 칸은 사용자가 그 사이 옮겼다
  view.restore.capture(null, CATCH);
  view.hide();
  view.show(900, 700);
  view.restore.detailShown(null, CATCH, false);
  assert.deepEqual(view.tops(), [400, 300]);
});

test("연속 재조회: 설명을 기다리는 중에 쓰기 칸을 옮기고 다시 누르면 옮긴 위치를 기억한다", () => {
  const view = pressed();
  view.show(900, 120);
  view.restore.detailShown(null, CATCH, true);
  view.state.write.scrollTop = 30;
  view.restore.capture(null, CATCH);
  view.hide();
  view.show(900, 700);
  view.restore.detailShown(null, CATCH, false);
  assert.deepEqual(view.tops(), [250, 30]);
});

test("연속 재조회: 앞 회차의 결과는 새 회차의 기억을 지우지 못하고, 자기 회차만 버린다", () => {
  const view = pressed();
  const next = view.restore.capture(null, CATCH);
  view.restore.discard(view.round); // 앞서 누른 다시 읽기가 늦게 끝났다
  assert.equal(view.restore.hasPending(), true);
  view.restore.discard(next); // 확인창에서 머문 경우
  assert.equal(view.restore.hasPending(), false);
});

test("버리기: 상세를 닫거나 다른 Catch로 옮기면 이전 위치를 가져오지 않는다", () => {
  const closed = pressed();
  closed.restore.discard();
  closed.show(900, 700);
  closed.restore.detailShown(null, CATCH, true);
  assert.deepEqual(closed.tops(), [0, 0]);

  const other = pressed();
  other.show(900, 700);
  other.restore.detailShown(null, "catch-b", true); // 지우기 전에 다른 Catch가 먼저 보여도 쓰지 않는다
  assert.deepEqual(other.tops(), [0, 0]);
  assert.equal(other.restore.hasPending(), false);

  const retried = pressed();
  retried.restore.capture(null, "catch-b"); // 다른 Catch의 읽지 못한 화면에서 누른 [다시 불러오기]
  assert.equal(retried.restore.hasPending(), false);

  const late = pressed();
  late.show(900, 120);
  late.restore.detailShown(null, CATCH, true);
  late.state.write.max = 700;
  late.restore.descriptionShown(null, "catch-b");
  assert.deepEqual(late.tops(), [250, 120]);
  assert.equal(late.restore.hasPending(), false);
});

test("버리기: 다시 읽지 않고 머물러 두 칸이 그대로면 아무것도 옮기지 않는다", () => {
  const view = screen();
  view.show(900, 700);
  view.state.record.scrollTop = 250;
  view.state.write.scrollTop = 300;
  view.restore.capture(null, CATCH);
  view.state.write.scrollTop = 500; // 머문 뒤 사용자가 계속 읽는다
  view.restore.detailShown(null, CATCH, true);
  assert.deepEqual(view.tops(), [250, 500]);
});

test("배치: 한 줄 배치에서는 기억하지 않고, 기다리는 동안 한 줄 배치가 되면 되돌리지 않는다", () => {
  const narrow = screen();
  narrow.state.wide = false;
  narrow.show(900, 700);
  narrow.restore.capture(null, CATCH);
  assert.equal(narrow.restore.hasPending(), false);

  const changed = pressed();
  changed.state.wide = false;
  changed.show(900, 700);
  changed.restore.detailShown(null, CATCH, true);
  assert.deepEqual(changed.tops(), [0, 0]);
  assert.equal(changed.restore.hasPending(), false);
  changed.state.wide = true; // 다시 넓어져도 되살리지 않는다
  changed.restore.detailShown(null, CATCH, true);
  assert.deepEqual(changed.tops(), [0, 0]);

  const duringDescription = pressed();
  duringDescription.show(900, 120);
  duringDescription.restore.detailShown(null, CATCH, true);
  duringDescription.state.wide = false;
  duringDescription.state.write.max = 700;
  duringDescription.restore.descriptionShown(null, CATCH);
  assert.deepEqual(duringDescription.tops(), [250, 120]);
});

test("배치: 한 줄 배치에서 누른 다시 불러오기는 앞서 기억한 위치도 버린다", () => {
  const view = pressed();
  view.state.wide = false;
  view.restore.capture(null, CATCH);
  view.state.wide = true;
  view.show(900, 700);
  view.restore.detailShown(null, CATCH, false);
  assert.deepEqual(view.tops(), [0, 0]);
});

test("사용자 조작: 쓰기 칸을 움직였다가 첫 복원 위치로 돌아와도 늦은 설명이 되돌리지 않는다", () => {
  const view = pressed();
  view.show(900, 120);
  view.restore.detailShown(null, CATCH, true);
  view.state.write.scrollBy(0); // 첫 복원이 낸 스크롤 알림(위치는 복원한 그대로)
  view.state.write.scrollBy(-80); // 사용자가 위로 올렸다가
  view.state.write.scrollBy(80); // 첫 복원 위치(120)로 돌아왔다
  assert.equal(view.state.write.scrollTop, 120);
  view.state.write.max = 700;
  view.restore.descriptionShown(null, CATCH);
  assert.deepEqual(view.tops(), [250, 120]);
  assert.equal(view.state.write.listeners(), 0);
});

test("사용자 조작: 첫 복원이 낸 스크롤 알림은 사용자 조작으로 보지 않는다", () => {
  const view = pressed();
  view.show(900, 120);
  view.restore.detailShown(null, CATCH, true);
  view.state.write.scrollBy(0);
  view.state.write.scrollBy(0);
  view.state.write.max = 700;
  view.restore.descriptionShown(null, CATCH);
  assert.deepEqual(view.tops(), [250, 300]);
  assert.equal(view.state.write.listeners(), 0);
});

test("사용자 조작: 움직였다가 돌아온 뒤 이어서 다시 누르면 처음 위치가 아니라 지금 위치를 기억한다", () => {
  const view = pressed();
  view.show(900, 120);
  view.restore.detailShown(null, CATCH, true);
  view.state.write.scrollBy(-80);
  view.state.write.scrollBy(80);
  const old = view.state.write;
  view.restore.capture(null, CATCH);
  assert.equal(old.listeners(), 0);
  view.hide();
  view.show(900, 700);
  view.restore.detailShown(null, CATCH, false);
  assert.deepEqual(view.tops(), [250, 120]);
});

test("버리기: 설명을 기다리다 버리면 쓰기 칸을 더 지켜보지 않는다", () => {
  const view = pressed();
  view.show(900, 120);
  view.restore.detailShown(null, CATCH, true);
  assert.equal(view.state.write.listeners(), 1);
  view.restore.discard();
  assert.equal(view.state.write.listeners(), 0);
});
