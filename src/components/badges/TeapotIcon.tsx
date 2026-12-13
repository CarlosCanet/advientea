import type { SVGProps } from "react";

/** The teapot's body, lid and spout, drawn around (0, 0) in a box about 15 × 9 units wide. */
export const TEAPOT_BODY_PATH =
  "M-4,-1.5 H4 C4.6,2.6 2.6,4.2 0,4.2 C-2.6,4.2 -4.6,2.6 -4,-1.5 Z M-2.3,-1.5 C-2.1,-3.1 2.1,-3.1 2.3,-1.5 Z M3.9,0.2 L6.8,-2.6 L7.3,-1.8 L4.4,1.8 Z M0,-4.4 a0.8,0.8 0 1 0 0.01,0 Z";
/** The teapot's handle, an open stroke on the left of the body. */
export const TEAPOT_HANDLE_PATH = "M-4,-0.6 C-7,-0.6 -7,3.2 -3.4,3";

/**
 * The tier teapot as a 24 × 24 icon in `currentColor`, so it can stand where a Lucide icon does (the Tétera badge).
 * `strokeWidth` is accepted like Lucide's but the handle keeps its own, so the teapot looks the same at any weight.
 */
export default function TeapotIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" fill="none" height={24} viewBox="0 0 24 24" width={24} {...props}>
      {/* Already optically centred: the ink's centre sits halfway to the box's, like the other badge icons. */}
      <g transform="translate(11.65 11.68) scale(1.5)">
        <path d={TEAPOT_BODY_PATH} fill="currentColor" stroke="none" />
        <path d={TEAPOT_HANDLE_PATH} fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth={0.85} />
      </g>
    </svg>
  );
}
