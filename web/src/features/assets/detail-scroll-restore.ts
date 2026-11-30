/**
 * Catch 상세를 다시 읽은 뒤 기록 칸·쓰기 칸의 스크롤 위치를 되돌린다(#667).
 *
 * 다시 읽는 동안 상세가 비어 두 칸이 화면에서 사라졌다가 새로 만들어지므로 스크롤이 맨 위에서 시작한다.
 * 그래서 다시 읽기 전의 위치를 기억해 두고, 새 두 칸이 화면에 반영된 뒤에 되돌린다.
 *
 * - 두 번 맞춘다. 상세가 다시 보일 때 두 칸을 되돌리고(`detailShown`), 쓰기 칸은 작성자 설명이 늦게 채워져 뒤늦게 늘어나므로
 *   설명 읽기가 끝나 화면에 보일 때(`descriptionShown`) 한 번 더 맞춘다. 시간으로 기다리지 않는다.
 * - 읽지 못하면 위치를 그대로 기억한다. 본문의 [다시 불러오기]로 같은 Catch를 읽으면 그때 되돌린다.
 *   처음부터 읽지 못한 상세는 기억한 위치가 없어 맨 위에서 시작한다.
 * - 넘치는 값을 넣으면 브라우저가 갈 수 있는 가장 가까운 자리로 맞춘다. 다시 읽은 뒤 내용이 짧아진 경우가 이렇게 처리된다.
 * - 사용자가 옮긴 칸은 되돌리지 않는다. 첫 복원 때 실제로 놓인 위치를 적어 두고, 설명을 기다리는 동안 쓰기 칸의 스크롤 알림을 지켜본다.
 *   알림 때 위치가 적어 둔 값과 다르면 사용자가 옮긴 것으로 기억한다. 움직였다가 같은 자리로 돌아와도 옮긴 것으로 남는다.
 *   휠·터치·스크롤 막대·키보드와 초점 이동에 따른 스크롤이 모두 위치를 바꾸므로 입력 종류를 가리지 않는다.
 *   첫 복원이 낸 알림은 위치가 적어 둔 값 그대로라 사용자 조작으로 보지 않는다. 두 번째로 맞추기 전에 지켜보기를 끝내므로 그 이동도 잡히지 않는다.
 *   기다리는 동안 Tab으로 초점만 옮긴 것은 위치를 바꾸지 않아 영향을 주지 않는다.
 * - 두 칸 배치에서만 한다. 기억할 때와 되돌릴 때마다 배치를 확인하고, 한 줄 배치면 기억한 것을 버린다.
 * - Catch와 다시 읽기 회차를 함께 적는다. 앞서 누른 다시 읽기의 결과가 새 다시 읽기의 기억을 지우지 못한다.
 *
 * 초점은 건드리지 않는다. 초점 복귀는 `assets-connected.tsx`의 `returnFocusAfterReload`가 따로 한다(#650·#666).
 */

/** 스크롤 위치를 읽고 쓸 칸. 화면에서는 두 칸의 `section` 요소다. */
export type ScrollColumn = {
  scrollTop: number;
  addEventListener(type: "scroll", listener: () => void, options?: { passive?: boolean }): void;
  removeEventListener(type: "scroll", listener: () => void): void;
};
export type DetailColumns = { record: ScrollColumn | null; write: ScrollColumn | null };
export type DetailScrollDeps<Root> = {
  /** 지금 화면의 두 칸. 상세를 읽는 중이거나 읽지 못해 두 칸이 없으면 둘 다 null이다. */
  columns: (root: Root) => DetailColumns;
  /** 두 칸이 따로 스크롤하는 넓은 배치인지. */
  isWide: () => boolean;
};

type Pending = {
  catchId: string;
  round: number;
  targets: { record: number; write: number };
  /** `waiting`: 상세가 다시 보이기를 기다린다. `description`: 두 칸을 되돌렸고 작성자 설명이 보이기를 기다린다. */
  stage: "waiting" | "description";
  /** 다시 읽기 전의 쓰기 칸. 같은 요소가 그대로 있으면 상세가 다시 그려진 것이 아니다. */
  before: ScrollColumn | null;
  /** 첫 복원 뒤의 쓰기 칸과 그때 실제로 놓인 위치, 그 뒤 사용자가 옮긴 적이 있는지, 지켜보기를 끝내는 함수. */
  restored: { column: ScrollColumn; top: number; moved: boolean; stopWatching: () => void } | null;
};

/** 브라우저가 소수 위치로 맞춘 것을 사용자 조작으로 보지 않으려는 여유. */
const SAME_POSITION_PX = 1;
const samePosition = (a: number, b: number) => Math.abs(a - b) <= SAME_POSITION_PX;

export function createDetailScrollRestore<Root>(deps: DetailScrollDeps<Root>) {
  let round = 0;
  let pending: Pending | null = null;

  /** 기억을 버리고 쓰기 칸 지켜보기를 끝낸다. */
  function clear(): void {
    pending?.restored?.stopWatching();
    pending = null;
  }

  /**
   * 첫 복원 뒤 쓰기 칸을 사용자가 옮기는지 지켜본다. 스크롤 알림 때 위치가 첫 복원 위치와 다르면 옮긴 것으로 남긴다.
   * 스크롤 알림은 한 박자 늦게 오므로, 알림 없이 위치만 달라져 있는 경우는 `untouched`가 지금 위치로 한 번 더 본다.
   */
  function watch(column: ScrollColumn, top: number): NonNullable<Pending["restored"]> {
    const restored = { column, top, moved: false, stopWatching: () => column.removeEventListener("scroll", onScroll) };
    function onScroll() { if (!samePosition(column.scrollTop, top)) restored.moved = true; }
    column.addEventListener("scroll", onScroll, { passive: true });
    return restored;
  }
  /** 첫 복원 뒤 사용자가 쓰기 칸을 옮긴 적이 없는지. */
  const untouched = (restored: NonNullable<Pending["restored"]>, current: ScrollColumn) =>
    restored.column === current && !restored.moved && samePosition(current.scrollTop, restored.top);

  /** 쓰기 칸의 두 번째 맞춤이 아직 남아 있고 사용자가 그 칸을 옮기지 않았는지. */
  function writeStillOwed(current: ScrollColumn, catchId: string): boolean {
    return pending !== null && pending.catchId === catchId && pending.stage === "description"
      && pending.restored !== null && untouched(pending.restored, current);
  }

  /**
   * 다시 불러오기를 누른 순간의 위치를 기억하고 이번 회차 번호를 돌려준다.
   * 두 칸이 없으면(읽지 못한 화면의 [다시 불러오기]) 같은 Catch에서 앞서 기억한 위치를 이번 회차로 넘긴다.
   */
  function capture(root: Root, catchId: string): number {
    const current = ++round;
    if (!deps.isWide()) { clear(); return current; }
    const { record, write } = deps.columns(root);
    if (!record || !write) {
      if (pending?.catchId === catchId && pending.stage === "waiting") pending = { ...pending, round: current };
      else clear();
      return current;
    }
    // 이어서 다시 누른 경우: 쓰기 칸이 아직 설명을 기다려 덜 내려와 있으면 지금 값이 아니라 처음 기억한 값을 이어 간다.
    const writeTop = writeStillOwed(write, catchId) ? pending!.targets.write : write.scrollTop;
    clear();
    pending = { catchId, round: current, targets: { record: record.scrollTop, write: writeTop }, stage: "waiting", before: write, restored: null };
    return current;
  }

  /**
   * 상세가 화면에 반영된 뒤 부른다. 기억한 위치가 있으면 두 칸을 되돌린다.
   * 작성자 설명 편집기가 없거나 쓰기 칸이 이미 그 자리에 닿았으면 여기서 끝낸다.
   */
  function detailShown(root: Root, catchId: string, expectDescription: boolean): void {
    if (!pending || pending.stage !== "waiting") return;
    if (pending.catchId !== catchId || !deps.isWide()) { clear(); return; }
    const { record, write } = deps.columns(root);
    // 두 칸이 아직 없거나, 다시 읽기 전의 칸이 그대로면(다시 읽지 않고 머문 경우) 되돌릴 것이 없다.
    if (!record || !write || write === pending.before) return;
    record.scrollTop = pending.targets.record;
    write.scrollTop = pending.targets.write;
    const top = write.scrollTop;
    if (!expectDescription || samePosition(top, pending.targets.write)) { clear(); return; }
    pending = { ...pending, stage: "description", restored: watch(write, top) };
  }

  /**
   * 작성자 설명 읽기가 끝나(성공·실패) 화면에 반영된 뒤 부른다. 쓰기 칸을 한 번 더 맞추고 기억을 버린다.
   * 그 사이 사용자가 쓰기 칸을 옮겼으면 맞추지 않는다.
   */
  function descriptionShown(root: Root, catchId: string): void {
    if (!pending || pending.stage !== "description") return;
    const { catchId: owner, targets, restored } = pending;
    clear(); // 지켜보기를 먼저 끝내 아래의 맞춤이 사용자 조작으로 잡히지 않게 한다
    if (owner !== catchId || !deps.isWide() || !restored) return;
    const { write } = deps.columns(root);
    if (!write || !untouched(restored, write)) return;
    write.scrollTop = targets.write;
  }

  /**
   * 기억한 위치를 버린다. 회차를 주면 그 회차의 기억일 때만 버린다(앞서 누른 다시 읽기가 새 기억을 지우지 않게).
   * 상세를 닫거나 다른 Catch로 옮기거나 한 줄 배치로 바뀌면 회차 없이 부른다.
   */
  function discard(onlyRound?: number): void {
    if (onlyRound === undefined || pending?.round === onlyRound) clear();
  }

  return { capture, detailShown, descriptionShown, discard, hasPending: () => pending !== null };
}
export type DetailScrollRestore<Root> = ReturnType<typeof createDetailScrollRestore<Root>>;
