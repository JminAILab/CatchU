"use client";
import Link from "next/link";
import type { ReactNode, RefObject } from "react";
import { routes } from "@/lib/routes";
import { Ico, type HomeIconName } from "./home-icons";
import { previewButtonLabel, type PreviewMode } from "./home-preview-playback";
import { DescriptionStage, DetailStage, FlowStage, NotesStage, PdfStage, TextStage } from "./home-preview-stages";
import { useHomePreviews } from "./use-home-previews";

/** 스스로 움직이는 핵심 미리보기(구역마다 하나). 나머지 미리보기는 늘 정지 화면이다. */
export const KEY_PREVIEWS = ["hd-notes", "hd-text", "hd-flow"] as const;

type Play = { modes: Record<string, PreviewMode>; toggle: (id: string) => void };

/**
 * 홈의 기능 미리보기 세 구역(시안 2026-12-02 홈). 구역마다 제목·설명·바로가기와 미리보기 그림을 둔다.
 * 그림은 조작되지 않는 예시이며(`aria-hidden`·`inert`), 화면 낭독기에는 미리보기 이름과 설명만 읽힌다.
 */
export function HomePreviews({ root }: { root: RefObject<HTMLElement | null> }) {
  const play = useHomePreviews(root, KEY_PREVIEWS);
  return (
    <>
      <Section id="hd-h-catch" icon="notes" title="캐치카드 정리" text="저장소별 폴더에서 캐치카드를 골라 근거를 확인하고, 내 말로 설명을 덧붙입니다."
        href={routes.assets} go="내 자산으로 가기" grid="hd-grid g-catch">
        <Preview id="hd-notes" big name="폴더와 포스트잇" text="저장소 폴더에서 캐치카드의 공개 여부와 불일치 표시를 확인합니다." play={play}><NotesStage /></Preview>
        <Preview id="hd-detail" name="캐치카드 상세" text="근거를 읽고 공개 여부를 고릅니다."><DetailStage /></Preview>
        <Preview id="hd-desc" name="작성자 설명" text="내 말로 쓴 설명을 저장합니다."><DescriptionStage /></Preview>
      </Section>
      <Section id="hd-h-mat" icon="file-text" title="텍스트·PDF 자료 준비" text="발행에 함께 담을 글과 PDF를 미리 저장해 둡니다."
        href={routes.materials} go="자료 준비하기" grid="hd-grid g-pair">
        <Preview id="hd-text" name="텍스트 자료" text="제목과 본문을 쓰고 저장합니다." play={play}><TextStage /></Preview>
        <Preview id="hd-pdf" name="PDF 자료" text="PDF를 올리고 원본을 다시 열어 봅니다." stage="hd-stage fill"><PdfStage /></Preview>
      </Section>
      <Section id="hd-h-preset" icon="send" title="프리셋·발행" text="자료를 골라 순서를 정해 프리셋으로 저장한 뒤, 그 프리셋으로 발행해 전달할 주소를 받습니다."
        href={routes.presets} go="프리셋으로 가기" grid="hd-grid">
        <Preview id="hd-flow" big name="자료 선택에서 발행까지" text="자료 선택, 순서 변경, 프리셋 저장, 발행의 네 단계입니다. 저장만으로는 발행되지 않습니다." play={play}><FlowStage /></Preview>
      </Section>
    </>
  );
}

function Section({ id, icon, title, text, href, go, grid, children }: {
  id: string; icon: HomeIconName; title: string; text: string; href: string; go: string; grid: string; children: ReactNode;
}) {
  return (
    <section className="hd-sec" aria-labelledby={id}>
      <div className="hd-head">
        <div>
          <h2 id={id}><Ico name={icon} />{title}</h2>
          <p>{text}</p>
        </div>
        <Link href={href} className="btn btn-line">{go}</Link>
      </div>
      <div className={grid}>{children}</div>
    </section>
  );
}

function Preview({ id, name, text, big = false, stage = "hd-stage", play, children }: {
  id: string; name: string; text: string; big?: boolean; stage?: string;
  /** 넘기면 재생 단추가 있는 핵심 미리보기다. */
  play?: Play;
  children: ReactNode;
}) {
  const mode: PreviewMode = play?.modes[id] ?? "idle";
  const className = ["hd-demo", big ? "big" : "", mode !== "idle" ? "is-on" : "", mode === "paused" ? "is-paused" : ""].filter(Boolean).join(" ");
  return (
    <figure className={className} id={id} data-mode={play ? mode : undefined}>
      <figcaption className="hd-cap">
        <span className="hd-capt"><b>{name}</b><span>{text}</span></span>
        <span className="hd-tag"><Ico name="eye" />기능 미리보기</span>
        {play && <span className="hd-st" hidden={mode !== "paused"}>일시정지됨</span>}
        {play && (
          <button type="button" className="hd-play" aria-label={previewButtonLabel(name, mode)} onClick={() => play.toggle(id)}>
            <Ico name={mode === "play" ? "player-pause" : "player-play"} />
          </button>
        )}
      </figcaption>
      <div className={stage} aria-hidden="true" inert>{children}</div>
    </figure>
  );
}
