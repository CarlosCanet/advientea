import type { NavItem } from "@/components/navigation/navigation";

/** A section's name, with its `italicPrefix` in italics. */
function NavLabel({ item }: { item: NavItem }) {
  const { italicPrefix, label } = item;
  if (!italicPrefix || !label.startsWith(italicPrefix)) {
    return label;
  }
  return (
    <span>
      <span className="pr-[0.08em] italic">{italicPrefix}</span>
      {label.slice(italicPrefix.length)}
    </span>
  );
}
export default NavLabel;
