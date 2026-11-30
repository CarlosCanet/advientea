import type { NavItem } from "@/components/navigation/navigation";

import BrandText from "@/components/BrandText";

/** A section's name, with its `italicPrefix` in italics. */
function NavLabel({ item }: { item: NavItem }) {
  const { italicPrefix, label } = item;
  if (!italicPrefix || !label.startsWith(italicPrefix)) {
    return <BrandText>{label}</BrandText>;
  }
  return (
    <span>
      <span className="pr-[0.08em] italic">{italicPrefix}</span>
      {label.slice(italicPrefix.length)}
    </span>
  );
}
export default NavLabel;
