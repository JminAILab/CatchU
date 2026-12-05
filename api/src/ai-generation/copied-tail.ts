// 기본 요약의 되풀이 조각 빼기(#698 후속). 모델이 바꿔 쓴 문장 뒤에, 인용을 붙이려고 원문을 한 번 더 옮긴 글 조각을 보낼 때가 있다.
// 그 조각은 응답에서 따로 오고 자기 인용 글(cited_text, 인용한 줄들의 글)을 함께 가진다. 조각 경계가 남아 있는 자리(줄로 잇기 전)에서
// 그런 줄 끝 조각만 글에서 빼고, 인용은 줄에 그대로 둔다(인용 상자에 원문이 보인다). 바꿔 쓴 문장과 옮긴 원문의 경계는
// 글자로 짐작하지 않고 조각 경계를 쓰며, 애매하면 빼지 않는다.
import type { ProviderCitation } from './claude-citation-client';

/** 한 줄 안의 글 조각. citations는 그 조각의 인용이 이 줄에 붙을 때만 채운다(조각의 첫 줄바꿈 아닌 글자가 놓인 줄, BR3.2). */
export interface LineSegment {
  text: string;
  citations: readonly ProviderCitation[];
}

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

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();
const withoutSpaces = (text: string): string => text.replace(/\s+/g, '');
const bare = (text: string): string => collapse(text).replace(EDGE_MARKS, '');

/**
 * 인용 글 안에서 이 자리가 문장 첫머리인가: 여는 따옴표를 떼면 인용 글의 처음이거나, 바로 앞이 「.」「!」「?」(뒤에 닫는 따옴표가 붙어도)다.
 * 인용 글의 부호만 보고, 모델이 쓴 글이나 「다」 같은 어미로 짐작하지 않는다.
 */
const startsSentenceAfter = (before: string): boolean => {
  const rest = before.replace(/["'“‘「『]+$/u, '');
  return rest === '' || /[.!?]["'”’」』]*$/u.test(rest);
};

/**
 * 원문을 옮긴 조각: 인용이 붙었고, 따옴표·끝 부호를 뗀 글이 10자 이상이며, 자기 인용 글의 문장 첫머리부터 그대로 옮긴 것이다.
 * 인용 글은 인용한 줄들을 줄바꿈 없이 이어 오고(블록 범위), 인용이 둘이면 둘을 이어 보므로 공백을 빼고 견준다.
 * 문장 첫머리부터인지 보는 까닭: 인용한 줄의 문장 가운데부터 옮긴 조각은 앞 글과 한 문장일 수 있다(PDF에서 줄이 바뀐 문장의 뒤 줄 등).
 */
function isCopiedSegment(segment: LineSegment): boolean {
  if (segment.citations.length === 0) return false;
  const citedTexts = segment.citations.map((citation) => citation.citedText);
  if (citedTexts.some((citedText) => citedText === null)) return false;
  if (bare(segment.text).length < MIN_CHARS) return false;
  const cited = withoutSpaces(citedTexts.join(''));
  const copy = withoutSpaces(bare(segment.text));
  for (let at = cited.indexOf(copy); at !== -1; at = cited.indexOf(copy, at + 1)) {
    if (startsSentenceAfter(cited.slice(0, at))) return true;
  }
  return false;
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
export function joinWithoutCopiedTail(segments: readonly LineSegment[]): string {
  const texts = segments.map((segment) => segment.text);
  const whole = texts.join('');
  let end = segments.length;
  while (end > 0 && isMarksOnly(segments[end - 1])) end -= 1;
  let cut = end;
  for (let index = end; index > 0; index -= 1) {
    if (isCopiedSegment(segments[index - 1])) cut = index - 1;
    else if (cut === end || !isMarksOnly(segments[index - 1])) break;
  }
  if (cut === end) return whole;
  const head = texts.slice(0, cut).join('').trimEnd();
  const headText = head.startsWith(ITEM_PREFIX) ? head.slice(ITEM_PREFIX.length) : head;
  if (collapse(headText).length < MIN_CHARS || !endsSentence(headText)) return whole;
  if (!repeatsHead(headText, texts.slice(cut, end).join(' '))) return whole;
  return head;
}
