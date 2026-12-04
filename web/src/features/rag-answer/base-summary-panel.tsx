"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { api } from "@/lib/api";
import { GatedItemView } from "./gated-item-view";
import type { ItemTitleOf } from "./item-title";
import { createRagAnswerApi, type LinkAccessCode, type SourceLocation, type SummaryView } from "./rag-answer-api";
import { RAG_ANSWER_MESSAGES } from "./rag-answer-messages";
import { afterRegenerate, summaryDisplay, summaryPanelState, type SummaryPanelState } from "./rag-answer-state";
import styles from "./rag-answer.module.css";

/**
 * 받은 사람 모드(C-11 자리 2). U4가 RecipientSlotProps와 showEvidence를 넘긴다.
 * 선택 itemTitleOf(#559 FR4.2)를 넘기면 출처 딱지 옆에 항목 제목을 보인다. 넘기지 않으면 지금처럼 딱지만 보인다.
 */
export type RecipientSummaryProps = {
  token: string;
  getGrant: () => string | null;
  onAccessLost: (code: LinkAccessCode) => void;
  isLoggedIn: boolean;
  showEvidence: (location: SourceLocation) => void;
  itemTitleOf?: ItemTitleOf;
};

/** 작성자 모드(C-11 owner-summary). U4의 작성자 발행본 화면이 publicationId와 showEvidence(선택 itemTitleOf)를 넘긴다. */
export type OwnerSummaryProps = {
  publicationId: string;
  showEvidence: (location: SourceLocation) => void;
  itemTitleOf?: ItemTitleOf;
};

export type BaseSummaryPanelProps = RecipientSummaryProps | OwnerSummaryProps;

/** 읽은 대상(링크·발행본)과 그 결과. 대상이 바뀌면 이전 결과를 쓰지 않는다. */
type Loaded = { key: string; state: SummaryPanelState; notice: string | null };

const ragAnswerApi = createRagAnswerApi({ client: api, baseUrl: process.env.NEXT_PUBLIC_API_BASE_URL, nodeEnv: process.env.NODE_ENV });

/**
 * AI 기본 요약 패널(기능 설계 「화면」, BR8.1·BR8.2). 화면을 열 때(링크·발행본마다) 한 번만 읽고 자동으로 다시 확인하지 않는다(Q3).
 * 받은 사람의 401·404 링크 오류는 onAccessLost로 넘기고 패널은 숨는다(C-11 rule).
 *
 * [다시 만들기]와 낭독(#691):
 * - 단추는 제목 줄과 목록 아래 두 곳에 그리고 CSS가 폭에 따라 하나만 보인다(760px 이상은 제목 줄, 그 아래는 목록 아래).
 *   숨은 쪽은 `display: none`이라 Tab 순서와 낭독에서 빠진다. 그래서 두 폭 모두 보이는 순서와 Tab 순서가 같다.
 * - 요청하는 동안 단추를 `disabled`로 끄지 않고 `aria-disabled`로 막는다(질의응답 #543과 같은 방식). 끄면 초점이 풀려
 *   실패·한도 안내가 뜬 뒤에도 돌아오지 않는다. 중복 요청은 `regenerate`의 검사가 막는다.
 * - 접수되면 단추가 사라지므로 초점을 「만드는 중」 안내로 옮긴다. 이 안내는 `role="status"`다.
 */
export function BaseSummaryPanel(props: BaseSummaryPanelProps) {
  const owner = "publicationId" in props;
  const key = "publicationId" in props ? `owner:${props.publicationId}` : `recipient:${props.token}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const messageRef = useRef<HTMLParagraphElement>(null);
  const focusMessage = useRef(false);
  const current = loaded?.key === key ? loaded : null;
  const state: SummaryPanelState = current?.state ?? { kind: "loading" };

  const loadSummary = useEffectEvent((signal: AbortSignal) => ("publicationId" in props
    ? ragAnswerApi.ownerSummary(props.publicationId, signal)
    : ragAnswerApi.recipientSummary(props, signal)));

  useEffect(() => {
    const controller = new AbortController();
    const settle = (next: SummaryPanelState) => {
      if (!controller.signal.aborted) setLoaded({ key, state: next, notice: null });
    };
    loadSummary(controller.signal).then(
      (result) => settle(summaryPanelState(result)),
      () => settle({ kind: "error", message: RAG_ANSWER_MESSAGES.loadFailed }),
    );
    return () => controller.abort();
  }, [key]);

  async function regenerate(view: SummaryView) {
    if (!("publicationId" in props) || regenerating) return;
    setRegenerating(true);
    try {
      const next = afterRegenerate(view, await ragAnswerApi.regenerate(props.publicationId));
      focusMessage.current = next.view.status === "PENDING";
      setLoaded({ key, state: { kind: "ready", view: next.view }, notice: next.notice });
    } catch {
      setLoaded({ key, state: { kind: "ready", view }, notice: RAG_ANSWER_MESSAGES.regenerateFailed });
    } finally {
      setRegenerating(false);
    }
  }

  // [다시 만들기]가 접수돼 단추가 사라진 뒤에만 초점을 안내로 옮긴다. 화면을 열 때의 「만드는 중」에는 옮기지 않는다.
  useEffect(() => {
    if (!focusMessage.current) return;
    focusMessage.current = false;
    messageRef.current?.focus();
  });

  if (state.kind === "hidden") return null;
  const display = state.kind === "ready" ? summaryDisplay(state.view, owner ? "owner" : "recipient") : null;
  const pending = state.kind === "ready" && state.view.status === "PENDING";
  const regenerateButton = (place: string, testId: string) => (state.kind === "ready" && display?.showRegenerate ? (
    <button type="button" className={`${styles.regenerate} ${place}`} aria-disabled={regenerating} data-testid={testId}
      onClick={() => regenerate(state.view)}>
      {RAG_ANSWER_MESSAGES.regenerate}
    </button>
  ) : null);
  return (
    <section className={styles.panel} aria-labelledby="base-summary-heading" data-testid="base-summary-panel">
      <div className={styles.head}>
        <h2 id="base-summary-heading" className={styles.heading}>{RAG_ANSWER_MESSAGES.summaryHeading}</h2>
        {regenerateButton(styles.regenerateHead, "base-summary-regenerate-button")}
      </div>
      {state.kind === "loading" && <p className={styles.notice} role="status" data-testid="base-summary-loading">…</p>}
      {state.kind === "error" && <p className={`${styles.error} ${styles.alertBox}`} role="alert" data-testid="base-summary-error">{state.message}</p>}
      {state.kind === "ready" && display && (
        <>
          {display.message && (pending
            ? <p ref={messageRef} className={styles.notice} role="status" tabIndex={-1} data-testid="base-summary-message">{display.message}</p>
            : <p className={styles.notice} data-testid="base-summary-message">{display.message}</p>)}
          {display.showItems && (
            <GatedItemView items={state.view.items} showEvidence={props.showEvidence} itemTitleOf={props.itemTitleOf} testId="base-summary-items" />
          )}
          {regenerateButton(styles.regenerateFoot, "base-summary-regenerate-button-narrow")}
        </>
      )}
      {current?.notice && (
        <p className={`${styles.error} ${styles.alertBox}${current.notice === RAG_ANSWER_MESSAGES.dailyLimit ? ` ${styles.alertWarn}` : ""}`}
          role="alert" data-testid="base-summary-notice">{current.notice}</p>
      )}
    </section>
  );
}
