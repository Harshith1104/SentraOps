// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Badge, Empty, Pagination, Select } from "../../apps/web/src/ui.js";

afterEach(cleanup);
test("exposes status text and pagination boundaries", () => {
  const next = vi.fn();
  render(
    <>
      <Badge value="degraded" />
      <Pagination page={1} total={45} onChange={next} />
    </>,
  );
  expect(screen.getByText("Degraded")).toBeVisible();
  expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));
  expect(next).toHaveBeenCalledWith(2);
});
test("provides names for the filter and empty state", () => {
  const change = vi.fn();
  render(
    <>
      <Select
        label="Time range"
        value="1"
        options={[
          { value: "1", label: "Last hour" },
          { value: "24", label: "Last 24 hours" },
        ]}
        onChange={change}
      />
      <Empty title="No observations" />
    </>,
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Time range" }), {
    target: { value: "24" },
  });
  expect(change).toHaveBeenCalledWith("24");
  expect(screen.getByText("No observations")).toBeVisible();
});
