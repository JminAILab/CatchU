"use client";

import { useEffect, useRef, useState } from "react";
import { copyText } from "@/lib/copy-text";
import { api } from "@/lib/api";
import {
  confirmDisconnect, copyConnectionUrl, type ConnectionNotice, type CopyResult, type DisconnectPhase,
} from "./claude-connection";
import { ClaudeConnectionView } from "./claude-connection-view";
import { useConnectionLookup } from "./use-connection-lookup";

/**
 * 연결 관리 화면(`/profile/claude`, BR7.5). 상태와 MCP 주소 복사, 확인 뒤 전체 해제를 둔다.
 * 해제 버튼은 상태와 상관없이 둔다. 연결 행이 없어도(NONE) 승인만 하고 교환하지 않은 코드를 지울 수 있고, 반복해도 204다(BR7.2).
 *
 * 초점(#680): 해제 확인은 화면 안에 끼워 넣는 상자이고, 열리면 [전체 연결 해제] 버튼이, 닫히면 확인 버튼이 화면에서 사라진다.
 * 그대로 두면 초점이 문서로 빠지므로 열릴 때는 [취소]로, 취소·실패로 닫힐 때는 [전체 연결 해제]로 옮긴다.
 * 해제에 성공하면 상태를 다시 읽는 동안 그 버튼도 사라지므로 화면에 남는 완료 안내로 옮긴다.
 */
export function ClaudeConnectionPanel() {
  const { lookup, reload } = useConnectionLookup();
  const [phase, setPhase] = useState<DisconnectPhase>("idle");
  const [notice, setNotice] = useState<ConnectionNotice | null>(null);
  const [copyResult, setCopyResult] = useState<CopyResult | null>(null);
  const disconnectRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const previousPhase = useRef<DisconnectPhase>(phase);

  useEffect(() => {
    const before = previousPhase.current;
    previousPhase.current = phase;
    if (before === phase) return;
    if (phase === "confirming") cancelRef.current?.focus();
    else if (phase === "idle") (notice?.tone === "done" ? noticeRef : disconnectRef).current?.focus();
  }, [phase, notice]);

  const copy = () => {
    if (lookup?.kind !== "loaded") return;
    // 같은 결과가 이어져도 안내 글자가 새로 들어가야 화면 낭독기가 다시 읽는다.
    setCopyResult(null);
    void copyConnectionUrl((text) => copyText(navigator.clipboard, text), lookup.status.mcpUrl, setCopyResult);
  };
  const confirm = () => confirmDisconnect({
    member: (path, request) => api.member(path, request),
    setPhase,
    setNotice,
    reload,
  });

  return (
    <ClaudeConnectionView lookup={lookup} phase={phase} notice={notice} copyResult={copyResult} onCopy={copy}
      onOpen={() => { setNotice(null); setPhase("confirming"); }} onConfirm={() => { void confirm(); }}
      onCancel={() => setPhase("idle")} onRetry={reload}
      disconnectRef={disconnectRef} cancelRef={cancelRef} noticeRef={noticeRef} />
  );
}
