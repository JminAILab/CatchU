// 기본 요약의 되풀이 조각 빼기(#698). 모델이 바꿔 쓴 문장 뒤에, 인용을 붙이려고 원문을 한 번 더 옮긴 글 조각을 보낼 때가 있다.
// 그 조각은 응답에서 따로 오고 자기 인용 글(cited_text, 인용한 줄들의 글)을 함께 가진다. 조각 경계가 남아 있는 자리(줄로 잇기 전)에서
// 그런 줄 끝 조각만 글에서 빼고, 인용은 줄에 그대로 둔다(인용 상자에 원문이 보인다). 바꿔 쓴 문장과 옮긴 원문의 경계는
// 글자로 짐작하지 않고 조각 경계를 쓰며, 애매하면 빼지 않는다. 인용한 줄이 문장 가운데서 끝나면(PDF 줄바꿈) 다음 줄의 첫 문장 끝까지
// 옮긴 조각도 뺀다. 그 다음 줄 부분은 인용 상자에 보이지 않는다(#698 팀장 결정으로 받아들인 한계).
import type { ProviderCitation } from './claude-citation-client';

/** 한 줄 안의 글 조각. citations는 그 조각의 인용이 이 줄에 붙을 때만 채운다(조각의 첫 줄바꿈 아닌 글자가 놓인 줄, BR3.2). */
export interface LineSegment {
  text: string;
  citations: readonly ProviderCitation[];
}

/**
 * 인용 하나가 가리키는 원문 줄들과 그 바로 다음 줄(원문에서 빈 줄 없이 이어질 때만, 아니면 null). 게이트가 인용 문서의 줄(블록)로 채운다.
 * 모르면 null이고, 그때는 인용 글(cited_text)의 부호만으로 문장 첫머리를 본다.
 */
export type CitedLinesOf = (citation: ProviderCitation) => { lines: readonly string[]; next: string | null } | null;

const ITEM_PREFIX = '- ';
/** 빼는 조각과 남는 앞 글의 최소 글자 수(공백을 줄인 뒤). 짧은 조각은 낱말 하나를 옮긴 것일 수 있다. */
const MIN_CHARS = 10;
/** 조각·인용 글 앞뒤의 따옴표·문장 끝 부호. 모델이 인용 글에 따옴표나 마침표를 더하거나 빼고 옮기기도 해서 견줄 때 뗀다. */
const EDGE_MARKS = /^[\s"'“”‘’「」『』]+|[\s"'“”‘’「」『』.!?]+$/gu;
/** 옮긴 조각 뒤에 붙어 함께 빠지는 조각: 공백·닫는 따옴표·괄호·문장 끝 부호뿐인 조각. */
const TRAILING_MARKS = /^[\s"'”’」』).!?]*$/u;
/** 앞 글의 끝: 닫는 따옴표·괄호를 뗀 뒤 「.」「!」「?」로 끝나야 문장을 맺은 것으로 본다. */
const CLOSING_MARKS = /[\s"'”’」』)]+$/u;
const SENTENCE_END = /[.!?]$/u;
/** 되풀이를 셀 때 빼는 틀 낱말(요약 지시가 문장마다 쓰게 하는 「작성자는 …라고 적었다」의 「작성자」). */
const FRAME_WORDS = new Set(['작성']);
/** 줄 처음의 목록 기호·항목 번호와 여는 따옴표(공백을 뺀 글). 그 바로 뒤도 문장 첫머리로 본다. */
const LINE_MARKER = /^(?:[-•·■□▪◦●○◆◇▶►※*]|\(\d{1,2}\)|\d{1,2}[.)]|[①-⑳]|[가-하A-Za-z][.)])?["'“‘「『]*/u;
/** 인용 글이 이렇게 끝나면(닫는 따옴표·괄호·공백을 뗀 뒤) 문장을 맺은 줄로 보고 다음 줄을 이어 보지 않는다. 「…캐나다」도 여기 든다(덜 뺀다). */
const CLOSED_LINE = /[.!?다요죠함음됨임]$/u;
/** 다음 줄이 이렇게 시작하면 다른 항목의 줄로 보고 이어 보지 않는다: 목록 기호, 항목 번호(뒤에 공백), 한글 자모. */
const NEXT_ITEM_START = /^\s*(?:[-•·■□▪◦●○◆◇▶►※*>](?=\s|$)|\d{1,2}[.)](?=\s)|\(\d{1,2}\)|[①-⑳]|[가-하A-Za-z][.)](?=\s)|[ㄱ-ㅎ])/u;
/** 다음 줄의 첫 문장 끝: 「.」「!」「?」 뒤에 (닫는 따옴표·괄호를 거쳐) 공백이나 줄 끝이 온다. 「0.3%」「Node.js」의 「.」는 아니다. */
const NEXT_SENTENCE_END = /[.!?]["'”’」』)\]]*(?=\s|$)/u;

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();
const withoutSpaces = (text: string): string => text.replace(/\s+/g, '');
const bare = (text: string): string => collapse(text).replace(EDGE_MARKS, '');

/**
 * 인용 글 안에서 이 자리가 문장 첫머리인가: 여는 따옴표를 떼면 인용 글의 처음이거나, 바로 앞이 「.」「!」「?」(뒤에 닫는 따옴표가 붙어도)다.
 * 인용 글의 부호만 보고, 모델이 쓴 글이나 「다」 같은 어미로 짐작하지 않는다. 줄 첫머리는 lineStarts가 맡는다.
 */
const startsSentenceAfter = (before: string): boolean => {
  const rest = before.replace(/["'“‘「『]+$/u, '');
  return rest === '' || /[.!?]["'”’」』]*$/u.test(rest);
};

/**
 * 인용 글(공백을 뺀 글, 인용 차례로 이음) 안 줄 첫머리 자리: 인용마다 그 원문 줄들이 시작하는 자리와, 줄 처음의 목록 기호·여는 따옴표 뒤.
 * 인용 문서의 줄을 이은 글이 인용 글과 같을 때만 줄로 나누고, 아니면 그 인용 글의 처음만 넣는다.
 */
function lineStartsOf(citations: readonly ProviderCitation[], citedLinesOf?: CitedLinesOf): Set<number> {
  const starts = new Set<number>();
  let offset = 0;
  for (const citation of citations) {
    const citedText = withoutSpaces(citation.citedText ?? '');
    const lines = (citedLinesOf?.(citation)?.lines ?? []).map(withoutSpaces);
    if (lines.length === 0 || lines.join('') !== citedText) starts.add(offset);
    let at = offset;
    for (const line of lines.join('') === citedText ? lines : []) {
      starts.add(at);
      starts.add(at + (LINE_MARKER.exec(line)?.[0].length ?? 0));
      at += line.length;
    }
    offset += citedText.length;
  }
  return starts;
}

/** copy가 text 안 문장·줄 첫머리에서 시작하는 자리가 있는가. 인용 글(앞 citedLength자) 안에서 시작해야 하고, pastCited면 인용 글 끝을 넘는 자리만 본다. */
function copiedFromSentenceStart(text: string, copy: string, citedLength: number, pastCited: boolean, lineStarts: Set<number>): boolean {
  for (let at = text.indexOf(copy); at !== -1 && at < citedLength; at = text.indexOf(copy, at + 1)) {
    if (pastCited && at + copy.length <= citedLength) continue;
    if (lineStarts.has(at) || startsSentenceAfter(text.slice(0, at))) return true;
  }
  return false;
}

/** 인용 글이 문장 가운데서 끝났고 다음 줄이 다른 항목이 아니면, 다음 줄의 첫 문장(끝 부호까지, 끝이 없으면 줄 전체). 아니면 null. */
function runOnSentence(cited: string, next: string | null): string | null {
  if (next === null || CLOSED_LINE.test(cited.replace(CLOSING_MARKS, '')) || NEXT_ITEM_START.test(next)) return null;
  const end = NEXT_SENTENCE_END.exec(next);
  return end === null ? next : next.slice(0, end.index + end[0].length);
}

/**
 * 원문을 옮긴 조각: 인용이 붙었고, 따옴표·끝 부호를 뗀 글이 10자 이상이며, 자기 인용 글의 문장 첫머리부터 그대로 옮긴 것이다.
 * 인용 글은 인용한 줄들을 줄바꿈 없이 이어 오고(블록 범위), 인용이 둘이면 둘을 이어 보므로 공백을 빼고 견준다.
 * 문장 첫머리부터인지 보는 까닭: 인용한 줄의 문장 가운데부터 옮긴 조각은 앞 글과 한 문장일 수 있다(PDF에서 줄이 바뀐 문장의 뒤 줄 등).
 * 인용한 원문 줄의 첫머리(목록 기호 뒤)도 문장 첫머리로 본다. 인용 글이 문장 가운데서 끝나면 마지막 인용의 다음 줄 첫 문장 끝까지를 이어 보고,
 * 인용 글 안에서 시작해 그 안에서 끝난 조각도 옮긴 조각이다.
 */
function isCopiedSegment(segment: LineSegment, citedLinesOf?: CitedLinesOf): boolean {
  if (segment.citations.length === 0) return false;
  const citedTexts = segment.citations.map((citation) => citation.citedText);
  if (citedTexts.some((citedText) => citedText === null)) return false;
  if (bare(segment.text).length < MIN_CHARS) return false;
  const citedText = citedTexts.join('');
  const cited = withoutSpaces(citedText);
  const copy = withoutSpaces(bare(segment.text));
  const lineStarts = lineStartsOf(segment.citations, citedLinesOf);
  if (copiedFromSentenceStart(cited, copy, cited.length, false, lineStarts)) return true;
  const runOn = runOnSentence(citedText, citedLinesOf?.(segment.citations[segment.citations.length - 1])?.next ?? null);
  return runOn !== null && copiedFromSentenceStart(`${cited}${withoutSpaces(runOn)}`, copy, cited.length, true, lineStarts);
}

/** 낱말(글자·숫자 두 개 이상)의 첫 두 글자. 조사·어미가 달라도 같은 낱말로 본다(「운영했습니다」와 「운영을」). */
const wordKeys = (text: string): string[] =>
  collapse(text).split(' ')
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter((word) => word.length >= 2)
    .map((word) => word.slice(0, 2))
    .filter((key) => !FRAME_WORDS.has(key));

/** 앞 글이 옮긴 조각을 되풀이하는가: 조각을 통째로 담거나, 조각 낱말 가운데 앞 글에도 나오는 낱말이 둘 이상이고 4분의 1 이상이다. */
function repeatsHead(head: string, copied: string): boolean {
  if (withoutSpaces(head).includes(withoutSpaces(bare(copied)))) return true;
  const headKeys = new Set(wordKeys(head));
  const copiedKeys = wordKeys(copied);
  const shared = copiedKeys.filter((key) => headKeys.has(key)).length;
  return shared >= 2 && shared * 4 >= copiedKeys.length;
}

/** 앞 글이 문장을 맺고 끝났는가: 닫는 따옴표·괄호를 뗀 뒤 「.」「!」「?」로 끝나고, 곧은 큰따옴표가 짝이 맞는다. */
function endsSentence(head: string): boolean {
  return SENTENCE_END.test(head.replace(CLOSING_MARKS, '')) && (head.match(/"/g)?.length ?? 0) % 2 === 0;
}

/** 인용 없이 공백·닫는 따옴표·괄호·문장 끝 부호뿐인 조각. */
const isMarksOnly = (segment: LineSegment): boolean => segment.citations.length === 0 && TRAILING_MARKS.test(segment.text);

/**
 * 줄의 글. 줄 끝에서부터 원문을 옮긴 조각(isCopiedSegment)을 모은다. 그 뒤와 그 사이에는 부호·공백뿐인 조각만 올 수 있다
 * (원문의 떨어진 두 곳을 조각 둘로 옮긴 글). 남는 앞 글이 10자 이상이고, 문장을 맺고 끝났고, 옮긴 조각을 되풀이하면
 * 그 조각들과 뒤의 부호를 뺀다. 아니면 조각을 그대로 잇는다. 인용은 호출하는 쪽이 줄에 그대로 붙인다.
 */
export function joinWithoutCopiedTail(segments: readonly LineSegment[], citedLinesOf?: CitedLinesOf): string {
  const texts = segments.map((segment) => segment.text);
  const whole = texts.join('');
  let end = segments.length;
  while (end > 0 && isMarksOnly(segments[end - 1])) end -= 1;
  let cut = end;
  for (let index = end; index > 0; index -= 1) {
    if (isCopiedSegment(segments[index - 1], citedLinesOf)) cut = index - 1;
    else if (cut === end || !isMarksOnly(segments[index - 1])) break;
  }
  if (cut === end) return whole;
  const head = texts.slice(0, cut).join('').trimEnd();
  const headText = head.startsWith(ITEM_PREFIX) ? head.slice(ITEM_PREFIX.length) : head;
  if (collapse(headText).length < MIN_CHARS || !endsSentence(headText)) return whole;
  if (!repeatsHead(headText, texts.slice(cut, end).join(' '))) return whole;
  return head;
}
