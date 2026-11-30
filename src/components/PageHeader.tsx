import { cn } from "cn";

interface PageHeaderProps {
  children?: React.ReactNode;
  className?: string;
  icon?: React.ReactNode;
  /** Sits right before the title, on its line: a way back, for instance. */
  leading?: React.ReactNode;
  /** Pinned to the band's left and right edges, centred vertically: e.g. the previous and the next day. */
  sideEnd?: React.ReactNode;
  sideStart?: React.ReactNode;
  subtitle?: React.ReactNode;
  title: React.ReactNode;
}

/** The dark green card that opens a page: its title is the page's only `h1`. */
export default function PageHeader({
  children,
  className,
  icon,
  leading,
  sideEnd,
  sideStart,
  subtitle,
  title,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "relative flex w-full flex-col items-center gap-2 rounded-2xl bg-brand px-14 py-6 text-center text-brand-foreground shadow-sm sm:px-16",
        className,
      )}
    >
      {icon && (
        <span aria-hidden="true" className="[&_svg]:size-7">
          {icon}
        </span>
      )}
      {/* Pinned to the band's left edge, so the title stays centred on the page. */}
      {leading && <div className="absolute top-3 left-2 sm:top-4 sm:left-3">{leading}</div>}
      {sideStart && <div className="absolute top-1/2 left-2 -translate-y-1/2 sm:left-3">{sideStart}</div>}
      {sideEnd && <div className="absolute top-1/2 right-2 -translate-y-1/2 sm:right-3">{sideEnd}</div>}
      <h1 className="font-display text-3xl text-balance sm:text-4xl">{title}</h1>
      {subtitle && <div className="text-lg font-medium text-balance">{subtitle}</div>}
      {children}
    </header>
  );
}
