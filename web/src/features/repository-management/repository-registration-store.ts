import type { RepositoryApi } from "./repository-api.ts";

export type RegistrationState = { url: string; phase: "editing" | "registering" | "registered"; message: string | null; failed: boolean };
export const REGISTRATION_ERRORS: Record<string, string> = {
  REPOSITORY_URL_INVALID: "https://github.com/소유자/저장소 형식의 저장소 루트 주소를 입력해 주세요.",
  REPOSITORY_PRIVATE: "비공개이거나 없는 저장소라 확인할 수 없습니다. 공개 저장소 주소인지 확인해 주세요.",
  REPOSITORY_UNSUPPORTED: "이 저장소는 현재 지원 조건에 맞지 않아 등록할 수 없습니다.",
  REPOSITORY_UNVERIFIED: "GitHub에서 저장소를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.",
  GITHUB_CONNECTION_REQUIRED: "GitHub 연결을 다시 확인한 뒤 등록해 주세요.",
};
/** 등록 성공 안내(#665). 등록만으로 분석하지 않으며, 분석은 「등록된 저장소」에서 고지를 확인하고 동의해야 요청된다. */
export const REGISTERED_MESSAGE = "저장소를 등록했습니다. 등록만으로는 분석을 시작하지 않습니다. 「등록된 저장소」에서 분석 안내를 확인하고 동의해야 분석을 요청할 수 있습니다.";

/**
 * 「URL로 추가」의 주소 등록(#424·#665). 주소 초안은 같은 회원·내 자산 화면 수명에 묶여 탭을 오가도 남고, 화면을 떠나면(dispose) 버린다.
 * `onRegistered`는 등록에 성공했을 때 한 번 부른다(등록 목록·저장소 이름 다시 읽기). 분석 요청은 만들지 않는다.
 */
export function createRepositoryRegistrationStore(
  register: RepositoryApi["register"], onRegistered: (repositoryId: string, signal: AbortSignal) => void | Promise<void>,
) {
  let state: RegistrationState = { url: "", phase: "editing", message: null, failed: false };
  let version = 0;
  let abort: AbortController | undefined;
  const listeners = new Set<() => void>();
  const emit = (patch: Partial<RegistrationState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    change(url: string) { if (state.phase !== "registering") emit({ url, phase: "editing", message: null, failed: false }); },
    async submit() {
      if (state.phase === "registering" || !state.url.trim()) return;
      const current = ++version;
      abort = new AbortController();
      emit({ phase: "registering", message: null, failed: false });
      try {
        const result = await register(state.url.trim(), abort.signal);
        if (current !== version) return;
        if (result.kind !== "success") {
          emit({ phase: "editing", failed: true, message: result.kind === "api-error" ? REGISTRATION_ERRORS[result.code] ?? "저장소를 등록하지 못했습니다. 잠시 후 다시 확인해 주세요." : "등록 결과를 확인하지 못했습니다. 같은 주소로 다시 등록하면 기존 등록을 확인합니다." });
          return;
        }
        await onRegistered(result.data.repositoryId, abort.signal);
        if (current !== version) return;
        emit({ phase: "registered", message: REGISTERED_MESSAGE, failed: false });
      } catch {
        if (current === version) emit({ phase: "editing", failed: true, message: "등록 결과를 확인하지 못했습니다. 같은 주소로 다시 확인해 주세요." });
      }
    },
    /** 진행 중인 등록을 취소한다(연동이 끊겼을 때). 주소 초안은 남기고, 늦은 응답은 버린다. */
    cancel() { ++version; abort?.abort(); if (state.phase === "registering") emit({ phase: "editing", message: null }); },
    dispose() { ++version; abort?.abort(); emit({ url: "", phase: "editing", message: null, failed: false }); listeners.clear(); },
  };
}
export type RepositoryRegistrationStore = ReturnType<typeof createRepositoryRegistrationStore>;
