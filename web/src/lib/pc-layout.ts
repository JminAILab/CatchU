import { useSyncExternalStore } from "react";

/**
 * PC 배치(760px 이상)인지 알려 준다. 화면별 CSS의 `@media (min-width: 760px)`와 같은 기준이다.
 *
 * CSS만으로 단추 자리를 바꾸면 화면에 보이는 순서와 Tab·화면 낭독기가 읽는 순서가 어긋난다.
 * 폭에 따라 단추 순서가 달라지는 화면은 이 값으로 마크업 순서 자체를 바꾼다.
 * 서버에서 그릴 때와 첫 그리기에는 좁은 화면으로 본다(좁은 화면 마크업이 기본이다).
 */
export const PC_LAYOUT_QUERY = "(min-width: 760px)";

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(PC_LAYOUT_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function usePcLayout(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PC_LAYOUT_QUERY).matches, () => false);
}
