/** The tea-bag tag of the logo, on the tin label's paper; it swings on the hover or keyboard focus of its `group`. */
export default function TeaTagIcon() {
  return (
    <svg
      aria-hidden="true"
      className="h-7 w-5 shrink-0 rotate-[-9deg] overflow-visible text-honey-foreground transition-[rotate] duration-450 ease-[cubic-bezier(.3,1.6,.5,1)] [transform-origin:50%_1px] group-hover:rotate-5 group-focus-visible:rotate-5 motion-reduce:transition-none"
      viewBox="0 0 30 42"
    >
      <path
        className="stroke-label-line"
        d="M15 0 C 11 3.5, 19 6.5, 15 11"
        fill="none"
        strokeLinecap="round"
        strokeWidth={1.25}
      />
      {/* The hole is cut out of the paper, so it shows whatever the tag hangs on, hovered or not. */}
      <path
        className="fill-label stroke-label-line"
        d="M10.5 8 H19.5 L25 14 V37.5 Q25 39.5 23 39.5 H7 Q5 39.5 5 37.5 V14 Z M15 11.3 A1.7 1.7 0 1 0 15 14.7 A1.7 1.7 0 1 0 15 11.3 Z"
        fillRule="evenodd"
        strokeLinejoin="round"
        strokeWidth={1.5}
      />
      <path
        d="M11 30.5 C 11 24, 15 21.5, 19.5 21.5 C 19.5 27, 16.5 30.5, 11 30.5 Z M11 30.5 L 15.5 26"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
      />
    </svg>
  );
}
