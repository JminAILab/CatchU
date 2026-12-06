/**
 * 로그인 후 홈(PC)에서 쓰는 선 아이콘. 시안(docs/design/2026-12-02-mobile-proposal)의 아이콘 묶음에서 홈이 쓰는 것만 옮겼다.
 * 모두 장식이라 aria-hidden이다. 뜻은 옆의 글자로 전한다.
 */
const ICONS = {
  "user-circle": { viewBox: "0 0 24 24", paths: ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0","M9 10a3 3 0 1 0 6 0a3 3 0 1 0 -6 0","M6.168 18.849a4 4 0 0 1 3.832 -2.849h4a4 4 0 0 1 3.834 2.855"] },
  "circle-check": { viewBox: "0 0 24 24", paths: ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0","M9 12l2 2l4 -4"] },
  "plug-connected": { viewBox: "0 0 24 24", paths: ["M7 12l5 5l-1.5 1.5a3.536 3.536 0 1 1 -5 -5l1.5 -1.5","M17 12l-5 -5l1.5 -1.5a3.536 3.536 0 1 1 5 5l-1.5 1.5","M3 21l2.5 -2.5","M18.5 5.5l2.5 -2.5","M10 11l-2 2","M13 14l-2 2"] },
  "folder": { viewBox: "0 0 24 24", paths: ["M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2"] },
  "notes": { viewBox: "0 0 24 24", paths: ["M5 5a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -14","M9 7l6 0","M9 11l6 0","M9 15l4 0"] },
  "eye": { viewBox: "0 0 24 24", paths: ["M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0","M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6"] },
  "player-pause": { viewBox: "0 0 24 24", paths: ["M6 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12","M14 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12"] },
  "world": { viewBox: "0 0 24 24", paths: ["M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0","M3.6 9h16.8","M3.6 15h16.8","M11.5 3a17 17 0 0 0 0 18","M12.5 3a17 17 0 0 1 0 18"] },
  "lock": { viewBox: "0 0 24 24", paths: ["M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6","M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0","M8 11v-4a4 4 0 1 1 8 0v4"] },
  "alert-triangle": { viewBox: "0 0 24 24", paths: ["M12 9v4","M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0","M12 16h.01"] },
  "pointer": { viewBox: "0 0 24 24", paths: ["M7.904 17.563a1.2 1.2 0 0 0 2.228 .308l2.09 -3.093l4.907 4.907a1.067 1.067 0 0 0 1.509 0l1.047 -1.047a1.067 1.067 0 0 0 0 -1.509l-4.907 -4.907l3.113 -2.09a1.2 1.2 0 0 0 -.309 -2.228l-13.582 -3.904l3.904 13.563"] },
  "file-text": { viewBox: "0 0 24 24", paths: ["M14 3v4a1 1 0 0 0 1 1h4","M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2","M9 9l1 0","M9 13l6 0","M9 17l6 0"] },
  "player-play": { viewBox: "0 0 24 24", paths: ["M7 4v16l13 -8l-13 -8"] },
  "upload": { viewBox: "0 0 24 24", paths: ["M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2","M7 9l5 -5l5 5","M12 4l0 12"] },
  "file-type-pdf": { viewBox: "0 0 24 24", paths: ["M14 3v4a1 1 0 0 0 1 1h4","M5 12v-7a2 2 0 0 1 2 -2h7l5 5v4","M5 18h1.5a1.5 1.5 0 0 0 0 -3h-1.5v6","M17 18h2","M20 15h-3v6","M11 15v6h1a2 2 0 0 0 2 -2v-2a2 2 0 0 0 -2 -2h-1"] },
  "external-link": { viewBox: "0 0 24 24", paths: ["M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6","M11 13l9 -9","M15 4h5v5"] },
  "send": { viewBox: "0 0 24 24", paths: ["M10 14l11 -11","M21 3l-6.5 18a.55 .55 0 0 1 -1 0l-3.5 -7l-7 -3.5a.55 .55 0 0 1 0 -1l18 -6.5"] },
  "check": { viewBox: "0 0 24 24", paths: ["M5 12l5 5l10 -10"] },
  "arrow-right": { viewBox: "0 0 24 24", paths: ["M5 12l14 0","M13 18l6 -6","M13 6l6 6"] },
  "grip": { viewBox: "0 0 14 20", paths: [], dots: [[4,4,1.6],[10,4,1.6],[4,10,1.6],[10,10,1.6],[4,16,1.6],[10,16,1.6]] },
  "copy": { viewBox: "0 0 24 24", paths: ["M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666","M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1"] },
  "list-numbers": { viewBox: "0 0 24 24", paths: ["M11 6h9","M11 12h9","M12 18h8","M4 16a2 2 0 1 1 4 0c0 .591 -.5 1 -1 1.5l-3 2.5h4","M6 10v-6l-2 2"] },
  "chevron-down": { viewBox: "0 0 24 24", paths: ["M6 9l6 6l6 -6"] },
  "link-off": { viewBox: "0 0 24 24", paths: ["M9 15l3 -3m2 -2l1 -1","M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464","M3 3l18 18","M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463"] },
  "alert": { viewBox: "0 0 24 24", paths: ["M12 9v4","M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0","M12 16h.01"] },
  "refresh": { viewBox: "0 0 24 24", paths: ["M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4","M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4"] },
} as const satisfies Record<string, { viewBox: string; paths: readonly string[]; dots?: readonly (readonly number[])[] }>;

export type HomeIconName = keyof typeof ICONS;

export function Ico({ name, className }: { name: HomeIconName; className?: string }) {
  const icon: { viewBox: string; paths: readonly string[]; dots?: readonly (readonly number[])[] } = ICONS[name];
  return (
    <svg className={className ? `ico ${className}` : "ico"} viewBox={icon.viewBox} aria-hidden="true" focusable="false">
      {icon.paths.map((d) => <path key={d} d={d} />)}
      {icon.dots?.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />)}
    </svg>
  );
}
