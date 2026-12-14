import { act, render, renderHook, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { usePagination } from "../pagination/use-pagination.ts";
import { Pagination, type PaginationRange } from "./pagination.tsx";

// Stand-ins for the message catalog (KO-013): the component never writes text of its own.
const formatRange = ({ from, to, total }: PaginationRange) => `${from}–${to} sur ${total}`;
const labels = {
  navigation: "Pagination des critères",
  previous: "Page précédente",
  next: "Page suivante",
  page: (page: number) => `Page ${page}`,
};

function Harness({ total }: { total: number }) {
  const [page, setPage] = useState(1);
  return (
    <Pagination
      total={total}
      page={page}
      onPageChange={setPage}
      formatRange={formatRange}
      labels={labels}
    />
  );
}

describe("Pagination", () => {
  it("shows 1–10 sur 24 and three pages for 24 rows (KO-009 acceptance)", () => {
    render(<Harness total={24} />);
    expect(screen.getByRole("navigation", { name: "Pagination des critères" })).toBeTruthy();
    expect(screen.getByText("1–10 sur 24")).toBeTruthy();
    const pages = screen.getAllByRole("button", { name: /^Page \d$/ });
    expect(pages.map((button) => button.textContent)).toEqual(["1", "2", "3"]);
    expect(pages[0]?.getAttribute("aria-current")).toBe("page");
  });

  it("moves with next, previous and the page numbers, and stops at the ends", async () => {
    const user = userEvent.setup();
    render(<Harness total={24} />);
    const previous = screen.getByRole("button", { name: "Page précédente" });
    expect(previous.getAttribute("aria-disabled")).toBe("true");
    await user.click(previous);
    expect(screen.getByText("1–10 sur 24")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Page suivante" }));
    expect(screen.getByText("11–20 sur 24")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Page 3" }));
    expect(screen.getByText("21–24 sur 24")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Page suivante" }).getAttribute("aria-disabled"),
    ).toBe("true");
    await user.click(screen.getByRole("button", { name: "Page suivante" }));
    await user.click(screen.getByRole("button", { name: "Page 3" }));
    expect(screen.getByText("21–24 sur 24")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Page précédente" }));
    expect(screen.getByText("11–20 sur 24")).toBeTruthy();
  });

  it("hides the gaps from assistive technology", () => {
    render(
      <Pagination
        total={214}
        page={4}
        onPageChange={() => {}}
        formatRange={formatRange}
        labels={labels}
      />,
    );
    expect(screen.getByText("31–40 sur 214")).toBeTruthy();
    expect(
      screen.getAllByText("…").every((gap) => gap.getAttribute("aria-hidden") === "true"),
    ).toBe(true);
  });
});

describe("usePagination", () => {
  it("slices the rows and goes back to page 1 when the rows change", () => {
    const rows = Array.from({ length: 24 }, (_, i) => i + 1);
    const { result, rerender } = renderHook(({ list }) => usePagination(list), {
      initialProps: { list: rows },
    });
    expect(result.current.rows).toEqual(rows.slice(0, 10));
    act(() => result.current.pagination.onPageChange(3));
    expect(result.current.rows).toEqual([21, 22, 23, 24]);
    rerender({ list: rows.filter((n) => n % 2 === 0) });
    expect(result.current.pagination.page).toBe(1);
    expect(result.current.rows).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
  });
});
