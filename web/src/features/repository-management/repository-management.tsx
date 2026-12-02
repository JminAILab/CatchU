"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { ModalReauthNotice } from "@/components/auth/modal-reauth-notice";
import { TabStrip } from "@/components/tab-strip/tab-strip";
import { createAnalysisRequestApi, type AnalysisRequestApi } from "@/features/analysis-request/analysis-request-api";
import { AnalysisRequestDialogBody } from "@/features/analysis-request/analysis-request-section";
import { createAnalysisRequestStore, type RequestSnapshot } from "@/features/analysis-request/analysis-request-store";
import type { RepositoryManagementBindings } from "@/features/assets/assets-connected";
import { api as client } from "@/lib/api";
import { routes } from "@/lib/routes";
import { unsavedChanges } from "@/lib/unsaved-changes";
import type { RepositoryApi } from "./repository-api";
import { createRepositoryAreaStore, shownRows } from "./repository-area-store";
import { dialogTarget, dialogView, focusAfterClose, shouldSelectTarget, type DialogOpener, type DialogTarget, type FocusTarget } from "./repository-dialog";
import { AddRepositoryPanel, RegisteredRepositoriesPanel } from "./repository-panels";
import { createRepositoryRegistrationStore } from "./repository-registration-store";
import {
  repositoryDisplayName, requestConnectionNotice, rowName, searchRows, shownPage, showsPendingRequestEntry, type GitHubLoad,
} from "./repository-status";
import styles from "./repository-management.module.css";

type Props = {
  api: RepositoryApi;
  /** B(#172)가 주는 콜백. 동의 모달을 열 때 onOpen, 실제로 닫을 때 onClosed, 「Catch 보기」는 onShowRepository, URL 등록 성공은 onRepositoryRegistered. */
  bindings: RepositoryManagementBindings;
  /**
   * 분석 고지 조회·첫 분석 요청 API(#154). 생략하면 #106의 api.member로 만든 제품 호출을 쓴다.
   * 미리보기·시험은 합성 호출을 넘긴다. 처음 렌더에서 받은 값을 계속 쓴다.
   */
  requestApi?: AnalysisRequestApi;
};

type TabId = "registered" | "add";
const TABS = [{ id: "registered", label: "등록된 저장소" }, { id: "add", label: "URL로 추가" }] as const;
const DIALOG_TITLE: Record<DialogTarget["kind"], string> = { request: "분석 요청", retry: "다시 분석 요청", confirm: "보낸 분석 요청 확인" };
/** B의 내 Catch 목록 제목(assets-view.tsx). 「Catch 보기」 뒤 그 목록으로 초점을 옮긴다. */
const CATCH_LIST_TITLE_ID = "catch-list-title";

/** 모달을 닫거나 쪽을 옮긴 뒤 초점을 둘 곳. */
type AreaFocus = FocusTarget | { kind: "current-page" };

/** 제품 화면의 분석 고지·요청 호출. 모듈 단위로 한 번 만든다(회원 토큰·기준 주소는 api.member가 맡는다). */
const memberRequestApi = createAnalysisRequestApi(client.member);

/** 분석 가능 목록에서 찾은 이름. 등록된 저장소 목록에 없을 때만 쓴다. */
function requestName(repositories: RequestSnapshot["repositories"], repositoryId: string): string {
  const found = repositories.state === "ready" ? repositories.value.find((item) => item.repositoryId === repositoryId) : undefined;
  return found ? repositoryDisplayName(found) : `저장소 ${repositoryId}`;
}

/** 초점을 둘 요소. 행의 버튼은 `data-repository-id`·`data-control`로 찾는다(저장소 ID를 선택자에 넣지 않는다). */
function focusElement(root: HTMLElement | null, target: AreaFocus, listTitleId: string, headerEntry: HTMLElement | null): HTMLElement | null {
  if (!root) return null;
  switch (target.kind) {
    case "row": {
      const row = [...root.querySelectorAll<HTMLElement>("[data-repository-id]")].find((item) => item.dataset.repositoryId === target.repositoryId);
      return row?.querySelector<HTMLElement>(`[data-control="${target.control}"]`) ?? null;
    }
    case "list-title": return root.querySelector<HTMLElement>(`[id="${listTitleId}"]`);
    case "header-entry": return headerEntry;
    case "active-tab": return root.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    case "current-page": return root.querySelector<HTMLElement>('[data-page][aria-current="page"]');
  }
}

/**
 * 내 자산의 Catch 목록 위쪽에 두는 「저장소 관리」(D, #153·#665). 페이지 안 두 탭에서 등록 목록 조회와 주소 등록을 하고,
 * 분석 고지·동의·요청은 행에서 여는 동의 모달에서 한다. 조회 실패를 0건으로, 실행 불명·반영 실패·복구를 분석 실패로 바꿔 보이지 않는다.
 * 새 분석·재요청은 자동으로 보내지 않고, 상태는 시간에 따라 자동으로 다시 읽지 않는다.
 */
export function RepositoryManagement({ api, bindings, requestApi }: Props) {
  const titleId = useId();
  const [area] = useState(() => createRepositoryAreaStore(api));
  const { github, registered } = useSyncExternalStore(area.subscribe, area.getSnapshot, area.getSnapshot);
  const [tab, setTab] = useState<TabId>("registered");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<DialogTarget | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ target: AreaFocus; seq: number } | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headerEntryRef = useRef<HTMLButtonElement>(null);
  const pressStartedOnBackdrop = useRef(false);
  const focusSeq = useRef(0);
  /** 모달을 닫으며 초점을 돌려준 요소. 목록을 다 읽은 뒤 다시 맞출 때 사용자가 초점을 옮기지 않았는지 본다. */
  const returnedTo = useRef<Element | null>(null);
  /** 모달을 닫을 때 목록을 다시 읽는 중이었으면, 다 읽은 뒤 초점을 다시 맞추는 구독. */
  const followReload = useRef<(() => void) | null>(null);
  const listTitleId = `${titleId}-list`;

  // #154 요청 상태. 모달을 닫아도, 탭을 바꿔도 버리지 않아 응답 불명으로 붙잡은 키·본문이 다시 열었을 때도 남는다.
  // 이 컴포넌트가 내려가면(회원 변경·화면 이동) 버린다.
  const [requestStore] = useState(() => createAnalysisRequestStore({
    repositories: (signal) => api.analyzableRepositories(signal),
    requests: requestApi ?? memberRequestApi,
  }));
  // 주소 등록 상태. 등록 성공 알림은 아래 효과가 그때의 B 콜백으로 받는다(처음 렌더의 콜백을 붙잡아 두지 않는다).
  const [registration] = useState(() => {
    const listeners = new Set<(repositoryId: string) => void>();
    const store = createRepositoryRegistrationStore(api.register, (repositoryId) => { listeners.forEach((listener) => listener(repositoryId)); });
    return {
      store,
      onRegistered(listener: (repositoryId: string) => void) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
      },
    };
  });
  const registrationStore = registration.store;
  const request = useSyncExternalStore(requestStore.subscribe, requestStore.getSnapshot, requestStore.getSnapshot);

  // 등록에 성공하면 「등록된 저장소」와 내 Catch 저장소 선택의 목록·이름만 다시 읽는다. onClosed는 부르지 않아
  // 내 Catch의 걸러 보기·더 보기 목록·열린 상세가 그대로다. 분석 요청·고지 읽기는 하지 않는다(#665).
  useEffect(() => registration.onRegistered((repositoryId) => {
    void area.loadList();
    bindings.onRepositoryRegistered?.(repositoryId);
  }), [registration, area, bindings]);

  useEffect(() => {
    void area.loadGithub();
    void area.loadList();
    return () => area.dispose();
  }, [area]);
  useEffect(() => () => requestStore.dispose(), [requestStore]);
  useEffect(() => () => registrationStore.dispose(), [registrationStore]);
  useEffect(() => () => { followReload.current?.(); followReload.current = null; }, []);
  // 미확정 요청이 남아 있으면 로그아웃·다시 로그인 확인(#287)에 알린다(O-3). 모달 열림과 상관없이 요청 상태가 살아 있는 동안 등록하고,
  // 판정은 확인하는 순간 상태 객체를 읽는다. 이 컴포넌트가 내려가면 풀린다. 문구·확인 창은 #287 확인 흐름이 정한다.
  useEffect(() => unsavedChanges.register(() => requestStore.holdsUnconfirmedRequest(), "unconfirmed-analysis-request"), [requestStore]);
  // 접수·거부 결과가 진행 상태를 바꿨을 수 있으면 「등록된 저장소」를 한 번 다시 읽는다. 목록은 늘 페이지에 있으므로 모달 열림과
  // 관계없다. 그 조회가 실패해도 접수 결과 안내는 바꾸지 않는다(각자 따로 표시).
  useEffect(() => requestStore.watchStatusChanges(() => { void area.loadList(); }), [requestStore, area]);
  // 서버가 접수를 연결 필요로 거부하면 「등록된 저장소」를 다시 읽어 연동 상태를 다시 확인한다(목록 403 → /me 재조회).
  // 거부 안내와 같은 갱신에서 조회 중으로 바뀌어, 확인 전에는 새 요청을 받지 않는다.
  useEffect(() => {
    let rejected = requestStore.getSnapshot().message?.action === "github";
    return requestStore.subscribe(() => {
      const now = requestStore.getSnapshot().message?.action === "github";
      if (now && !rejected) void area.loadList();
      rejected = now;
    });
  }, [requestStore, area]);

  // 확인하지 못한 요청이 남았는지는 #154 상태 객체의 phase만 읽는다(상태 복제·영속 보관 없음). 연동 상태와 관계없이 카드 머리에 보인다.
  const pendingEntry = showsPendingRequestEntry(request.phase);
  // 서버가 접수를 연결 필요로 거부했는지(#154 안내의 연동 링크). 거부 판정·키 처리는 #154 상태 객체가 그대로 한다.
  const connectionNotice = requestConnectionNotice(github, request.message?.action === "github", registered.state);
  const connection = github.state === "ready" ? github.value : null;
  const disconnected = connection !== null && connection !== "CONNECTED" ? connection : undefined;
  const dialogOpen = dialog !== null;

  // 연동이 끊기면 진행 중인 주소 등록을 취소한다(주소 초안은 남는다).
  useEffect(() => { if (connection !== "CONNECTED") registrationStore.cancel(); }, [connection, registrationStore]);
  // 확인된 연동 상태가 바뀌면, 모달이 열린 입력 단계의 #154 목록·고지를 기존 load()로 다시 읽는다. 연결 해제면 서버가 목록을 거부해
  // 상태 객체도 새 요청 본문을 만들 수 없고, 다시 연결되면 새 목록·고지에서 그 행의 저장소를 다시 확인한다.
  // 요청 중·응답 불명·빈도 제한이면 읽지 않고(#154 규칙), 입력 단계로 돌아온 뒤 읽는다.
  const requestLoadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (connection === null || requestLoadedFor.current === connection) return;
    if (dialogOpen && request.phase === "editing") {
      requestLoadedFor.current = connection;
      void requestStore.load();
    } else {
      requestLoadedFor.current = null;
    }
  }, [requestStore, connection, dialogOpen, request.phase]);
  // 새 요청 입력: 분석 가능 목록과 고지를 읽은 뒤 그 행의 저장소가 목록에 있으면 대상으로 정한다(선택 단계 없음).
  useEffect(() => {
    if (dialog && shouldSelectTarget(dialog, request)) requestStore.select(dialog.repositoryId);
  }, [dialog, request, requestStore]);

  // 열림 상태와 dialog를 맞춘다. 닫을 때의 초점은 아래 효과가 정한다(브라우저가 돌려준 초점을 덮는다).
  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (dialogOpen && !element.open) element.showModal();
    if (!dialogOpen && element.open) element.close();
  }, [dialogOpen]);
  useEffect(() => {
    if (!focusRequest) return;
    const element = focusElement(rootRef.current, focusRequest.target, listTitleId, headerEntryRef.current);
    if (!element) return;
    element.focus();
    returnedTo.current = element;
  }, [focusRequest, listTitleId]);

  const rows = shownRows(registered);
  const searched = rows ? searchRows(rows, search) : null;
  const currentPage = searched ? shownPage(page, searched.length) : 1;
  const targetRow = dialog && rows ? rows.find((row) => row.repositoryId === dialog.repositoryId) ?? null : null;
  const view = dialog ? dialogView(dialog, request, targetRow?.latest ?? null, connectionNotice !== undefined) : null;
  const targetName = dialog ? (targetRow ? rowName(targetRow) : requestName(request.repositories, dialog.repositoryId)) : "";

  function requestFocus(target: AreaFocus) {
    focusSeq.current += 1;
    setFocusRequest({ target, seq: focusSeq.current });
  }

  function openDialog(opener: DialogOpener) {
    const target = dialogTarget(opener, requestStore.getSnapshot());
    if (!target) return;
    bindings.onOpen();
    if (target.kind !== "confirm") {
      // 선택 단계가 없으므로 앞서 연 모달의 대상을 남기지 않는다. open()이 목록·고지를 읽으므로 같은 연동 상태로 다시 읽지 않게 표시한다.
      requestStore.select(null);
      if (github.state === "ready") requestLoadedFor.current = github.value;
    }
    setDialog(target);
    // 입력 단계면 이전 안내를 지우고 목록·고지를 읽는다. 확인하지 못한 요청이 남았으면 아무것도 읽거나 바꾸지 않는다.
    void requestStore.open();
  }

  /** 닫은 뒤 초점(#665). 지금 목록으로 정하고, 다시 읽는 중이었으면 다 읽은 뒤 그 목록으로 한 번 더 맞춘다. */
  function returnFocus(opener: DialogOpener) {
    const decide = () => {
      const now = shownRows(area.getSnapshot().registered);
      return focusAfterClose(opener, now ? searchRows(now, search) : null, showsPendingRequestEntry(requestStore.getSnapshot().phase));
    };
    const apply = (target: FocusTarget) => {
      if (target.kind === "row") setPage(target.page);
      requestFocus(target);
    };
    followReload.current?.();
    followReload.current = null;
    apply(decide());
    const state = area.getSnapshot().registered.state;
    if (state !== "loading" && state !== "checking") return;
    const unsubscribe = area.subscribe(() => {
      const next = area.getSnapshot().registered.state;
      if (next === "loading" || next === "checking") return;
      unsubscribe();
      followReload.current = null;
      // 그사이 사용자가 초점을 옮겼으면 따라가지 않는다. 돌려준 버튼이 목록에서 빠졌으면(문서로 빠짐) 다시 정한다.
      const active = document.activeElement;
      if (active !== null && active !== document.body && active !== returnedTo.current) return;
      apply(decide());
    });
    followReload.current = unsubscribe;
  }

  /** 일반 닫기(닫기 버튼·X·Esc·바깥 클릭). B가 현재 필터로 목록과 저장소 이름을 다시 불러온다. */
  function closeDialog() {
    if (!dialog) return;
    const { opener } = dialog;
    setDialog(null);
    bindings.onClosed();
    returnFocus(opener);
  }

  /** 「Catch 보기」: 같은 페이지 내 Catch 목록에 그 저장소 필터를 적용하고(onShowRepository) 그 목록으로 초점을 옮긴다. */
  function showCatches(repositoryId: string) {
    bindings.onShowRepository(repositoryId);
    const heading = document.getElementById(CATCH_LIST_TITLE_ID);
    if (!heading) return;
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus();
  }

  function toggle(repositoryId: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(repositoryId)) next.delete(repositoryId); else next.add(repositoryId);
      return next;
    });
  }

  return (
    <section ref={rootRef} className={styles.area} aria-labelledby={`${titleId}-area`}>
      <header className={styles.cardHeader}>
        <h2 id={`${titleId}-area`} className={styles.areaTitle}>저장소 관리</h2>
        <div className={styles.headerSide}>
          <ConnectionStatus github={github} onRetry={() => { void area.loadGithub(true); }} />
          {pendingEntry && (
            // 새 요청이 아니라 남아 있는 요청의 확인용이다. 여는 것만으로 요청을 보내지 않는다.
            <button ref={headerEntryRef} type="button" className={styles.secondaryButton} onClick={() => openDialog({ place: "header" })}>보낸 분석 요청 확인</button>
          )}
        </div>
        {pendingEntry && (
          <p className={`${styles.muted} ${styles.headerNote}`}>결과를 확인하지 못한 분석 요청이 있습니다. [보낸 분석 요청 확인]에서 같은 요청으로 결과를 확인할 수 있습니다.</p>
        )}
      </header>

      <TabStrip tabs={TABS} active={tab} onChange={(id) => setTab(id === "add" ? "add" : "registered")} label="저장소 관리"
        idPrefix={`${titleId}-tabs`} tabTestId="repository-tab"
        panels={{
          registered: (
            <RegisteredRepositoriesPanel registered={registered} rows={searched} total={rows ? rows.length : null}
              search={search} onSearch={(value) => { setSearch(value); setPage(1); }}
              page={currentPage} onPage={(next) => { setPage(next); requestFocus({ kind: "current-page" }); }}
              expanded={expanded} onToggle={toggle}
              onRequest={(repositoryId) => openDialog({ place: "row", repositoryId, action: "request" })}
              onRetry={(repositoryId) => openDialog({ place: "row", repositoryId, action: "retry" })}
              onShowCatches={showCatches} onRefresh={() => { void area.loadList(); }}
              connection={disconnected} listTitleId={listTitleId} idBase={titleId} />
          ),
          add: <AddRepositoryPanel registration={registrationStore} disabled={connection !== "CONNECTED"} connection={disconnected} />,
        }} />

      <dialog
        ref={dialogRef}
        className={styles.dialog}
        aria-labelledby={`${titleId}-dialog`}
        // Esc: 브라우저 기본 닫기 대신 같은 닫기 경로를 써서 B 목록 갱신과 초점 복귀를 맞춘다.
        onCancel={(event) => { event.preventDefault(); closeDialog(); }}
        // 내용은 안쪽 패널에 있으므로 dialog 자체를 누르고 뗐다면 배경을 누른 것이다(창 안에서 시작한 끌기는 제외).
        onPointerDown={(event) => { pressStartedOnBackdrop.current = event.target === event.currentTarget; }}
        onClick={(event) => {
          const onBackdrop = event.target === event.currentTarget && pressStartedOnBackdrop.current;
          pressStartedOnBackdrop.current = false;
          if (onBackdrop) closeDialog();
        }}
      >
        {dialog && view && (
          <div className={styles.dialogPanel}>
            <header className={styles.panelHeader}>
              <h2 id={`${titleId}-dialog`}>{DIALOG_TITLE[dialog.kind]}</h2>
              <button type="button" className={styles.closeIcon} aria-label="닫기" onClick={closeDialog}>×</button>
            </header>
            <ModalReauthNotice />
            <AnalysisRequestDialogBody store={requestStore} view={view} kind={dialog.kind} repositoryName={targetName}
              connectionNotice={connectionNotice} />
            <footer className={styles.panelFooter}>
              <button type="button" className={styles.secondaryButton} onClick={closeDialog}>닫기</button>
            </footer>
          </div>
        )}
      </dialog>
    </section>
  );
}

/** 카드 머리의 연동 상태. 연결됨이면 [연결 관리]를 두지 않고, 미연동·재인증 필요면 연동 화면 링크를 둔다. */
function ConnectionStatus({ github, onRetry }: { github: GitHubLoad; onRetry: () => void }) {
  if (github.state === "loading") return <p className={styles.muted} role="status">연동 상태를 확인하고 있습니다.</p>;
  if (github.state === "failed") {
    return (
      <>
        <p className={styles.error} role="alert">연동 상태를 불러오지 못했습니다.</p>
        <button type="button" className={styles.secondaryButton} onClick={onRetry}>다시 불러오기</button>
      </>
    );
  }
  if (github.value === "CONNECTED") return <span className={styles.connectionBadge}><span aria-hidden="true">✓</span> GitHub 연결됨</span>;
  const reauth = github.value === "REAUTH_REQUIRED";
  return (
    <>
      <span className={styles.connectionBadge}>{reauth ? "GitHub 다시 연동 필요" : "GitHub 연동 안 됨"}</span>
      <Link href={routes.profileGithub} className={styles.primaryButton}>{reauth ? "GitHub 다시 연동하기" : "GitHub 연동하기"}</Link>
    </>
  );
}
