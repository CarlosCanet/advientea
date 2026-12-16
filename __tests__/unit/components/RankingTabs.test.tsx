import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import RankingTabs from "@/components/ranking/RankingTabs";

function renderTabs(current: "daily" | "edition") {
  render(<RankingTabs current={current} />);
  return screen.getByRole("navigation", { name: "Rankings" });
}

describe("RankingTabs", () => {
  it.each(["daily", "edition"] as const)(
    "links to the edition and the daily ranking, in that order (%s)",
    (current) => {
      const nav = renderTabs(current);

      const links = within(nav).getAllByRole("link");

      expect(links).toHaveLength(2);
      expect(links[0]).toHaveAccessibleName("Edición");
      expect(links[0]).toHaveAttribute("href", "/ranking");
      expect(links[1]).toHaveAccessibleName("Diario");
      expect(links[1]).toHaveAttribute("href", "/ranking/day");
    },
  );

  it("marks Edición as the current page on the edition ranking", () => {
    const nav = renderTabs("edition");

    expect(within(nav).getByRole("link", { name: "Edición" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Diario" })).not.toHaveAttribute("aria-current");
  });

  it("marks Diario as the current page on the daily ranking", () => {
    const nav = renderTabs("daily");

    expect(within(nav).getByRole("link", { name: "Diario" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Edición" })).not.toHaveAttribute("aria-current");
  });
});
