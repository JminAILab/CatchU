import type { RepositoryManagementBindings } from "./assets-connected";

/**
 * 저장소 관리(D)에 넘길 콜백에 저장소 이름 다시 읽기를 붙인다(#665, 제품 페이지 조립).
 * 동의 모달을 닫을 때와 [Catch 보기] 때는 지금처럼 B 처리 뒤 이름을 다시 읽는다. URL 등록 성공 때는 이름만 다시 읽고
 * onClosed를 부르지 않아 내 Catch의 걸러 보기·「더 보기」로 불러온 목록·열린 상세가 그대로다.
 */
export function withRepositoryNameRefresh(bindings: RepositoryManagementBindings, refreshNames: () => void): RepositoryManagementBindings {
  return {
    onOpen: bindings.onOpen,
    onClosed() {
      bindings.onClosed();
      refreshNames();
    },
    onShowRepository(repositoryId) {
      bindings.onShowRepository(repositoryId);
      refreshNames();
    },
    onRepositoryRegistered(repositoryId) {
      bindings.onRepositoryRegistered?.(repositoryId);
      refreshNames();
    },
  };
}
