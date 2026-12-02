"use client";

import Link from "next/link";
import { routes } from "@/lib/routes";
import type { GitHubState } from "./repository-api";
import type { RegisteredState } from "./repository-area-store";
import { RepositoryRegistrationForm } from "./repository-registration-form";
import type { RepositoryRegistrationStore } from "./repository-registration-store";
import {
  canShowCatches, NOT_ANALYZED_LABEL, pageCount, pageItems, pageRows, rowName, STATUS_LABEL, statusDetails, statusIcon,
  type RegisteredRow, type StatusIcon,
} from "./repository-status";
import styles from "./repository-management.module.css";

const GLYPH: Record<StatusIcon, string> = { analyzing: "…", success: "✓", partial: "!", failed: "×" };
const timeFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" });

/** 미연동·재인증 필요 안내와 연동 화면 링크(#153). 두 탭 모두에 둔다. */
export function ConnectionNoticeBox({ value }: { value: Exclude<GitHubState, "CONNECTED"> }) {
  const reauth = value === "REAUTH_REQUIRED";
  return (
    <div className={styles.connectionNotice}>
      <p>{reauth ? "GitHub 연동을 다시 확인해야 저장소를 등록하고 분석을 요청할 수 있습니다." : "GitHub 계정을 연동하면 공개 저장소를 등록하고 분석을 요청할 수 있습니다."}</p>
      <Link href={routes.profileGithub} className={styles.secondaryButton}>{reauth ? "GitHub 다시 연동하기" : "GitHub 연동하기"}</Link>
    </div>
  );
}

export type RegisteredPanelProps = {
  registered: RegisteredState;
  /** 지금 검색어로 거른 행(목록을 읽지 못했으면 null). */
  rows: readonly RegisteredRow[] | null;
  /** 거르기 전 행 수(목록을 읽지 못했으면 null). */
  total: number | null;
  search: string;
  onSearch: (value: string) => void;
  /** 보일 쪽(1부터, 쪽 수 안으로 맞춘 값). */
  page: number;
  onPage: (page: number) => void;
  expanded: ReadonlySet<string>;
  onToggle: (repositoryId: string) => void;
  onRequest: (repositoryId: string) => void;
  onRetry: (repositoryId: string) => void;
  onShowCatches: (repositoryId: string) => void;
  onRefresh: () => void;
  /** 미연동·재인증 필요가 확인됐으면 그 값. 안내와 링크를 탭 위에 둔다. */
  connection?: Exclude<GitHubState, "CONNECTED">;
  listTitleId: string;
  idBase: string;
};

/**
 * 「등록된 저장소」 탭(#665). 검색은 받은 목록 안에서만 거르고, 한 쪽에 최대 10개씩 번호 페이지로 보인다.
 * 행은 이름·상태 아이콘과 짧은 상태·행동만 두고, 긴 설명과 「마지막 갱신」은 행을 펼쳐 보인다. 서버 값은 React 텍스트로만 그린다.
 */
export function RegisteredRepositoriesPanel(props: RegisteredPanelProps) {
  const { registered, rows, total, search, page, connection, listTitleId, idBase } = props;
  const busy = registered.state === "loading" || registered.state === "checking";
  const title = total === null ? "등록된 저장소" : search.trim() && rows ? `등록된 저장소 ${total}개 중 ${rows.length}개` : `등록된 저장소 ${total}개`;
  return (
    <div className={styles.panel}>
      {connection && <ConnectionNoticeBox value={connection} />}
      <p className={styles.muted}>등록한 저장소와 분석 상태입니다. 분석한 저장소는 이름을 누르면 자세한 상태가 보입니다.</p>
      <div className={styles.toolbar}>
        <label htmlFor={`${idBase}-search`} className={styles.fieldLabel}>저장소 검색</label>
        <input id={`${idBase}-search`} className={styles.searchInput} type="search" placeholder="저장소 이름 또는 소유자로 검색"
          value={search} onChange={(event) => props.onSearch(event.target.value)} />
        {/* 다시 읽는 동안에도 초점을 잃지 않게 disabled 대신 aria-disabled로 막는다. */}
        <button type="button" className={styles.secondaryButton} aria-disabled={busy || undefined}
          onClick={() => { if (!busy) props.onRefresh(); }}>상태 새로고침</button>
      </div>
      <h3 id={listTitleId} className={styles.listTitle} tabIndex={-1}>{title}</h3>
      <RegisteredBody {...props} />
      {rows && pageCount(rows.length) > 1 && <Pager current={page} count={pageCount(rows.length)} onPage={props.onPage} />}
    </div>
  );
}

function RegisteredBody({ registered, rows, total, page, expanded, connection, idBase, onToggle, onRequest, onRetry, onShowCatches, onRefresh }: RegisteredPanelProps) {
  if (registered.state === "loading" && registered.previous === null) {
    return <p className={styles.muted} role="status">저장소 상태를 불러오고 있습니다.</p>;
  }
  if (registered.state === "checking") return <p className={styles.muted} role="status">GitHub 연동 상태를 다시 확인하고 있습니다.</p>;
  if (registered.state === "failed" && registered.github) {
    const reauth = registered.github === "REAUTH_REQUIRED";
    return (
      <div className={styles.lookupFailed} role="alert">
        <p>{reauth ? "GitHub 연동을 다시 확인해야 저장소 상태를 불러올 수 있습니다." : "GitHub가 연동되어 있지 않아 저장소 상태를 불러올 수 없습니다."} 분석이 실패한 것은 아닙니다.</p>
        {/* 탭 위 안내에 이미 같은 링크가 있으면 겹쳐 두지 않는다. */}
        {!connection && <Link href={routes.profileGithub} className={styles.secondaryButton}>{reauth ? "GitHub 다시 연동하기" : "GitHub 연동하기"}</Link>}
      </div>
    );
  }
  if (registered.state === "failed" || rows === null) {
    return (
      <div className={styles.lookupFailed} role="alert">
        <p>저장소 상태를 불러오지 못했습니다. 분석이 실패한 것은 아닙니다.</p>
        <button type="button" className={styles.secondaryButton} onClick={onRefresh}>다시 불러오기</button>
      </div>
    );
  }
  return (
    <>
      {registered.state === "loading" && <p className={styles.muted} role="status">저장소 상태를 다시 불러오고 있습니다.</p>}
      {total === 0 ? (
        <p className={styles.muted}>아직 등록한 저장소가 없습니다. 「URL로 추가」에서 공개 저장소를 등록할 수 있습니다.</p>
      ) : rows.length === 0 ? (
        <p className={styles.muted}>검색어와 맞는 저장소가 없습니다.</p>
      ) : (
        <ul className={styles.list}>
          {pageRows(rows, page).map((row) => (
            <RegisteredItem key={row.repositoryId} row={row} open={expanded.has(row.repositoryId)} detailId={`${idBase}-detail-${row.repositoryId}`}
              onToggle={onToggle} onRequest={onRequest} onRetry={onRetry} onShowCatches={onShowCatches} />
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * 한 행. 이력이 있으면 이름·상태가 펼침 버튼이고, 이력이 없으면 「분석 전」과 [분석 요청]을 둔다. 행동 버튼은 지금 판정 그대로다:
 * [Catch 보기]는 `canShowCatches`(재분석이 진행 중이면 최신 요청이 아직 준비 전이라 보이지 않는다), [다시 분석]은 서버 `retry.allowed`.
 * 같은 이름의 버튼이 행마다 있으므로 화면 낭독기에는 저장소 이름을 앞에 붙여 읽힌다.
 */
function RegisteredItem({ row, open, detailId, onToggle, onRequest, onRetry, onShowCatches }: {
  row: RegisteredRow; open: boolean; detailId: string;
  onToggle: (repositoryId: string) => void;
  onRequest: (repositoryId: string) => void;
  onRetry: (repositoryId: string) => void;
  onShowCatches: (repositoryId: string) => void;
}) {
  const name = rowName(row);
  const { latest } = row;
  const icon = latest ? statusIcon(latest) : null;
  const who = <span className="visually-hidden">{name} </span>;
  return (
    <li className={styles.item} data-repository-id={row.repositoryId}>
      <div className={styles.rowLine}>
        {latest && icon ? (
          <button type="button" className={styles.rowToggle} aria-expanded={open} aria-controls={detailId} data-control="expand"
            onClick={() => onToggle(row.repositoryId)}>
            <span className={styles.name}>{name}</span>
            <span className={`${styles.badge} ${styles[icon]}`}><span aria-hidden="true">{GLYPH[icon]}</span> {STATUS_LABEL[icon]}</span>
          </button>
        ) : (
          <div className={styles.rowToggle}>
            <span className={styles.name}>{name}</span>
            <span className={`${styles.badge} ${styles.notAnalyzed}`}><span aria-hidden="true">○</span> {NOT_ANALYZED_LABEL}</span>
          </div>
        )}
        <div className={styles.rowActions}>
          {latest && canShowCatches(latest) && (
            <button type="button" className={styles.linkButton} data-control="catches" onClick={() => onShowCatches(row.repositoryId)}>{who}Catch 보기</button>
          )}
          {latest?.retryAllowed && (
            <button type="button" className={styles.linkButton} data-control="retry" onClick={() => onRetry(row.repositoryId)}>{who}다시 분석</button>
          )}
          {!latest && (
            <button type="button" className={styles.secondaryButton} data-control="request" onClick={() => onRequest(row.repositoryId)}>{who}분석 요청</button>
          )}
        </div>
      </div>
      {latest && open && (
        <div id={detailId} className={styles.detail}>
          {statusDetails(latest).map((line) => <p key={line}>{line}</p>)}
          <p className={styles.muted}>마지막 갱신 {timeFormat.format(new Date(latest.updatedAt))}</p>
          {row.displayName === null && <p className={styles.muted}>등록 목록에서 이 저장소의 이름을 찾지 못해 식별자로 표시합니다.</p>}
        </div>
      )}
    </li>
  );
}

/** 쪽 번호. 지금 쪽은 `aria-current="page"`이고, 쪽을 옮기면 조립이 그 단추로 초점을 옮긴다. 끝의 [이전]·[다음]은 초점을 잃지 않게 aria-disabled다. */
function Pager({ current, count, onPage }: { current: number; count: number; onPage: (page: number) => void }) {
  return (
    <nav className={styles.pager} aria-label="등록된 저장소 쪽 번호">
      <button type="button" className={styles.pageButton} aria-disabled={current <= 1 || undefined}
        onClick={() => { if (current > 1) onPage(current - 1); }}>이전</button>
      {pageItems(current, count).map((item, index) => item === null ? (
        <span key={`gap-${index}`} className={styles.pageGap} aria-hidden="true">…</span>
      ) : (
        <button key={item} type="button" className={styles.pageButton} data-page={item} aria-label={`${item}쪽`}
          aria-current={item === current ? "page" : undefined} onClick={() => onPage(item)}>{item}</button>
      ))}
      <button type="button" className={styles.pageButton} aria-disabled={current >= count || undefined}
        onClick={() => { if (current < count) onPage(current + 1); }}>다음</button>
    </nav>
  );
}

/** 「URL로 추가」 탭(#665). 주소 입력·검증·거부 안내는 지금 그대로이고, 연동이 확인되기 전에는 등록하지 않는다. */
export function AddRepositoryPanel({ registration, disabled, connection }: {
  registration: RepositoryRegistrationStore;
  disabled: boolean;
  connection?: Exclude<GitHubState, "CONNECTED">;
}) {
  return (
    <div className={styles.panel}>
      {connection && <ConnectionNoticeBox value={connection} />}
      <RepositoryRegistrationForm store={registration} disabled={disabled} />
    </div>
  );
}
