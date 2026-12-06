"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { HOME_CLAUDE_OPTION, HOME_FOLD_STEPS, HOME_FOLD_TITLE } from "@/features/start-guide/member-start-steps";
import { Ico, type HomeIconName } from "./home-icons";
import { HomePreviews } from "./home-previews";
import { HOME_STEPS, type HomeAction, type HomeView } from "./home-readiness";
import styles from "./home-pc.module.css";

/**
 * 로그인 후 홈의 PC 화면(760px 이상, 시안 2026-12-02 홈): 계정 → 지금 할 일 → 기능 미리보기 → 접어 두는 이용 방법.
 * 상태 판정·문구·이동 대상·재조회는 `home-readiness.ts`·`use-home-readiness.ts`가 정한 `view`·`retry`를 그대로 쓴다. 여기서는 그리기만 한다.
 * 기능 미리보기와 이용 방법은 조회 상태와 관계없이 늘 그린다.
 */
export function HomePc({ view, retry }: { view: HomeView; retry: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  return (
    <div className={styles.home} ref={root} data-testid="home-pc">
      <HomeAccount view={view} />
      <HomeNow view={view} retry={retry} />
      <HomePreviews root={root} />
      <HomeFold />
      <p className="hcc-note home-note">결과 확인과 공개 선택은 별도입니다.</p>
    </div>
  );
}

/** 계정 줄의 GitHub 연결 표시. 조회 중·조회 실패를 미연결로 보이지 않는다. */
export function accountGitHubText(view: HomeView): string {
  if (view.kind === "loading") return "GitHub 연결 상태 확인 중…";
  if (view.kind === "failed") return "GitHub 연결 상태를 확인하지 못함";
  if (view.github === "DISCONNECTED") return "GitHub 연결 안 됨";
  if (view.github === "REAUTH_REQUIRED") return "GitHub 연결됨 · 다시 확인 필요";
  return "GitHub 연결됨";
}

function HomeAccount({ view }: { view: HomeView }) {
  return (
    <section className="hcc-me" aria-label="현재 계정">
      <span className="hcc-tile" aria-hidden="true"><Ico name="user-circle" /></span>
      <div className="hcc-who">
        <p className="hcc-name">내 계정</p>
        <ul className="hcc-acct">
          <li><Ico name="circle-check" />Google 계정으로 로그인함</li>
          <li><Ico name="plug-connected" /><span>{accountGitHubText(view)}</span></li>
        </ul>
      </div>
    </section>
  );
}

function tileIcon(view: Extract<HomeView, { kind: "guide" }>): HomeIconName {
  if (view.github === "DISCONNECTED") return "link-off";
  if (view.github === "REAUTH_REQUIRED") return "alert-triangle";
  return "folder";
}

function HomeNow({ view, retry }: { view: HomeView; retry: () => void }) {
  const section = useRef<HTMLElement>(null);
  const retried = useRef(false);
  // [다시 불러오기]를 누른 뒤 조회가 끝나면 초점을 되돌린다. 다시 실패하면 같은 단추로, 성공하면 안내 제목으로 보낸다.
  // 조회하는 동안 사람이 초점을 다른 곳으로 옮겼으면 그대로 둔다(단추가 사라져 초점이 문서로 빠진 때만 되돌린다).
  useEffect(() => {
    if (!retried.current || view.kind === "loading") return;
    retried.current = false;
    const active = document.activeElement;
    if (active && active !== document.body && !section.current?.contains(active)) return;
    const target = section.current?.querySelector<HTMLElement>("[data-home-retry]") ?? section.current?.querySelector<HTMLElement>("#home-guide-title");
    target?.focus();
  }, [view.kind]);

  if (view.kind === "loading") {
    return (
      <section className="panel hcc-now" aria-labelledby="home-guide-title" ref={section}>
        <span className="hcc-tile" aria-hidden="true"><Ico name="refresh" /></span>
        <div role="status"><h1 className="hcc-wait" id="home-guide-title">홈 준비 상태를 확인하고 있습니다.</h1></div>
      </section>
    );
  }
  if (view.kind === "failed") {
    return (
      <section className="panel hcc-now" aria-labelledby="home-guide-title" ref={section}>
        <span className="hcc-tile warn" aria-hidden="true"><Ico name="alert" /></span>
        <div role="alert">
          <h1 id="home-guide-title">홈 준비 상태를 불러오지 못했습니다</h1>
          <p className="home-text">다시 불러와 주세요.</p>
        </div>
        <div className="hcc-go">
          <button type="button" className="btn btn-primary" data-home-retry data-home-main="retry" onClick={() => { retried.current = true; retry(); }}>
            <Ico name="refresh" />다시 불러오기
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="panel hcc-now" aria-labelledby="home-guide-title" ref={section}>
      <span className={view.github === "REAUTH_REQUIRED" ? "hcc-tile warn" : "hcc-tile"} aria-hidden="true"><Ico name={tileIcon(view)} /></span>
      <div>
        <p className="hcc-state home-status">{view.status}</p>
        {view.step !== null && (
          <ol className="steps" aria-label="연결 단계">
            {HOME_STEPS.map((item, index) => (
              <li key={item.step} className={item.step === view.step ? "on" : undefined} aria-current={item.step === view.step ? "step" : undefined}>
                <span className="step-n" aria-hidden="true">{index + 1}</span>{item.label}
              </li>
            ))}
          </ol>
        )}
        <h1 id="home-guide-title" tabIndex={-1}>{view.title}</h1>
        {view.description !== null && <p className="home-text">{view.description}</p>}
      </div>
      <div className="hcc-go"><HomeNowAction action={view.action} /></div>
    </section>
  );
}

function HomeNowAction({ action }: { action: HomeAction }) {
  if (action.kind === "link") return <Link className="btn btn-primary" href={action.href} data-home-main="action">{action.label}</Link>;
  // 지금은 할 수 없는 행동이다(GitHub 연결 시작을 막은 환경 등). 누를 수 없게 두고 이유를 단추 아래에 보이며 보조기기에도 연결한다.
  return (
    <>
      <button type="button" className="btn btn-primary" disabled aria-describedby="home-action-reason">{action.label}</button>
      <p className="home-why" id="home-action-reason">{action.reason}</p>
    </>
  );
}

/** 접어 두는 여섯 단계 안내. 접힘·펼침은 저장하지 않으며, 완료 여부도 표시하지 않는다. */
function HomeFold() {
  return (
    <details className="hcc-fold" data-testid="home-fold">
      <summary>
        <Ico name="list-numbers" />{HOME_FOLD_TITLE} <span className="hcc-count">{HOME_FOLD_STEPS.length}단계</span>
        <Ico name="chevron-down" className="hcc-chev" />
      </summary>
      <ol className="hcc-steps">
        {HOME_FOLD_STEPS.map((step, index) => (
          <li key={step.id}>
            <span className="hcc-n" aria-hidden="true">{index + 1}</span>
            <span className="hcc-t">{step.title}</span>
            <Link href={step.link.href} className="btn-link">{step.link.label}</Link>
          </li>
        ))}
      </ol>
      <p className="hcc-opt">
        <b>{HOME_CLAUDE_OPTION.title}</b>
        <span>{HOME_CLAUDE_OPTION.text}</span>
        <Link href={HOME_CLAUDE_OPTION.link.href} className="btn-link">{HOME_CLAUDE_OPTION.link.label}</Link>
      </p>
    </details>
  );
}
