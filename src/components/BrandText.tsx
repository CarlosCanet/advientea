import { Fragment } from "react";

// `\b` treats «é» as a non-word character, so the word edges are spelled out as "no letter on either side".
// A pun is a longer word that ends in a capital «Té» (ProponenTé, ImpacienTé, GerenTé…); only its «Té» is italic.
const TEA_WORDS = /(?<!\p{L})(\p{L}+Té|[tT]é|[tT]és)(?!\p{L})/gu;

/**
 * Copy that arrives as a plain string, with the brand's «té» in italics: every «té» or «tés», and the «Té» that ends
 * the puns. Strings that end up in an attribute cannot carry it and stay plain; toasts can render it.
 */
export default function BrandText({ children }: Readonly<{ children: string }>) {
  // With a capturing group, `split` puts the matches at the odd indexes.
  return children.split(TEA_WORDS).map((part, index) => {
    if (index % 2 === 0) {
      return <Fragment key={index}>{part}</Fragment>;
    }
    if (part.length > 2 && part.endsWith("Té")) {
      return (
        <Fragment key={index}>
          {part.slice(0, -2)}
          <span className="italic">Té</span>
        </Fragment>
      );
    }
    return (
      <span className="italic" key={index}>
        {part}
      </span>
    );
  });
}
