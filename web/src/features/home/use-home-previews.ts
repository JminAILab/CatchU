"use client";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { initialPreviewState, syncPreviews, togglePreview, type PreviewMode } from "./home-preview-playback";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const area = (rect: { width: number; height: number } | null) => (rect ? rect.width * rect.height : 0);

/**
 * 핵심 미리보기(`ids`)가 화면에 얼마나 보이는지 재서 재생 상태를 정한다. 규칙은 `home-preview-playback.ts`.
 * 탭이 가려지면 움직임을 멈춘다(`root`에 `hd-hold`를 붙인다).
 */
export function useHomePreviews(root: RefObject<HTMLElement | null>, ids: readonly string[]): {
  modes: Record<string, PreviewMode>;
  toggle: (id: string) => void;
} {
  const [state, setState] = useState(() => initialPreviewState(ids));
  const visible = useRef<Record<string, number>>({});
  const reduced = useRef(false);

  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const media = window.matchMedia(REDUCED_MOTION);
    reduced.current = media.matches;
    const sync = () => setState((current) => syncPreviews(ids, current, visible.current, reduced.current));
    const onMotion = () => { reduced.current = media.matches; sync(); };
    const onVisibility = () => host.classList.toggle("hd-hold", document.hidden);
    media.addEventListener("change", onMotion);
    document.addEventListener("visibilitychange", onVisibility);
    let observer: IntersectionObserver | null = null;
    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          const full = Math.min(area(entry.boundingClientRect), area(entry.rootBounds)) || 1;
          visible.current[entry.target.id] = entry.isIntersecting
            ? Math.max(Math.min(area(entry.intersectionRect) / full, 1), 0.001) : 0;
        }
        sync();
      }, { threshold: Array.from({ length: 21 }, (_, index) => index / 20) });
      for (const id of ids) {
        const figure = host.querySelector(`#${CSS.escape(id)}`);
        if (figure) observer.observe(figure);
      }
    }
    return () => {
      observer?.disconnect();
      media.removeEventListener("change", onMotion);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [root, ids]);

  const toggle = useCallback((id: string) => {
    setState((current) => togglePreview(ids, current, id, visible.current, reduced.current));
  }, [ids]);
  return { modes: state.modes, toggle };
}
