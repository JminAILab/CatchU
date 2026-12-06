import { loadConnectedRepositories, type GitHubState, type RepositoryApi } from "./repository-api.ts";
import { connectionCheckView, registeredRows, type GitHubLoad, type RegisteredRow } from "./repository-status.ts";

/**
 * 「등록된 저장소」 목록 상태(#665).
 * - `loading`: 읽는 중. 다시 읽을 때는 앞 목록(`previous`)을 남겨 두어 행과 초점이 돌아갈 버튼이 사라지지 않게 한다.
 * - `checking`: 등록 목록이 연결 필요(403)를 알려 연동 상태를 한 번 다시 읽는 중.
 * - `failed`: 조회 실패. `github`가 있으면 재조회로 확인한 연결 해제·재인증 필요다(#153).
 */
export type RegisteredState =
  | { state: "loading"; previous: readonly RegisteredRow[] | null }
  | { state: "checking" }
  | { state: "ready"; rows: readonly RegisteredRow[] }
  | { state: "failed"; github?: Exclude<GitHubState, "CONNECTED"> };

export type RepositoryAreaSnapshot = { github: GitHubLoad; registered: RegisteredState };

/** 지금 보일 행. 다시 읽는 중이면 앞 목록이고, 읽지 못했거나 처음 읽는 중이면 null이다. */
export function shownRows(registered: RegisteredState): readonly RegisteredRow[] | null {
  if (registered.state === "ready") return registered.rows;
  return registered.state === "loading" ? registered.previous : null;
}

/**
 * 저장소 관리 영역의 연동 상태와 「등록된 저장소」 조회(#153·#665). 화면과 분리해 늦은 응답·취소·403 재조회를 한 곳에서 다룬다.
 * - 연동 상태 조회는 나중에 시작한 것만 반영한다(목록 403 뒤 재조회와 [다시 불러오기]가 서로 덮지 않는다).
 * - 목록은 나중에 시작한 조회만 반영한다. 등록 목록 403 `GITHUB_CONNECTION_REQUIRED`면 연동 상태를 한 번 다시 읽고(목록 재전송·자동 반복 없음),
 *   재조회 실패를 연결 해제로 추정하지 않는다. 연결 해제로 보이던 중에 등록 목록을 받으면 연동 상태를 한 번 다시 읽어 확인된 값만 반영한다.
 * - 시간에 따라 자동으로 다시 읽지 않는다.
 */
export function createRepositoryAreaStore(api: Pick<RepositoryApi, "githubState" | "repositories" | "analyses">) {
  let snapshot: RepositoryAreaSnapshot = { github: { state: "loading" }, registered: { state: "loading", previous: null } };
  const listeners = new Set<() => void>();
  let githubVersion = 0;
  let listVersion = 0;
  let githubAbort: AbortController | undefined;
  let listAbort: AbortController | undefined;
  const emit = (patch: Partial<RepositoryAreaSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  };

  /** 연동 상태를 읽는다. `restart`면 먼저 로딩으로 바꾼다([다시 불러오기]). 응답을 받은 뒤에만 표시를 바꾼다. */
  function loadGithub(restart = false): Promise<void> {
    const version = ++githubVersion;
    githubAbort?.abort();
    const abort = new AbortController();
    githubAbort = abort;
    if (restart) emit({ github: { state: "loading" } });
    return api.githubState(abort.signal).then((result) => {
      if (abort.signal.aborted || version !== githubVersion) return;
      emit({ github: result.kind === "success" ? { state: "ready", value: result.data } : { state: "failed" } });
    });
  }

  /** 「등록된 저장소」를 읽는다(처음, [상태 새로고침], 접수·거부 뒤, 등록 성공 뒤). */
  function loadList(): Promise<void> {
    const version = ++listVersion;
    listAbort?.abort();
    const abort = new AbortController();
    listAbort = abort;
    const current = () => version === listVersion;
    const before = snapshot.registered;
    emit({ registered: { state: "loading", previous: shownRows(before) } });
    let githubRun = -1;
    return loadConnectedRepositories(api, abort.signal, () => {
      if (!current()) return;
      githubRun = ++githubVersion;
      emit({ registered: { state: "checking" } });
    }).then(async (result) => {
      if (!current()) return;
      if (result.kind !== "connection") {
        // 이름을 합칠 등록 목록이나 상태 이력 중 하나라도 실패하면 부분 목록을 보이지 않는다.
        emit({ registered: result.kind === "ready" ? { state: "ready", rows: registeredRows(result.repositories, result.analyses) } : { state: "failed" } });
        const shown = snapshot.github;
        if ((result.kind === "ready" || result.listed) && shown.state === "ready" && shown.value !== "CONNECTED") {
          const run = ++githubVersion;
          const github = await api.githubState(abort.signal);
          if (current() && run === githubVersion) emit({ github: connectionCheckView(github).github });
        }
        return;
      }
      const view = connectionCheckView(result.github);
      // 이 재조회 뒤에 시작한 연동 상태 조회([다시 불러오기])가 있으면 그 결과를 덮지 않는다.
      emit(githubRun === githubVersion ? { github: view.github, registered: view.connected } : { registered: view.connected });
    });
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    loadGithub,
    loadList,
    /** 화면을 떠날 때: 진행 중 조회를 취소하고 늦은 응답을 버린다. StrictMode의 effect 정리·재실행에서 같은 객체로 다시 읽을 수 있다. */
    dispose() {
      githubVersion += 1;
      listVersion += 1;
      githubAbort?.abort();
      listAbort?.abort();
    },
  };
}

export type RepositoryAreaStore = ReturnType<typeof createRepositoryAreaStore>;
