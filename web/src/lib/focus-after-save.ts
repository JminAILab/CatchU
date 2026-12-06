import { useCallback, useEffect, useRef } from "react";

/**
 * 저장 뒤 초점 지키기(텍스트 자료·JD 편집).
 *
 * 저장하는 동안 화면은 입력 칸과 단추를 잠근다(`disabled`). 초점이 있던 요소가 잠기면 브라우저가 초점을 문서(body)로 빼고,
 * 잠금이 풀려도 돌려주지 않는다. 그래서 키보드·화면 낭독기 사용자는 저장할 때마다 머리글부터 다시 내려와야 했다.
 * 여기서는 저장을 누른 순간 초점이 있던 요소를 기억했다가, 저장이 끝나고 초점이 여전히 갈 곳을 잃은 채일 때만 그 요소로 돌려준다.
 */

/** 초점을 받을 수 있는 화면 요소에서 이 파일이 쓰는 부분. 시험은 같은 모양의 대역을 넘긴다. */
export type FocusHolder = {
  isConnected: boolean;
  disabled?: boolean;
  focus: (options?: { preventScroll?: boolean }) => void;
};
type FocusDocument = { activeElement: unknown; body: unknown };
type ActiveLike = { isConnected?: boolean; contains?: (other: never) => boolean };

/** 저장을 누른 순간 초점이 있던 요소. 초점이 문서에 있으면(돌려줄 곳이 없으면) null이다. */
export function focusHolderOf(doc: FocusDocument): FocusHolder | null {
  const active = doc.activeElement as FocusHolder | null;
  if (!active || active === doc.body || typeof active.focus !== "function") return null;
  return active;
}

/**
 * 저장이 끝난 뒤 기억한 요소로 초점을 돌려준다. 돌려줬으면 그 요소를, 아니면 null을 돌려준다.
 *
 * 돌려주지 않는 경우:
 * - 기다리는 동안 사용자가 다른 조작 요소로 초점을 옮겼다(`moved`, 또는 초점이 지금 다른 요소에 있다). 옮긴 초점을 빼앗지 않는다.
 *   옮겨 간 단추가 스스로 잠겨 초점이 다시 문서로 빠진 경우([목록 새로고침])도 옮긴 것으로 남는다.
 * - 기억한 요소가 화면에서 사라졌거나(화면을 떠남·편집기를 닫음) 아직 잠겨 있다.
 *
 * 초점이 문서에 있거나 기억한 요소를 감싼 구역에 있으면 잃은 것으로 본다. 잠긴 단추나 글자 같은 빈 곳을 누르면
 * 브라우저가 초점을 문서나 감싼 구역(탭 패널)에 두는데, 이것은 다른 요소로 옮긴 것이 아니다.
 * 화면은 스크롤하지 않는다. 기다리는 동안 사용자가 움직인 화면을 되돌리지 않으려는 것이다.
 */
export function returnFocusAfterSave(held: FocusHolder | null, doc: FocusDocument, moved = false): FocusHolder | null {
  if (!held || moved || !held.isConnected || held.disabled) return null;
  const active = doc.activeElement as ActiveLike | null;
  const lost = active === null || active === doc.body || active.isConnected === false
    || (active !== held && active.contains?.(held as never) === true);
  if (!lost) return null;
  held.focus({ preventScroll: true });
  return held;
}

/**
 * 기다리는 동안 초점을 받은 요소가 「다른 조작 요소」인지. 기억한 요소 자신과, 그것을 감싼 구역(빈 곳을 눌렀을 때 초점을 받는 탭 패널)은 아니다.
 */
export function isFocusMovedAway(held: FocusHolder | null, target: unknown): boolean {
  if (!held || !target || target === held) return false;
  return (target as ActiveLike).contains?.(held as never) !== true;
}

/**
 * `saving`이 켜졌다 꺼지는 한 번의 저장에 대해 초점을 지킨다. 돌려주는 함수는 저장을 요청하기 직전(폼 제출 때) 부른다.
 * 삭제처럼 저장이 아닌 잠금에는 관여하지 않는다. 화면이 사라지면(편집기 닫기·다른 화면으로 이동) 아무것도 하지 않는다.
 */
export function useFocusAfterSave(saving: boolean): () => void {
  const held = useRef<FocusHolder | null>(null);
  const moved = useRef(false);
  const wasSaving = useRef(false);

  useEffect(() => {
    if (saving) {
      wasSaving.current = true;
      moved.current = false;
      const mark = (event: FocusEvent) => { if (isFocusMovedAway(held.current, event.target)) moved.current = true; };
      document.addEventListener("focusin", mark, true);
      return () => document.removeEventListener("focusin", mark, true);
    }
    if (!wasSaving.current) return;
    wasSaving.current = false;
    returnFocusAfterSave(held.current, document, moved.current);
    held.current = null;
  }, [saving]);

  return useCallback(() => { held.current = focusHolderOf(document); }, []);
}
