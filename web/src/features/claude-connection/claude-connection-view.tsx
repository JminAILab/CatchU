import type { Ref } from "react";
import authStyles from "@/components/auth/auth.module.css";
import { LoadingState, LookupFailedState } from "@/components/status/status";
import { CONNECTION_TEXT, formatExpiresAt, type ConnectionLookup, type ConnectionNotice, type CopyResult, type DisconnectPhase } from "./claude-connection";
import styles from "./claude-connection.module.css";

type ClaudeConnectionViewProps = {
  lookup: ConnectionLookup | null;
  phase: DisconnectPhase;
  notice: ConnectionNotice | null;
  copyResult: CopyResult | null;
  onCopy: () => void;
  onOpen: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  onRetry: () => void;
  /** 해제에 성공한 적이 있으면 상태를 읽는 중이거나 읽지 못해도 해제 구획을 남긴다. */
  keepDisconnect?: boolean;
  /** 초점을 옮길 자리. 옮기는 때는 패널이 정한다. */
  disconnectRef?: Ref<HTMLButtonElement>;
};

/** 연결 관리 화면(BR7.1·BR7.2·BR7.5). 상태를 갖지 않는 표시 부분이다. 서버 값은 React 텍스트로만 그린다. */
export function ClaudeConnectionView({ lookup, phase, notice, copyResult, onCopy, onOpen, onConfirm, onCancel, onRetry, keepDisconnect = false, disconnectRef }: ClaudeConnectionViewProps) {
  return (
    <main className={`${authStyles.page} ${authStyles.accountPage}`}>
      <div className={authStyles.accountStack}>
      <div className={authStyles.panel} data-testid="claude-connection">
        <h1 className={authStyles.title}>{CONNECTION_TEXT.title}</h1>
        <p className={authStyles.lead}>{CONNECTION_TEXT.lead}</p>
        {lookup === null && <LoadingState>{CONNECTION_TEXT.loading}</LoadingState>}
        {lookup?.kind === "failed" && <LookupFailedState title={CONNECTION_TEXT.lookupFailed} onRetry={onRetry} />}
        {lookup?.kind === "loaded" && (
          <>
            <div className={styles.status}>
              <p className={styles.notice} data-testid="claude-connection-state"><span className={`${authStyles.connectionBadge} ${lookup.status.state === "ACTIVE" ? authStyles.connectionActive : lookup.status.state === "EXPIRED" ? authStyles.connectionWarning : authStyles.connectionInactive}`}><span className={authStyles.connectionIcon} aria-hidden="true">{lookup.status.state === "ACTIVE" ? "✓" : lookup.status.state === "EXPIRED" ? "!" : "−"}</span><span className={styles.stateLong}>{CONNECTION_TEXT.state[lookup.status.state]}</span><span className={styles.stateShort}>{lookup.status.state === "ACTIVE" ? "연결됨" : lookup.status.state === "EXPIRED" ? "만료됨" : "연결 없음"}</span></span></p>
              <p className={authStyles.connectionSummary}>{CONNECTION_TEXT.state[lookup.status.state]}</p>
              {lookup.status.expiresAt && (
                <p className={styles.notice} data-testid="claude-connection-expires">{CONNECTION_TEXT.expiresAt}: {formatExpiresAt(lookup.status.expiresAt)}</p>
              )}
              <p className={styles.notice}>{CONNECTION_TEXT.url}: <code className={styles.url} data-testid="claude-connection-url">{lookup.status.mcpUrl}</code></p>
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.secondary} onClick={onCopy} data-testid="claude-connection-copy-button">{CONNECTION_TEXT.copy}</button>
            </div>
            {/* 낭독 자리는 미리 두고 글자만 넣는다. 자리와 글자를 함께 넣으면 화면 낭독기가 읽지 않는다. */}
            <div role="status" data-testid="claude-connection-copy-status">
              {copyResult === "copied" && <p className={styles.pending} data-testid="claude-connection-copied">{CONNECTION_TEXT.copied}</p>}
            </div>
            {copyResult === "failed" && <p className={styles.error} role="alert" data-testid="claude-connection-copy-failed">{CONNECTION_TEXT.copyFailed}</p>}
          </>
        )}

      </div>
      {/* 해제에 성공한 뒤에는 다시 읽는 중이거나 그 조회가 실패해도 이 구획을 남긴다. 사라지면 초점이 문서로 빠진다(#680).
          완료 안내(notice)는 버튼을 다시 누르면 지워지므로 남길지를 안내에 묶지 않는다. */}
      {(lookup?.kind === "loaded" || keepDisconnect) && (
            <section className={`${styles.section} ${authStyles.accountDanger}`} aria-labelledby="claude-disconnect-title">
              <h2 id="claude-disconnect-title" className={authStyles.accountDangerTitle}>Claude 연결 해제</h2>
              <p className={authStyles.accountDangerDescription}>이 계정의 Claude 연결을 모두 해제합니다. 캐치카드와 자료는 삭제되지 않습니다.</p>
              {/* 확인 상자가 열려도 이 버튼을 그대로 두고 초점도 여기에 둔다. 다시 누르면 상자를 닫는다.
                  aria-expanded는 두지 않는다. 상자를 닫고 초점이 돌아올 때 NVDA가 지난 상태(「확장됨」)를 읽었다(#680). */}
              <button type="button" ref={disconnectRef} className={styles.danger} onClick={onOpen}
                data-testid="claude-connection-disconnect-button">{CONNECTION_TEXT.disconnect}</button>
              {/* 낭독 자리는 미리 두고 확인 상자를 그 안에 넣는다. 초점을 옮기지 않고도 확인 문구가 들리게 한다. */}
              <div id="claude-disconnect-confirm" aria-live="polite">
              {phase !== "idle" && (
                <div className={styles.confirm} role="group" aria-labelledby="claude-disconnect-confirm-text" data-testid="claude-connection-confirm"
                  onKeyDown={(event) => { if (event.key === "Escape" && phase !== "sending") onCancel(); }}>
                  <p id="claude-disconnect-confirm-text" className={styles.confirmText}>{CONNECTION_TEXT.confirm}</p>
                  {/* 보내는 중에는 disabled 대신 aria-disabled로 막는다. disabled는 누른 버튼의 초점을 문서로 떨어뜨린다. */}
                  <div className={styles.actions}>
                    <button type="button" className={styles.secondary} onClick={phase === "sending" ? undefined : onCancel} aria-disabled={phase === "sending" || undefined}
                      data-testid="claude-connection-cancel-button">{CONNECTION_TEXT.cancel}</button>
                    <button type="button" className={styles.danger} onClick={phase === "sending" ? undefined : onConfirm} aria-disabled={phase === "sending" || undefined}
                      data-testid="claude-connection-confirm-button">{CONNECTION_TEXT.confirmAction}</button>
                  </div>
                  {phase === "sending" && <p className={styles.pending}>{CONNECTION_TEXT.sending}</p>}
                </div>
              )}
              </div>
            </section>
      )}
        {/* 완료 안내와 취소 안내도 미리 둔 낭독 자리에 글자만 넣는다. 오류는 alert로 따로 알린다. */}
        <div role="status" data-testid="claude-connection-notice-status">
          {notice && notice.tone !== "error" && <p className={styles.pending} data-testid="claude-connection-notice">{notice.text}</p>}
        </div>
        {notice?.tone === "error" && <p className={styles.error} role="alert" data-testid="claude-connection-notice">{notice.text}</p>}
      </div>
    </main>
  );
}
