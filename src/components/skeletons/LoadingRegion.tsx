/**
 * Wraps a page's skeleton while the page renders on the server. Assistive technology hears «Cargando…» once; the
 * blocks are only a picture of the page, so they are hidden from it and `inert`, since a reused layout component (the
 * day's tab bar) brings real buttons along.
 */
export default function LoadingRegion({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div aria-busy="true">
      <p className="sr-only" role="status">
        Cargando…
      </p>
      <div aria-hidden="true" inert>
        {children}
      </div>
    </div>
  );
}
