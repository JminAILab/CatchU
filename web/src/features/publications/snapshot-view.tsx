"use client";

import { Fragment, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { TabStrip } from "@/components/tab-strip/tab-strip";
import { splitSections, type Section } from "@/lib/author-description-sections";
import { evidenceRepositoryOf, isOwnCommitLink, ownCommitsOf, type OwnCommit } from "@/lib/github-link-name";
import { isGithubSourceUrl, splitGithubLinks, type TextSegment } from "@/lib/github-source-url";
import { FOLD_AUTHORED, FOLD_GENERATED, FoldText, FoldVisibleContext } from "./fold-text";
import { GithubLink } from "./github-link";
import { orderedItems, pdfPageCount, type CatchSnapshot, type PublishedItem, type PublishedSnapshot, type TextMaterialSnapshot } from "./publications-api";
import { PublishedPdfItem, type PdfCopySource } from "./published-pdf-item";
import styles from "./publications.module.css";
import design from "./publication-design.module.css";

/**
 * 사본 안 강조 범위(C-11 evidence-highlight). `fieldPath`는 C-07 사본 안 경로(`workFacts[0]`·`authorDescription`·`body` 등),
 * `[charStart, charEnd)`는 그 문자열의 UTF-16 코드 단위다. 받은 사람 화면이 `showEvidence`로 받은 위치를 대조해 넘긴다.
 */
export type SnapshotHighlight = { publishedItemId: string; fieldPath: string; charStart: number; charEnd: number };

/** 사본 항목 요소의 id. 받은 사람 화면이 근거 위치로 옮길 때 이 id로 찾아 초점을 둔다. */
export const publishedItemDomId = (publishedItemId: string) => `published-item-${publishedItemId}`;

type Range = { start: number; end: number } | null;

const rangeFor = (highlight: SnapshotHighlight | null, fieldPath: string): Range =>
  highlight !== null && highlight.fieldPath === fieldPath ? { start: highlight.charStart, end: highlight.charEnd } : null;

/** 글자 `text`가 전체 문자열의 `offset`부터 시작할 때, 강조 범위와 겹치는 부분을 `<mark>`로 감싼다. */
function marked(text: string, range: Range, offset: number, key: number): ReactNode {
  if (range === null) return <Fragment key={key}>{text}</Fragment>;
  const start = Math.max(range.start - offset, 0);
  const end = Math.min(range.end - offset, text.length);
  if (start >= end) return <Fragment key={key}>{text}</Fragment>;
  return (
    <Fragment key={key}>
      {text.slice(0, start)}
      <mark className={styles.highlight} data-testid="snapshot-highlight">{text.slice(start, end)}</mark>
      {text.slice(end)}
    </Fragment>
  );
}

/** 자동 링크 없이 React 텍스트로만 그린다(NFR1.10). 강조 범위가 있으면 그 부분만 `<mark>`다. */
function PlainText({ text, range }: { text: string; range: Range }) {
  return <>{marked(text, range, 0, 0)}</>;
}

/**
 * 링크를 이름으로 그릴 때의 근거 저장소(새 Catch BR2.4)와 표지 판정에 쓰는 본인 커밋 목록(NC2 BR4.1).
 * null이면 그대로 주소 전체를 보이고 표지도 없다(텍스트 자료 본문, AC2.2.9·NC2 BR4.7).
 */
type LinkNames = { evidenceRepository: string | null; ownCommits: readonly OwnCommit[] } | null;

const OWN_COMMIT_MARK = "이 작업의 본인 커밋";

/**
 * 「이 작업의 본인 커밋」 표지(NC2 BR4.4·BR4.5). 링크 요소가 닫힌 바로 뒤의 형제 글자 요소이고 누르는 것이 아니다.
 * tabIndex·role·aria-hidden을 두지 않아 글자로 읽히고 초점을 받지 않는다(NFR6.1). 저장된 글에 없는 글자라 강조 위치 세기에 들지 않는다.
 */
const ownCommitMark = (url: string, names: LinkNames): ReactNode =>
  names !== null && names.ownCommits.length > 0 && isOwnCommitLink(url, names.ownCommits)
    ? <span className={styles.ownCommitMark} data-testid="own-commit-mark">{OWN_COMMIT_MARK}</span> : null;

function linkedSegments(segments: TextSegment[], range: Range, names: LinkNames): ReactNode[] {
  let offset = 0;
  return segments.map((segment, index) => {
    const start = offset;
    // 위치는 원래 주소 길이(UTF-16)로 센다. 이름이 짧아져도 뒤 글자의 위치는 바뀌지 않는다(BR2.6).
    const length = segment.kind === "text" ? segment.text.length : segment.url.length;
    offset += length;
    if (segment.kind === "text") return marked(segment.text, range, start, index);
    const anchor = names !== null ? <GithubLink url={segment.url} evidenceRepository={names.evidenceRepository} /> : (
      <a href={segment.url} target="_blank" rel="noopener noreferrer" data-testid="snapshot-github-link">
        {segment.url}<span className="visually-hidden"> (새 탭)</span></a>
    );
    // 링크 글자와 겹치는 강조는 주소를 쪼개지 않고 링크 전체를 감싼다. 표지는 강조 밖, 링크 바로 뒤다(NC2 BR4.4).
    const overlaps = range !== null && range.start < start + length && range.end > start;
    return (
      <Fragment key={index}>
        {overlaps ? <mark className={styles.highlight} data-testid="snapshot-highlight">{anchor}</mark> : anchor}
        {ownCommitMark(segment.url, names)}
      </Fragment>
    );
  });
}

/**
 * 자유 문장을 React 텍스트로 그리되 GitHub 주소만 새 탭 링크로 바꾼다(#416 Q1 B, NFR1.10·NFR1.11).
 * 텍스트 자료 본문과 Catch 작성자 설명에만 쓴다. AI 설명 초안·제목에는 쓰지 않는다(OQ-U4-NFR-3).
 * `names`를 주면 링크 글자를 링크 이름으로 그린다(작성자 설명만, 새 Catch BR2.1). 주지 않으면 지금처럼 주소 전체다.
 */
export function LinkedText({ text, testId, range = null, names = null }: { text: string; testId?: string; range?: Range; names?: LinkNames }) {
  return <p className={styles.freeText} data-testid={testId}>{linkedSegments(splitGithubLinks(text), range, names)}</p>;
}

/**
 * 저장된 글 전체의 강조 범위를 칸 안 범위로 바꾼다(BR7.5). 칸 글과 겹치는 부분만 남기고, 칸 제목 줄·칸 사이 빈 줄에만 걸치면 없다.
 * 이은 칸은 저장된 글 안에서 한 덩어리가 아니므로 강조하지 않는다(FR1.6 한계).
 */
function sectionRange(range: Range, section: Section): Range {
  if (range === null || section.joined) return null;
  const start = Math.max(range.start, section.start);
  const end = Math.min(range.end, section.start + section.text.length);
  return start < end ? { start: start - section.start, end: end - section.start } : null;
}

/** 칸 제목 h5는 상수에서만 온다. 저장된 「더 쓰기」는 다른 칸과 함께일 때 「덧붙인 말」로 보인다(BR7.2). */
const sectionHeading = (section: Section) => section.title === "더 쓰기" ? "덧붙인 말" : section.title;

/**
 * Catch 사본의 작성자 설명(새 Catch BR7.1~BR7.3). 글이 있는 칸만 h5 칸 제목과 그리고 빈 칸은 h5째 그리지 않는다.
 * 「더 쓰기」 하나뿐이면(옛 자유 글 포함) h5 없이 지금처럼 글만 그린다. 글이 없으면 「작성자 설명이 없습니다.」다.
 */
function AuthorDescriptionView({ text, range, evidenceRepository, ownCommits }: {
  text: string | null; range: Range; evidenceRepository: string | null; ownCommits: readonly OwnCommit[];
}) {
  const sections = useMemo(() => splitSections(text), [text]);
  if (sections.length === 0) return <p className={styles.muted}>작성자 설명이 없습니다.</p>;
  const names = { evidenceRepository, ownCommits };
  if (sections.length === 1 && sections[0].title === "더 쓰기") {
    return <LinkedText text={sections[0].text} range={sectionRange(range, sections[0])} names={names} />;
  }
  return (
    <>
      {sections.map((section) => (
        <div key={section.title} className={styles.descriptionSection} data-testid="snapshot-description-section">
          <h5 className={styles.sectionTitle}>{sectionHeading(section)}</h5>
          <LinkedText text={section.text} range={sectionRange(range, section)} names={names} />
        </div>
      ))}
    </>
  );
}

const EMPTY_FACTS = "기록에서 확인된 작업 사실이 없습니다.";

/**
 * 작성 시점 글(새 Catch NC2 BR3.2). 사본의 "YYYY-MM"은 이미 한국 시간이라 시간대를 다시 계산하지 않고, 달의 앞 0을 뺀다.
 * "2026-11" → 「2026년 11월에 마지막으로 고침」, "2027-01" → 「2027년 1월에 마지막으로 고침」.
 */
export const editedMonthText = (month: string): string => `${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월에 마지막으로 고침`;

/** 강조가 「근거 자세히 보기」 안(본인 기여·근거 목록)을 가리키는지. 그 안을 가리키면 접힌 칸을 펼친다(#488). */
export const isInEvidenceDetails = (highlight: SnapshotHighlight | null): boolean =>
  highlight !== null && (highlight.fieldPath === "subjectContribution" || highlight.fieldPath.startsWith("evidence["));

/** 사람이 마지막으로 접고 편 상태와 그때의 강조. 처음에는 접혀 있다. */
export type EvidenceToggle = { readonly open: boolean; readonly at: SnapshotHighlight | null };
export const INITIAL_EVIDENCE_TOGGLE: EvidenceToggle = { open: false, at: null };

/**
 * 「근거 자세히 보기」가 펼쳐져 있는지(#488). 사람이 접고 편 뒤로 새 강조가 그 안을 가리키면 펼치고, 아니면 사람이 고른 상태를 따른다.
 * 강조 객체는 근거 단추를 누를 때마다 새로 만들어지므로(`resolveEvidenceTarget`) 같은 근거를 다시 눌러도 다시 펼친다.
 * 그리는 그 차례에 정해지므로 화면이 강조된 `<mark>`로 스크롤할 때 이미 펼쳐져 있다.
 */
export const evidenceDetailsOpen = (toggle: EvidenceToggle, highlight: SnapshotHighlight | null): boolean =>
  isInEvidenceDetails(highlight) && toggle.at !== highlight ? true : toggle.open;

/**
 * Catch 사본. 위에서부터 (저장소 줄) → 불일치 표지 → AI 설명 초안 → 작성자 설명 → 기록에서 확인한 내용이다(#488, 면접관이 한 일과 그 이유를 먼저 본다).
 * 세 칸은 다른 표지로 나눈다(BR1.3·BR4.3·BR7.5). 기록 가운데 작업 사실은 펼쳐 두고, 본인 기여와 근거 목록은 「근거 자세히 보기」에 접는다.
 * 새 Catch NC2 선택 칸 셋(BR3.1~BR3.4)은 칸마다 따로 있는지 보고, 없으면(옛 사본) 그리지 않는다. 모두 React 텍스트로만 그린다(NFR5.1).
 * 저장소 줄은 이 부품 맨 위에 두어 제목(h3, `PublishedSnapshotView`) 바로 아래·불일치 표지 위에 온다.
 * 긴 글은 높이만 줄여 접는다(#607): AI 설명 초안·작업 사실 목록은 12줄 초과 시 6줄, 작성자 설명은 18줄 초과 시 12줄. 강조가 가리키는 글은 펼친다.
 * 「이 기록으로 알 수 없는 것」과 「근거 자세히 보기」는 접는 틀 밖에 그대로 둔다. `title`은 접기 단추의 화면 낭독기 이름에만, `foldId`는 접는 글 상자의 id 앞부분에만 쓴다.
 */
function CatchSnapshotView({ snapshot, highlight, title, foldId }: { snapshot: CatchSnapshot; highlight: SnapshotHighlight | null; title: string; foldId: string }) {
  const [toggle, setToggle] = useState<EvidenceToggle>(INITIAL_EVIDENCE_TOGGLE);
  const open = evidenceDetailsOpen(toggle, highlight);
  // 본인 커밋 목록은 사본을 받을 때 한 번 만들고 링크마다 견준다(NC2 성능 설계 「화면 계산」).
  const ownCommits = useMemo(() => ownCommitsOf(snapshot.evidence), [snapshot.evidence]);
  return (
    <div className={styles.snapshotBody}>
      {snapshot.repositoryName !== undefined && (
        <p className={styles.small} data-testid="snapshot-catch-repository">{snapshot.repositoryName}</p>
      )}
      {snapshot.mismatch && <p className={styles.warningBadge} data-testid="snapshot-catch-mismatch">불일치 표시됨</p>}
      {/* Catch 개편 CR3 BR7.1(2026-11-08 팀장 결정): AI 설명 초안이 없으면(null) 칸을 그리지 않는다. 사본에는 만든 초안만 담기므로 없음과 실패를 가르지 않는다. */}
      {snapshot.aiDraft !== null && (
        <section className={styles.snapshotSection} data-testid="snapshot-catch-ai-draft">
          <h4>AI 설명 초안</h4>
          <FoldText id={`${foldId}-ai-draft`} limit={FOLD_GENERATED} label={`${title} AI 설명 초안`}>
            <p className={styles.freeText}>{snapshot.aiDraft}</p>
          </FoldText>
        </section>
      )}
      <section className={styles.snapshotSection} data-testid="snapshot-catch-description">
        {/* NC2 BR3.2: 작성 시점은 h4 안에 두어 화면 낭독기가 제목과 함께 읽는다. */}
        <h4>작성자 설명{snapshot.authorDescriptionEditedMonth !== undefined && (
          <>{" "}<span className={styles.small} data-testid="snapshot-catch-description-edited">{editedMonthText(snapshot.authorDescriptionEditedMonth)}</span></>
        )}</h4>
        <FoldText id={`${foldId}-description`} limit={FOLD_AUTHORED} label={`${title} 작성자 설명`} reveal={highlight?.fieldPath === "authorDescription" ? highlight : null}>
          <AuthorDescriptionView text={snapshot.authorDescription} range={rangeFor(highlight, "authorDescription")}
            evidenceRepository={evidenceRepositoryOf(snapshot.evidence.map((evidence) => evidence.sourceUrl))} ownCommits={ownCommits} />
        </FoldText>
      </section>
      <section className={styles.snapshotSection} data-testid="snapshot-catch-facts">
        <h4>기록에서 확인한 내용</h4>
        {snapshot.workFacts.length > 0
          ? (
            <FoldText id={`${foldId}-facts`} limit={FOLD_GENERATED} label={`${title} 기록에서 확인한 내용`} reveal={highlight?.fieldPath.startsWith("workFacts[") ? highlight : null}>
              <ul>{snapshot.workFacts.map((fact, index) => <li key={index}><PlainText text={fact} range={rangeFor(highlight, `workFacts[${index}]`)} /></li>)}</ul>
            </FoldText>
          )
          : <p className={styles.muted}>{EMPTY_FACTS}</p>}
        {/* NC2 BR3.3: 작업 사실 바로 아래, 접힘 밖에 펼친 채 둔다. 항목은 사본 순서 그대로이고 PR 번호·식별값을 링크로 만들지 않는다. */}
        {snapshot.workLimits !== undefined && (
          <div data-testid="snapshot-catch-work-limits">
            <strong>이 기록으로 알 수 없는 것</strong>
            <ul>{snapshot.workLimits.map((limit, index) => <li key={index}>{limit}</li>)}</ul>
          </div>
        )}
        <details className={styles.evidenceDetails} data-testid="snapshot-catch-evidence-details" open={open}
          onToggle={(event) => {
            const next = event.currentTarget.open;
            setToggle((previous) => (previous.open === next && previous.at === highlight ? previous : { open: next, at: highlight }));
          }}>
          <summary>근거 자세히 보기</summary>
          <p><strong>본인 기여:</strong> {snapshot.subjectContribution
            ? <PlainText text={snapshot.subjectContribution} range={rangeFor(highlight, "subjectContribution")} />
            : "제공된 기여 설명이 없습니다."}</p>
          {snapshot.evidence.length > 0 && (
            <ul className={styles.evidenceList} data-testid="snapshot-catch-evidence">
              {snapshot.evidence.map((evidence, index) => (
                <li key={index}>
                  {isGithubSourceUrl(evidence.sourceUrl)
                    ? <a href={evidence.sourceUrl} target="_blank" rel="noopener noreferrer" data-testid="snapshot-evidence-link">
                      GitHub 근거 열기<span className="visually-hidden"> (새 탭)</span></a>
                    : <span>{evidence.sourceUrl}</span>}
                  <span className={styles.muted}> · 판본 {evidence.sourceRevision}</span>
                  {evidence.representedFacts.length > 0 && (
                    <ul>{evidence.representedFacts.map((fact, factIndex) => (
                      <li key={factIndex}><PlainText text={fact} range={rangeFor(highlight, `evidence[${index}].representedFacts[${factIndex}]`)} /></li>
                    ))}</ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </details>
      </section>
    </div>
  );
}

/** 텍스트 자료 본문은 지원자가 쓴 글이라 18줄 초과 시 12줄로 접는다(#607). */
function TextMaterialSnapshotView({ snapshot, highlight, title, foldId }: { snapshot: TextMaterialSnapshot; highlight: SnapshotHighlight | null; title: string; foldId: string }) {
  return (
    <div className={styles.snapshotBody}>
      <FoldText id={`${foldId}-body`} limit={FOLD_AUTHORED} label={`${title} 본문`} reveal={highlight?.fieldPath === "body" ? highlight : null}>
        <LinkedText text={snapshot.body} testId="snapshot-text-body" range={rangeFor(highlight, "body")} />
      </FoldText>
    </div>
  );
}

const KIND_LABELS: Record<PublishedItem["itemKind"], string> = { CATCH: "캐치카드", TEXT_MATERIAL: "텍스트 자료", PDF_MATERIAL: "PDF 자료" };

/** 한 프리셋의 사본 묶음(탭 하나). */
export type PresetGroup = { readonly ordinal: number; readonly name: string; readonly items: readonly PublishedItem[] };

/**
 * 사본 항목을 프리셋 순번(`presetOrdinal`) 오름차순으로 묶는다(발행 프리셋 U3 BR2.1). 묶음 안은 `position` 오름차순이고,
 * 탭 이름은 묶음의 첫 항목(가장 작은 `position`) 이름이다. 같은 순번에 이름이 섞여 와도 응답을 거부하지 않고 첫 항목 이름을 쓴다(U3 NFR 요구 검토 Minor 1).
 * 같은 자료의 사본이 두 프리셋에 있으면 두 묶음에 각각 든다(BR2.3, `publishedItemId`가 다르다).
 */
export function groupByPreset(snapshot: PublishedSnapshot): PresetGroup[] {
  const byOrdinal = new Map<number, PublishedItem[]>();
  for (const item of orderedItems(snapshot)) {
    const items = byOrdinal.get(item.presetOrdinal);
    if (items) items.push(item);
    else byOrdinal.set(item.presetOrdinal, [item]);
  }
  // Map을 펼칠 때 `[...map]` 대신 Array.from을 쓴다(시험이 쓰는 기본 변환 대상에서는 펼침이 반복자를 읽지 않는다).
  return Array.from(byOrdinal.entries()).sort(([a], [b]) => a - b).map(([ordinal, items]) => ({ ordinal, name: items[0].presetName, items }));
}

/** 출처 이동으로 탭이 바뀌었을 때의 알림(BR4.2). `seq`가 바뀌면 같은 글이어도 알림을 다시 그린다. */
export type TabNotice = { readonly ordinal: number; readonly presetName: string; readonly seq: number };

/** 탭 줄 `idPrefix`. 탭·패널 id는 `publication-snapshot-tab-(순번)`·`publication-snapshot-panel-(순번)`이고 이름을 넣지 않는다(NFR3.2). */
const SNAPSHOT_TABS_ID = "publication-snapshot";

/** 좁은 화면에서 출처로 옮겨 간 항목 맨 앞에 두는 돌아가기 줄(#615). 받은 사람 화면만 넘긴다. */
export type SnapshotReturnBar = { readonly publishedItemId: string; readonly onReturn: () => void };

export const RETURN_BUTTON_TEXT = "보던 곳으로 돌아가기";

/**
 * 「보던 곳으로 돌아가기」 줄(#615, 2026-11-25 팀장 결정). 옮겨 간 자료 항목의 첫 자식이라 항목에 놓인 초점에서 Tab 한 번에 닿고,
 * 그 항목이 화면에 있는 동안 화면 위쪽에 붙는다(CSS). 「접기」 줄은 아래쪽에 붙으므로 서로 겹치지 않는다. 닫는 단추는 없다.
 * 이름은 출발한 곳(AI 요약·질의응답·JD 요약)과 상관없이 하나다. 줄이 지워질 때 초점이 이 단추에 남아 있으면 항목으로 넘긴다:
 * 넘기지 않으면 초점이 문서 맨 위로 떨어진다(폭이 넓어져 줄을 그리지 않게 될 때).
 */
function ReturnBar({ onReturn }: { onReturn: () => void }) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = bar.current;
    return () => {
      if (element !== null && element.contains(document.activeElement)) element.parentElement?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div ref={bar} className={styles.returnBar} data-testid="snapshot-return-bar">
      <button type="button" className={styles.returnButton} onClick={onReturn}>{RETURN_BUTTON_TEXT}</button>
    </div>
  );
}

function SnapshotItemView({ item, highlight, pdfSource, onReturn }: {
  item: PublishedItem; highlight: SnapshotHighlight | null; pdfSource?: (publishedItemId: string) => PdfCopySource;
  /** 이 항목이 돌아가기 줄을 둘 항목일 때만 있다. */
  onReturn?: () => void;
}) {
  const own = highlight !== null && highlight.publishedItemId === item.publishedItemId ? highlight : null;
  // 접는 글 상자의 id 앞부분(#607). 항목 요소의 id(`published-item-…`)와 앞부분이 겹치지 않게 따로 짓는다.
  const foldId = `snapshot-fold-${item.publishedItemId}`;
  return (
    <li id={publishedItemDomId(item.publishedItemId)} tabIndex={-1} className={`${styles.snapshotItem} ${design.snapshotItem}`}
      data-testid="snapshot-item" data-kind={item.itemKind} data-highlighted={own !== null || undefined}>
      {onReturn !== undefined && <ReturnBar onReturn={onReturn} />}
      <h3 className={styles.snapshotTitle}><span className={styles.kindBadge}>{KIND_LABELS[item.itemKind]}</span> {item.title}</h3>
      {item.itemKind === "CATCH" ? <CatchSnapshotView snapshot={item.snapshot} highlight={own} title={item.title} foldId={foldId} />
        : item.itemKind === "TEXT_MATERIAL" ? <TextMaterialSnapshotView snapshot={item.snapshot} highlight={own} title={item.title} foldId={foldId} />
        : <PublishedPdfItem title={item.title} pageCount={pdfPageCount(item)} pages={item.pdfPages ?? []} highlight={own}
          source={pdfSource?.(item.publishedItemId)} foldId={foldId} />}
    </li>
  );
}

/**
 * 발행본 사본(C-10 `readSnapshot` 결과)을 프리셋 탭으로 나눠 보인다(발행 프리셋 U3 흐름 1, M5·M6). 작성자 발행본 상세와 받은 사람 화면이 같은 표시를 쓴다.
 *
 * - 「발행본 자료」 아래 알림 칸(`aria-live="polite"`, 출처 이동으로 탭이 바뀌었을 때만 글) → 탭 줄(이름 「발행본 자료」, 프리셋이 하나여도 있음, 개수 없음)
 *   → 열린 탭의 패널(프리셋 이름 전체 → 항목들)이다. 탭 이름은 CSS로만 줄이고 이름은 모두 글자로만 그린다(BR1.5·BR2.2·BR2.5).
 * - 모든 탭의 패널을 그려 두고 열리지 않은 패널은 `hidden`이다. 패널 key가 순번이라 탭을 오가도 PDF 뷰어가 받은 파일·보던 쪽이 남는다(BR1.4).
 *   긴 글 접기(#607)는 숨긴 패널 안에서 줄 수를 셀 수 없어, 패널마다 열림 여부(`FoldVisibleContext`)를 넘겨 열리는 차례에 다시 세게 한다.
 * - 열린 탭(`activePreset`)과 바꾸기(`onPresetChange`)·알림(`tabNotice`)은 부르는 화면이 `useSnapshotJump`로 넘긴다. 열린 탭이 없거나 사본에 없으면 첫 탭이다.
 * - 항목 그리기는 그대로다: 제목은 글자로만, `highlight`가 가리키는 항목만 강조 범위를 받고(`<mark>`), 항목마다 `id`·`tabIndex={-1}`을 두어
 *   근거 위치로 옮길 수 있게 한다. PDF 항목(U8)은 `pdfSource`가 있으면 그 항목의 사본을 여는 단추를 둔다(누를 때만 요청한다).
 * - `returnBar`(#615)는 받은 사람 화면만 넘긴다. 가리킨 항목의 맨 앞에 「보던 곳으로 돌아가기」 줄을 그린다. 넘기지 않으면(작성자 발행본 상세) 그리지 않는다.
 */
export function PublishedSnapshotView({ snapshot, highlight = null, pdfSource, activePreset = null, onPresetChange, tabNotice = null, returnBar = null }: {
  snapshot: PublishedSnapshot;
  highlight?: SnapshotHighlight | null;
  /** PDF 항목의 사본을 받는 방법. 항목 ID로 요청을 만든다. */
  pdfSource?: (publishedItemId: string) => PdfCopySource;
  /** 열린 탭의 프리셋 순번. */
  activePreset?: number | null;
  /** 탭을 누르거나 화살표로 옮길 때. */
  onPresetChange?: (ordinal: number) => void;
  /** 출처 이동으로 탭이 바뀐 알림. 열린 탭과 같은 순번일 때만 보인다. */
  tabNotice?: TabNotice | null;
  /** 좁은 화면에서 출처로 옮겨 간 항목과 돌아가기 동작. */
  returnBar?: SnapshotReturnBar | null;
}) {
  const groups = groupByPreset(snapshot);
  const open = groups.find((group) => group.ordinal === activePreset) ?? groups[0];
  return (
    <section className={styles.snapshot} aria-labelledby="publication-snapshot-title" data-testid="publication-snapshot">
      <h2 id="publication-snapshot-title">발행본 자료</h2>
      {open === undefined ? <p className={styles.muted}>사본에 항목이 없습니다.</p> : (
        <>
          <p className={styles.small} aria-live="polite" data-testid="snapshot-tab-notice">
            {tabNotice !== null && tabNotice.ordinal === open.ordinal && <span key={tabNotice.seq}>{tabNotice.presetName} 탭을 열었습니다</span>}
          </p>
          <TabStrip label="발행본 자료" idPrefix={SNAPSHOT_TABS_ID} tabTestId="snapshot-preset-tab" keepInactive truncateLabels
            tabs={groups.map((group) => ({ id: String(group.ordinal), label: group.name }))} active={String(open.ordinal)}
            onChange={(id) => onPresetChange?.(Number(id))}
            panels={Object.fromEntries(groups.map((group) => [String(group.ordinal), (
              // 열리지 않은 탭의 패널은 `hidden`이라 긴 글의 줄 수를 셀 수 없다. 패널이 열렸는지 넘겨, 열리는 차례에 다시 세게 한다(#607).
              <FoldVisibleContext key={group.ordinal} value={group.ordinal === open.ordinal}>
                <p className={styles.presetName} data-testid="snapshot-preset-name">{group.name}</p>
                <ol className={styles.snapshotItems}>
                  {group.items.map((item) => (
                    <SnapshotItemView key={item.publishedItemId} item={item} highlight={highlight} pdfSource={pdfSource}
                      onReturn={returnBar !== null && returnBar.publishedItemId === item.publishedItemId ? returnBar.onReturn : undefined} />
                  ))}
                </ol>
              </FoldVisibleContext>
            )]))} />
        </>
      )}
    </section>
  );
}
