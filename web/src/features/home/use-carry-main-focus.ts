"use client";
import { useEffect, useLayoutEffect, useRef } from "react";

const MAIN = "data-home-main";

/**
 * 759↔760px를 넘으면 홈이 좁은 화면과 PC 화면을 바꿔 그려, 초점이 있던 단추가 사라지고 초점이 문서로 빠진다.
 * 주 단추와 [다시 불러오기](`data-home-main`)에 초점이 있었다면 새 화면의 같은 단추로 이어 준다.
 * 사람이 초점을 떼거나 다른 곳으로 옮겼으면 아무것도 하지 않는다.
 */
export function useCarryMainFocus(pc: boolean): void {
  const key = useRef<string | null>(null);
  const left = useRef<string | null>(null);
  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target instanceof Element ? event.target.closest(`[${MAIN}]`) : null;
      key.current = target?.getAttribute(MAIN) ?? null;
    };
    // 초점이 떠나면 지운다. 다만 화면이 바뀌어 단추가 사라진 때는 같은 그리기 안에서 아래 useLayoutEffect가 먼저 읽도록,
    // 떠난 표시를 이번 실행이 끝날 때까지만 남겨 둔다(사람이 초점을 뗀 경우에는 바로 사라진다).
    const onFocusOut = () => {
      left.current = key.current;
      key.current = null;
      queueMicrotask(() => { left.current = null; });
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);
  useLayoutEffect(() => {
    const carried = key.current ?? left.current;
    if (carried === null || document.activeElement !== document.body) return;
    const host = document.querySelector<HTMLElement>(`[${MAIN}="${carried}"]`);
    const target = host?.matches("a, button") ? host : host?.querySelector<HTMLElement>("a, button");
    target?.focus();
  }, [pc]);
}
