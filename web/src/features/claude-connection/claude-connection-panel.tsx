"use client";

import { useEffect, useRef, useState } from "react";
import { copyText } from "@/lib/copy-text";
import { api } from "@/lib/api";
import {
  CONNECTION_TEXT, confirmDisconnect, copyConnectionUrl, type ConnectionNotice, type CopyResult, type DisconnectPhase,
} from "./claude-connection";
import { ClaudeConnectionView } from "./claude-connection-view";
import { useConnectionLookup } from "./use-connection-lookup";

/**
 * 연결 관리 화면(`/profile/claude`, BR7.5). 상태와 MCP 주소 복사, 확인 뒤 전체 해제를 둔다.
 * 해제 버튼은 상태와 상관없이 둔다. 연결 행이 없어도(NONE) 승인만 하고 교환하지 않은 코드를 지울 수 있고, 반복해도 204다(BR7.2).
 *
 * 초점(#680): 해제 확인은 화면 안에 끼워 넣는 상자다. 열릴 때는 초점을 옮기지 않고 [전체 연결 해제]에 둔다.
 * 방금 넣은 버튼으로 초점을 옮기면 NVDA의 탐색 위치가 따라오지 않아, 초점은 [취소]인데 Enter가 [해제하기]를 누른 일이 있었다.
 * 상자가 닫히면(취소·성공·실패) 그 안에 있던 초점을 [전체 연결 해제]로 되돌린다.
 * 해제하지 않고 닫으면(취소·Esc·버튼 다시 누르기) 「연결 해제를 취소했습니다」를 낭독 자리에 넣는다. 버튼을 다시 눌러 닫을 때는 초점이 그대로라 이 안내가 없으면 아무것도 들리지 않았다.
 * 해제에 성공한 뒤에는 상태를 다시 읽는 중이든 그 조회가 실패했든, 완료 안내가 지워졌든 이 버튼을 화면에 남긴다(disconnected).
 */
export function ClaudeConnectionPanel() {
  const { lookup, reload } = useConnectionLookup();
  const [phase, setPhase] = useState<DisconnectPhase>("idle");
  const [notice, setNotice] = useState<ConnectionNotice | null>(null);
  const [copyResult, setCopyResult] = useState<CopyResult | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const disconnectRef = useRef<HTMLButtonElement>(null);
  const previousPhase = useRef<DisconnectPhase>(phase);

  useEffect(() => {
    const before = previousPhase.current;
    previousPhase.current = phase;
    if (before !== "idle" && phase === "idle") disconnectRef.current?.focus();
  }, [phase]);

  const copy = () => {
    if (lookup?.kind !== "loaded") return;
    // 같은 결과가 이어져도 안내 글자가 새로 들어가야 화면 낭독기가 다시 읽는다.
    setCopyResult(null);
    void copyConnectionUrl((text) => copyText(navigator.clipboard, text), lookup.status.mcpUrl, setCopyResult);
  };
  const cancel = () => { setPhase("idle"); setNotice({ tone: "info", text: CONNECTION_TEXT.cancelled }); };
  const confirm = () => confirmDisconnect({
    member: (path, request) => api.member(path, request),
    setPhase,
    setNotice: (next) => { setNotice(next); if (next?.tone === "done") setDisconnected(true); },
    reload,
  });

  return (
    <ClaudeConnectionView lookup={lookup} phase={phase} notice={notice} copyResult={copyResult} onCopy={copy}
      onOpen={() => { if (phase === "idle") { setNotice(null); setPhase("confirming"); } else if (phase === "confirming") cancel(); }} onConfirm={() => { void confirm(); }}
      onCancel={cancel} onRetry={reload}
      keepDisconnect={disconnected} disconnectRef={disconnectRef} />
  );
}
