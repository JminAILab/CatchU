/**
 * 홈 기능 미리보기의 재생 규칙(시안 2026-12-02의 홈 시연 규칙을 옮긴 순수 함수).
 * - 화면에 절반 이상 보이는 핵심 미리보기 가운데 가장 많이 보이는 하나만 스스로 움직인다. 나머지는 대표 정지 화면이다.
 * - 움직임 줄이기 설정에서는 스스로 움직이지 않고, 사람이 재생 단추를 누른 미리보기만 움직인다.
 * - 사람이 누른 일시정지는 [이어서 재생]을 누를 때까지 그대로다(화면 밖으로 나가도, 다른 미리보기를 재생해도 풀리지 않는다).
 */
export type PreviewMode = "play" | "paused" | "idle";
/** userPaused: 사람이 일시정지함. manual: 사람이 재생을 눌렀고 아직 화면 안에 있음. */
export type PreviewFlags = { userPaused: boolean; manual: boolean };
export type PreviewState = {
  flags: Record<string, PreviewFlags>;
  /** 지금 움직이는(또는 움직일 차례인) 미리보기. 구역 경계에서 대상이 자주 바뀌지 않게 기억한다. */
  active: string | null;
  modes: Record<string, PreviewMode>;
};

export function initialPreviewState(ids: readonly string[]): PreviewState {
  return {
    flags: Object.fromEntries(ids.map((id) => [id, { userPaused: false, manual: false }])),
    active: null,
    modes: Object.fromEntries(ids.map((id) => [id, "idle" as PreviewMode])),
  };
}

/** `visible`: 미리보기별 보이는 정도(0~1). 보이는 넓이 ÷ (미리보기 넓이와 화면 넓이 중 작은 쪽). */
export function syncPreviews(
  ids: readonly string[], state: PreviewState, visible: Readonly<Record<string, number>>, reducedMotion: boolean,
): PreviewState {
  const seen = (id: string) => visible[id] ?? 0;
  const flags: Record<string, PreviewFlags> = {};
  for (const id of ids) {
    const current = state.flags[id] ?? { userPaused: false, manual: false };
    flags[id] = { userPaused: current.userPaused, manual: seen(id) === 0 ? false : current.manual };
  }
  let best = ids.find((id) => flags[id].manual && seen(id) > 0) ?? null;
  if (best === null) {
    let top = 0;
    for (const id of ids) {
      const ratio = seen(id);
      if (ratio >= 0.5 && ratio > top) { top = ratio; best = id; }
    }
    const active = state.active;
    if (active !== null && best !== active && ids.includes(active) && seen(active) >= 0.5 && top - seen(active) < 0.2) best = active;
  }
  const modes: Record<string, PreviewMode> = {};
  for (const id of ids) {
    modes[id] = flags[id].userPaused ? "paused" : id === best && (flags[id].manual || !reducedMotion) ? "play" : "idle";
  }
  return { flags, active: best, modes };
}

/** 재생 단추를 눌렀을 때. 움직이는 중이면 일시정지하고, 아니면 이 미리보기만 사람이 재생한 것으로 둔다. */
export function togglePreview(
  ids: readonly string[], state: PreviewState, id: string, visible: Readonly<Record<string, number>>, reducedMotion: boolean,
): PreviewState {
  if (!ids.includes(id)) return state;
  const flags: Record<string, PreviewFlags> = {};
  const playing = state.modes[id] === "play";
  for (const other of ids) {
    const current = state.flags[other] ?? { userPaused: false, manual: false };
    if (other === id) flags[other] = playing ? { userPaused: true, manual: false } : { userPaused: false, manual: true };
    else flags[other] = playing ? current : { userPaused: current.userPaused, manual: false };
  }
  return syncPreviews(ids, { ...state, flags }, visible, reducedMotion);
}

export function previewButtonLabel(name: string, mode: PreviewMode): string {
  return `「${name}」 미리보기 ${mode === "play" ? "일시정지" : mode === "paused" ? "이어서 재생" : "재생"}`;
}
