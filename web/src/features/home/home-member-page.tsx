"use client";
import Link from "next/link";
import { LoadingState, LookupFailedState } from "@/components/status/status";
import { MemberStartGuide } from "@/features/start-guide/member-start-guide";
import { usePcLayout } from "@/lib/pc-layout";
import { useCarryMainFocus } from "./use-carry-main-focus";
import type { HomeAction } from "./home-readiness";
import { HomeGuide } from "./home-guide";
import { HomePc } from "./home-pc";
import { useHomeReadiness } from "./use-home-readiness";
import styles from "./home.module.css";

/**
 * 로그인 후 홈(H-01, #155). (member) layout의 회원 가드 안에서만 쓴다.
 * 조회 중·조회 실패는 연결 안내를 보이지 않고 각각의 상태로 표시한다(홈 흐름 초안 §6.2).
 * 홈에는 분석 상태·결과·집계를 두지 않는다(초안 §5.1).
 * 760px 이상은 시안 2026-12-02의 PC 홈(`home-pc.tsx`)을, 그보다 좁으면 아래의 기존 홈을 그린다. 두 화면은 같은 조회 결과(`view`)를 쓴다.
 */
export function HomeMemberPage() {
  const { view, retry } = useHomeReadiness();
  const pc = usePcLayout();
  useCarryMainFocus(pc);
  if (pc) return <HomePc view={view} retry={retry} />;
  return (
    <>
      <h1 className={styles.lead}>GitHub 기록을 나의 경험으로 정리해 보세요.</h1>
      {/* 12월 intent U2: 회원 홈 위쪽의 고정 여섯 단계 시작 안내(BR8.1). 조회 상태와 관계없이 늘 보인다. */}
      <MemberStartGuide />
      {view.kind === "loading" && <LoadingState>홈 준비 상태를 확인하고 있습니다.</LoadingState>}
      {view.kind === "failed" && (
        // 연결 상태와 접수 이력 중 어느 조회가 실패해도 같은 안내다. GitHub 연결 실패로 읽히지 않게 홈 준비 상태라고 쓴다(문구는 제안).
        // 감싼 칸은 배치에 끼어들지 않는다(display: contents). 폭이 바뀔 때 [다시 불러오기]의 초점을 이어 주는 표시다.
        <div style={{ display: "contents" }} data-home-main="retry">
          <LookupFailedState title="홈 준비 상태를 불러오지 못했습니다" onRetry={retry}>
            다시 불러와 주세요.
          </LookupFailedState>
        </div>
      )}
      {view.kind === "guide" && (
        <HomeGuide status={view.status} step={view.step} title={view.title} description={view.description}
          action={<HomeActionButton action={view.action} />} />
      )}
      <p className={styles.note}>결과 확인과 공개 선택은 별도입니다.</p>
    </>
  );
}

function HomeActionButton({ action }: { action: HomeAction }) {
  if (action.kind === "link") return <Link className={styles.primaryLink} href={action.href} data-home-main="action">{action.label}</Link>;
  // 지금은 할 수 없는 행동이다(GitHub 연결 시작을 막은 환경 등). 누를 수 없게 두고, 이유를 버튼 옆에 보이며 보조기기에도 연결한다.
  return (
    <>
      <button type="button" className={styles.unavailableButton} disabled aria-describedby="home-action-reason">
        {action.label}
      </button>
      <p id="home-action-reason" className={styles.unavailableReason}>{action.reason}</p>
    </>
  );
}
