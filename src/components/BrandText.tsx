import { Fragment, type ReactNode } from "react";

// `\b` treats «é» as a non-word character, so the word edges are spelled out as "no letter on either side".
// A standalone «té» or «tés» is italic whole. In a pun (ProponenTé, InTéligenTé, Tétera, ingredienTés…) only the
// capital «Té» is, plus the «s» when it ends the word; a lowercase «té» inside a word (estés, Advienté) is plain.
// Any capital «Té» inside a word counts as a pun, so copy starting with «Técnica» or «Término» would italicise it.
const TEA_WORDS = /(?<!\p{L})[tT]és?(?!\p{L})|(?<=\p{L})Tés(?!\p{L})|(?<=\p{L})Té|Té(?=\p{L})/gu;
const ENDS_IN_LETTER = /\p{L}$/u;

/**
 * Copy that arrives as a plain string, with the brand's «té» in italics: every standalone «té» or «tés», and the «Té»
 * of the puns. Strings that end up in an attribute cannot carry it and stay plain; toasts can render it.
 */
export default function BrandText({ children }: Readonly<{ children: string }>) {
  const parts: ReactNode[] = [];
  let textStart = 0;
  for (const match of children.matchAll(TEA_WORDS)) {
    if (match.index > textStart) {
      parts.push(<Fragment key={textStart}>{children.slice(textStart, match.index)}</Fragment>);
    }
    parts.push(
      <span className={toItalicClassName(children.slice(0, match.index))} key={match.index}>
        {match[0]}
      </span>,
    );
    textStart = match.index + match[0].length;
  }
  if (textStart < children.length) {
    parts.push(<Fragment key={textStart}>{children.slice(textStart)}</Fragment>);
  }
  return parts;
}

// A slanted «T» right after upright letters leaves a gap that reads as a space («Acertas Té»), so it is pulled back.
function toItalicClassName(textBefore: string) {
  if (ENDS_IN_LETTER.test(textBefore)) {
    return "-ml-[0.07em] italic";
  }
  return "italic";
}
