"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AssetsView, RECORD_COLUMN_LABEL, WIDE_DETAIL_QUERY, WRITE_COLUMN_LABEL, parseAuthorDescriptionFilter, parseVisibilityFilter } from "./assets-view";
import { CatchActions } from "./catch-actions";
import { createAssetsStore, sameFilter, type AssetsStore } from "./assets-store";
import { createDetailScrollRestore, type DetailColumns } from "./detail-scroll-restore";
import { catchErrorText, type CatchApi, type CatchListFilter } from "./catch-api";
import type { AuthorDescriptionApi } from "./author-description-api";
import { AuthorDescriptionEditor } from "./author-description-editor";
import { ModalReauthNotice } from "@/components/auth/modal-reauth-notice";
import { UNSAVED_MESSAGE } from "@/features/profile/use-unsaved-guard";
import { confirmDiscardUnsaved, unsavedChanges, type ConfirmDialog, type UnsavedRegistry } from "@/lib/unsaved-changes";
import type { RepositoryOption } from "./types";
import styles from "./assets.module.css";

export type RepositoryManagementBindings = {
  /** 저장소 관리(D)의 동의 모달을 열기 직전에 호출: Catch 모달을 먼저 닫는다. */
  onOpen: () => void;
  /** 동의 모달을 닫을 때 한 번. */
  onClosed: () => void;
  /** 「등록된 저장소」의 [Catch 보기]. 모달 밖에서 부르므로 onClosed를 함께 부르지 않는다. */
  onShowRepository: (repositoryId: string) => void;
  /** 「URL로 추가」 등록 성공(#665). 저장소 이름만 다시 읽고 걸러 보기·Catch 목록·열린 상세는 바꾸지 않는다. */
  onRepositoryRegistered?: (repositoryId: string) => void;
};

type Props = {
  /** AssetsMemberBoundary 안에 조립해 회원 전환 때 이 컴포넌트도 새로 마운트한다. */
  api: CatchApi;
  /** U4 작성자 설명 읽기·저장. 없으면 상세에 설명 편집 영역을 그리지 않는다. */
  descriptionApi?: AuthorDescriptionApi;
  repositories: readonly RepositoryOption[];
  /** 저장소 이름 조회는 Catch 목록·상세 조회를 막지 않는다. */
  repositoryNotice?: ReactNode;
  repositoryManagement: (bindings: RepositoryManagementBindings) => ReactNode;
  /** 개발용 합성 미리보기가 Catch 상세 창 머리말에 넣는 검증 도구(#666). 제품 조립에서는 주지 않는다. 상세 창이 열려 있으면 창 밖은 조작할 수 없어 창 안에 둔다. */
  detailTools?: ReactNode;
};

/** 결정 줄의 전환 단추. `catch-actions.tsx`가 `data-testid="catch-<종류>-switch"`로 그린다. */
export type DecisionSwitchKind = "mismatch" | "visibility";

/**
 * 상세를 다시 읽은 뒤 초점을 둘 곳(#650·#666).
 * - `mismatch`·`visibility`: 저장하려던 전환 단추. 저장 결과를 모르는 채 다시 읽어 상세가 보일 때다.
 * - `record`: 기록 칸. 저장하려던 것 없이 상세를 읽지 못했다가 다시 읽어 상세가 보일 때다. 읽을 내용이 시작하는 곳이다.
 * - `retry`: 본문의 [다시 불러오기]. 다시 읽지 못했을 때다. 그 자리에서 실패 안내를 확인하고 다시 누를 수 있다.
 */
export type ReloadFocusTarget = DecisionSwitchKind | "record" | "retry";

const FOCUS_SELECTORS: Record<ReloadFocusTarget, string> = {
  mismatch: '[data-testid="catch-mismatch-switch"]',
  visibility: '[data-testid="catch-visibility-switch"]',
  record: `section[aria-label="${RECORD_COLUMN_LABEL}"]`,
  retry: '[data-testid="catch-detail-retry"]',
};

/**
 * 결정 줄의 [현재 상태 다시 불러오기]와 본문의 [다시 불러오기]. 다시 읽는 동안 상세가 비어 작성자 설명 편집기가 해제되므로,
 * 저장하지 않은 설명이 있으면 먼저 묻는다(BR2.2). 머무르면 다시 읽지 않고 입력을 그대로 둔다.
 * 본문의 [다시 불러오기]는 상세를 읽지 못해 편집기가 없을 때만 보이므로 물을 것이 없다.
 *
 * 같은 Catch를 다시 읽은 결과에 따라 초점을 둘 곳을 돌려준다(#650·#666). 다시 읽는 동안 결정 줄이 사라지므로
 * 저장하려던 전환 단추의 종류는 읽기 전에 저장소에서 꺼내 둔다.
 * 머물렀거나 그 사이 상세가 닫히거나 다른 Catch로 바뀌었으면 null이다.
 */
export async function reloadDetail(store: Pick<AssetsStore, "openDetail" | "getSnapshot">, catchId: string | null, confirm: ConfirmDialog,
  registry: Pick<UnsavedRegistry, "hasUnsaved"> = unsavedChanges): Promise<ReloadFocusTarget | null> {
  if (!catchId || !confirmDiscardUnsaved(registry, confirm, UNSAVED_MESSAGE)) return null;
  const failed = store.getSnapshot().mutation;
  // 공개를 켤 때 함께 보내는 확인 요청은 공개 단추에서 나온 것이라 공개 단추로 돌려준다.
  const attempted: DecisionSwitchKind | null = failed?.catchId === catchId && failed.status === "error"
    ? (failed.kind === "mismatch" ? "mismatch" : "visibility") : null;
  await store.openDetail(catchId, true);
  const snapshot = store.getSnapshot();
  if (snapshot.selectedId !== catchId) return null;
  if (snapshot.detailState === "error") return "retry";
  return snapshot.detailState === "ready" && snapshot.detail?.catchId === catchId ? attempted ?? "record" : null;
}

/** 초점이 갈 곳을 잃었는지. 초점이 있던 요소가 화면에서 사라지면 브라우저는 초점을 문서(body)로 뺀다. */
function focusLost(active: Element | null, body: Element | null): boolean {
  return active === null || active === body || !active.isConnected;
}

/**
 * 다시 불러온 뒤 정한 곳으로 초점을 옮긴다(#650·#666). 초점이 문서로 빠져 있을 때만 옮긴다.
 * 기다리는 동안 사용자가 [닫기] 같은 다른 곳으로 옮긴 초점은 빼앗지 않는다. 옮겼으면 그 요소를, 아니면 null을 돌려준다.
 * `keepScroll`이면 초점만 옮기고 화면은 스크롤하지 않는다. 기다리는 동안 사용자가 직접 움직인 화면을 되돌리지 않으려는 것이다.
 */
export function returnFocusAfterReload(root: Pick<ParentNode, "querySelector"> | null, where: ReloadFocusTarget,
  doc: { activeElement: Element | null; body: Element | null }, keepScroll = false): HTMLElement | null {
  if (!focusLost(doc.activeElement, doc.body)) return null;
  const target = root?.querySelector<HTMLElement>(FOCUS_SELECTORS[where]) ?? null;
  // 기록 칸은 한 줄 배치에서 초점을 받지 않는 구역이다. Tab 순서에는 넣지 않고 이번에만 초점을 받을 수 있게 한다.
  if (target && where === "record" && !target.hasAttribute("tabindex")) target.tabIndex = -1;
  target?.focus({ preventScroll: keepScroll });
  return target;
}

/** 사용자가 직접 화면을 움직이거나 조작했다고 보는 입력. 휠·터치·스크롤 막대 누르기·키보드다. */
const USER_INPUT_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * 다시 읽는 동안 사용자가 상세 창을 직접 조작했는지 지켜본다(#666). 돌려준 함수를 부르면 그만 지켜보고, 그동안 조작이 있었는지를 알려 준다.
 * 조작이 있었으면 읽은 뒤 초점을 옮길 때 화면을 스크롤하지 않는다.
 */
function watchUserInput(root: ParentNode | null) {
  const dialog = root?.querySelector("dialog[open]") ?? null;
  let touched = false;
  const mark = () => { touched = true; };
  if (dialog) for (const type of USER_INPUT_EVENTS) dialog.addEventListener(type, mark, { passive: true });
  return () => {
    if (dialog) for (const type of USER_INPUT_EVENTS) dialog.removeEventListener(type, mark);
    return touched;
  };
}

/**
 * 초점을 돌려준 전환 단추가 화면 밖으로 밀리지 않게 한다(#650). 창 전체가 스크롤하는 좁은 화면에서는 결정 줄이 창 맨 끝에 있는데,
 * 작성자 설명 칸이 조회를 마치고 늘어나면 방금 초점을 받은 단추가 아래로 밀려 보이지 않는다.
 * 설명 응답이 언제 올지 모르므로 시간으로 끊지 않는다. 초점이 그 단추를 떠나거나 사용자가 스크롤·조작하면 그만둔다.
 * 사용자가 다른 곳을 보려고 옮긴 화면을 늦게 온 응답이 다시 끌어오지 않게 하려는 것이다.
 * 두 칸 배치에서는 결정 줄이 움직이지 않아 하는 일이 없다.
 */
function keepSwitchInView(target: HTMLElement) {
  const dialog = target.closest("dialog");
  if (!dialog || typeof ResizeObserver === "undefined") return;
  const stop = () => {
    observer.disconnect();
    target.removeEventListener("blur", stop);
    for (const type of USER_INPUT_EVENTS) dialog.removeEventListener(type, stop);
  };
  const observer = new ResizeObserver(() => {
    // 상세가 닫히거나 다시 그려져 단추가 화면에서 빠지면 blur 없이 사라지므로 여기서 정리한다.
    if (!target.isConnected || document.activeElement !== target) stop();
    else target.scrollIntoView({ block: "nearest" });
  });
  for (const child of dialog.children) observer.observe(child);
  target.addEventListener("blur", stop);
  for (const type of USER_INPUT_EVENTS) dialog.addEventListener(type, stop, { passive: true });
}

/** 지금 화면의 기록 칸과 쓰기 칸(#667). 상세를 읽는 중이거나 읽지 못해 두 칸이 없으면 null이다. */
function detailColumns(root: ParentNode | null): DetailColumns {
  return {
    record: root?.querySelector<HTMLElement>(FOCUS_SELECTORS.record) ?? null,
    write: root?.querySelector<HTMLElement>(`section[aria-label="${WRITE_COLUMN_LABEL}"]`) ?? null,
  };
}
const isWideDetail = () => window.matchMedia(WIDE_DETAIL_QUERY).matches;

/** #106의 인증 가드 안에 조립하는 B 화면. 제품 경로나 토큰 저장소를 소유하지 않는다. */
export function AssetsConnected({ api, descriptionApi, repositories, repositoryNotice, repositoryManagement, detailTools }: Props) {
  const store = useMemo(() => createAssetsStore(api), [api]);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const params = useSearchParams();
  const pathname = usePathname();
  const repositoryId = params.get("repositoryId") ?? "";
  // API 목록은 저장소·작성자 설명으로 서버에서 거르고, 공개 상태는 불러온 목록 안에서 거른다.
  // 작성자 설명은 주소 매개변수라 상세를 닫아도 남고 뒤로·앞으로 가기·새로고침으로 되살아난다(BR5.4).
  const authorDescription = parseAuthorDescriptionFilter(params.get("authorDescription"));
  const filter = useMemo<CatchListFilter>(() => ({ repositoryId, authorDescription }), [repositoryId, authorDescription]);
  const visibility = parseVisibilityFilter(params.get("visibility"));
  const catchId = params.get("catchId");

  const rootRef = useRef<HTMLDivElement>(null);
  // 다시 불러오기 표. 상세를 닫거나 다른 Catch로 옮기거나 같은 Catch를 새로 열면 올라가, 앞서 누른 다시 불러오기가 초점을 옮기지 않는다(#650·#666).
  const reloadTicket = useRef(0);
  // 다시 읽기 전의 두 칸 스크롤 위치(#667). 되돌리는 때와 버리는 때는 `detail-scroll-restore.ts`에 적었다.
  const scrollRestore = useMemo(() => createDetailScrollRestore<ParentNode | null>({ columns: detailColumns, isWide: isWideDetail }), []);
  // 상세를 닫거나 다른 Catch로 옮기거나 같은 Catch를 새로 열면 기억한 위치도 버린다.
  useEffect(() => { reloadTicket.current += 1; scrollRestore.discard(); }, [catchId, snapshot.managementOpen, store, scrollRestore]);
  // 기다리는 동안 한 줄 배치로 바뀌면 되돌리지 않는다. 다시 넓어져도 되살리지 않는다.
  useEffect(() => {
    const query = window.matchMedia(WIDE_DETAIL_QUERY);
    const onChange = () => { if (!query.matches) scrollRestore.discard(); };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [scrollRestore]);
  /** 결정 줄과 본문의 다시 불러오기가 함께 쓴다. 다시 읽고, 그 결과에 맞는 곳으로 초점을 옮긴다(#650·#666). */
  function reloadAndReturnFocus() {
    const ticket = ++reloadTicket.current;
    const stopWatching = watchUserInput(rootRef.current);
    // 스크롤 위치는 읽기 전에 기억한다. 되돌리기는 상세가 화면에 반영된 뒤 아래 효과가 한다.
    const round = catchId ? scrollRestore.capture(rootRef.current, catchId) : null;
    void reloadDetail(store, catchId, (message) => window.confirm(message)).then((where) => {
      const touched = stopWatching();
      // 확인창에서 머물렀으면 다시 읽지 않았으므로 이번에 기억한 위치를 버린다. 읽지 못한 경우(`retry`)는 기억해 둔다.
      if (!where && round !== null) scrollRestore.discard(round);
      if (!where || ticket !== reloadTicket.current) return;
      const focused = returnFocusAfterReload(rootRef.current, where, document, touched);
      // 전환 단추는 좁은 화면에서 늦게 채워지는 내용에 밀리므로 보이게 따라간다. 사용자가 이미 화면을 움직였으면 따라가지 않는다.
      if (focused && !touched && (where === "mismatch" || where === "visibility")) keepSwitchInView(focused);
    });
  }

  useEffect(() => () => store.dispose(), [store]);
  useEffect(() => { void store.selectFilter(filter); }, [filter, store]);
  useEffect(() => {
    // D 모달이 열려 있는 동안은 Catch 상세를 열지 않는다. 닫힐 때의 재조회는 onClosed가 맡는다.
    void store.openDetail(snapshot.managementOpen ? null : catchId);
  }, [catchId, snapshot.managementOpen, store]);

  function changeQuery(changes: Record<string, string | null>) {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value); else next.delete(key);
    }
    const url = `${pathname}${next.size ? `?${next}` : ""}`;
    if (url !== window.location.pathname + window.location.search) window.history.pushState(null, "", url);
  }
  const bindings: RepositoryManagementBindings = {
    onOpen() { store.setManagementOpen(true); changeQuery({ catchId: null }); },
    onClosed() { store.setManagementOpen(false); void store.invalidateList(filter); },
    onShowRepository(id) {
      store.setManagementOpen(false);
      // 막 분석한 Catch는 미공개이고 작성자 설명도 없으므로 공개 상태·작성자 설명 걸러 보기를 풀어 저장소 전체를 보여 준다.
      changeQuery({ repositoryId: id || null, visibility: null, authorDescription: null, catchId: null });
      void store.invalidateList({ repositoryId: id, authorDescription: "all" });
    },
  };
  // URL 변경 직후 effect가 실행되기 전에도 이전 걸러 보기/상세를 잠깐 보여 주지 않는다.
  const listMatches = sameFilter(snapshot.filter, filter);
  const visibleCatchId = snapshot.managementOpen ? null : catchId;
  const detailMatches = snapshot.selectedId === visibleCatchId;
  // 상세의 두 칸이 화면에 반영된 직후 스크롤 위치를 되돌린다(#667). 응답이 온 때가 아니라 그 화면이 그려진 뒤다.
  const shownDetail = detailMatches && snapshot.detailState === "ready" ? snapshot.detail : undefined;
  const hasDescriptionEditor = descriptionApi !== undefined;
  useLayoutEffect(() => {
    if (shownDetail) scrollRestore.detailShown(rootRef.current, shownDetail.catchId, hasDescriptionEditor);
  }, [shownDetail, hasDescriptionEditor, scrollRestore]);
  const descriptionShown = useCallback(() => {
    if (catchId) scrollRestore.descriptionShown(rootRef.current, catchId);
  }, [catchId, scrollRestore]);
  return (
    <div className={styles.preview} ref={rootRef}>
      <AssetsView dataMode="api" items={listMatches ? snapshot.items : []}
        repositories={repositories} repositoryNotice={repositoryNotice} repositoryId={repositoryId} visibility={visibility}
        authorDescription={authorDescription}
        listState={listMatches ? snapshot.listState : "loading"}
        listMessage={catchErrorText(snapshot.listError, "list")}
        detailState={detailMatches ? snapshot.detailState : "loading"}
        detailMessage={catchErrorText(snapshot.detailError)}
        detailItem={detailMatches ? snapshot.detail : undefined}
        detailActions={detailMatches && snapshot.detail ? <CatchActions key={snapshot.detail.catchId}
          item={snapshot.detail} mutation={snapshot.mutation}
          onChange={(change) => { void store.update(change); }}
          onReload={reloadAndReturnFocus} /> : null}
        descriptionEditor={detailMatches && snapshot.detail && descriptionApi
          ? <AuthorDescriptionEditor key={snapshot.detail.catchId} catchId={snapshot.detail.catchId} api={descriptionApi}
            onLoadShown={descriptionShown} /> : null}
        detailNotice={<><ModalReauthNotice />{detailTools}</>}
        selectedId={visibleCatchId}
        hasMore={listMatches && snapshot.nextCursor !== null} moreState={snapshot.moreState}
        onLoadMore={() => { void store.loadMore(); }}
        onRepositoryChange={(id) => changeQuery({ repositoryId: id || null, catchId: null })}
        onVisibilityChange={(next) => changeQuery({ visibility: next || null, catchId: null })}
        onAuthorDescriptionChange={(next) => changeQuery({ authorDescription: next === "all" ? null : next, catchId: null })}
        onOpen={(id) => changeQuery({ catchId: id })}
        onClose={() => {
          // 작성자 설명을 저장하지 않았으면 모달을 닫기 전에 묻는다(BR2.2). 머무르면 입력을 그대로 둔다.
          if (!confirmDiscardUnsaved(unsavedChanges, (message) => window.confirm(message), UNSAVED_MESSAGE)) return;
          changeQuery({ catchId: null });
        }}
        onRetryList={() => { void store.refresh(filter); }}
        onRetryDetail={reloadAndReturnFocus}
        repositoryManagement={repositoryManagement(bindings)} />
    </div>
  );
}

