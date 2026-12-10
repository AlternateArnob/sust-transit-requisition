// @vitest-environment jsdom
import "@/test/renderWithAuth"; // DOM clean-up between tests

import { act, fireEvent, render, screen } from "@testing-library/react";
import { Search } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/shared/api/client";

import DataTable from "./DataTable";
import ErrorBanner from "./ErrorBanner";
import FormField from "./FormField";
import Input from "./Input";
import Modal from "./Modal";
import Select from "./Select";
import useConfirm from "./useConfirm";

describe("Modal", () => {
  it("is a labelled dialog that takes focus and closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <Modal title="Edit vehicle" onClose={onClose}>
        body
      </Modal>,
    );
    const dialog = screen.getByRole("dialog", { name: "Edit vehicle" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(dialog);
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on a backdrop press but not on a press inside", () => {
    const onClose = vi.fn();
    render(
      <Modal title="T" onClose={onClose}>
        <p>inside</p>
      </Modal>,
    );
    fireEvent.mouseDown(screen.getByText("inside"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("lets the page scroll again once closed", () => {
    const { unmount } = render(
      <Modal title="T" onClose={() => undefined}>
        x
      </Modal>,
    );
    unmount();
    expect(document.body.style.overflow).toBe("");
  });
});

describe("useConfirm", () => {
  function Harness({ onAnswer }: { onAnswer: (answer: boolean) => void }) {
    const { confirm, confirmDialog } = useConfirm();
    return (
      <>
        <button
          onClick={() =>
            void confirm({ title: "Delete draft", message: "Sure?", confirmLabel: "Delete" }).then(
              onAnswer,
            )
          }
        >
          ask
        </button>
        {confirmDialog}
      </>
    );
  }

  it("resolves true when confirmed and closes the dialog", async () => {
    const onAnswer = vi.fn();
    render(<Harness onAnswer={onAnswer} />);
    fireEvent.click(screen.getByText("ask"));
    expect(screen.getByRole("dialog", { name: "Delete draft" })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete" })));
    expect(onAnswer).toHaveBeenCalledWith(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("resolves false when cancelled", async () => {
    const onAnswer = vi.fn();
    render(<Harness onAnswer={onAnswer} />);
    fireEvent.click(screen.getByText("ask"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
    expect(onAnswer).toHaveBeenCalledWith(false);
  });
});

describe("DataTable", () => {
  const columns = [{ header: "Name", render: (row: { id: string }) => row.id }];

  it("shows a spinner while loading, not the empty message", () => {
    render(
      <DataTable columns={columns} rows={[]} rowKey={(r) => r.id} emptyTitle="None" isLoading />,
    );
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByText("None")).toBeNull();
  });

  it("shows the server's message when loading failed, not the empty message", () => {
    const error = new ApiError({ status: 500, code: "X", message: "Database is down." });
    render(
      <DataTable
        columns={columns}
        rows={[]}
        rowKey={(r) => r.id}
        emptyTitle="None"
        error={error}
      />,
    );
    expect(screen.getByRole("alert").textContent).toBe("Database is down.");
    expect(screen.queryByText("None")).toBeNull();
  });

  it("shows the empty message, then rows", () => {
    const { rerender } = render(
      <DataTable columns={columns} rows={[]} rowKey={(r) => r.id} emptyTitle="None" />,
    );
    expect(screen.getByText("None")).toBeTruthy();
    rerender(
      <DataTable columns={columns} rows={[{ id: "A1" }]} rowKey={(r) => r.id} emptyTitle="None" />,
    );
    expect(screen.getByText("A1")).toBeTruthy();
  });
});

describe("FormField with Input and Select", () => {
  it("labels the control and links its error", () => {
    render(
      <FormField label="Driver name" error="Enter the driver's name." required>
        <Input />
      </FormField>,
    );
    const input = screen.getByLabelText(/Driver name/);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-required")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(describedBy)?.textContent).toBe("Enter the driver's name.");
  });

  it("is full width unless the caller sets a width", () => {
    render(
      <>
        <Input aria-label="wide" />
        <Input aria-label="narrow" className="w-28" />
      </>,
    );
    expect(screen.getByLabelText("wide").className).toContain("w-full");
    expect(screen.getByLabelText("narrow").className).not.toContain("w-full");
  });

  it("shows an icon inside the field and keeps the caller's layout on the wrapper", () => {
    render(<Input aria-label="search" icon={Search} className="md:flex-1" />);
    const input = screen.getByLabelText("search");
    const wrapper = input.parentElement as HTMLElement;
    expect(wrapper.querySelector("svg")).not.toBeNull();
    expect(wrapper.className).toContain("md:flex-1");
    expect(input.className).toContain("pl-9");
  });

  it("builds options from a list, with a placeholder first", () => {
    render(<Select aria-label="status" placeholder="All" options={["Active", "Inactive"]} />);
    const options = Array.from(screen.getByLabelText("status").querySelectorAll("option"));
    expect(options.map((option) => option.textContent)).toEqual(["All", "Active", "Inactive"]);
  });
});

describe("ErrorBanner", () => {
  it("renders nothing without a message", () => {
    const { container } = render(<ErrorBanner>{null}</ErrorBanner>);
    expect(container.innerHTML).toBe("");
  });

  it("announces a caught error's message", () => {
    render(<ErrorBanner error={new ApiError({ status: 409, code: "C", message: "Taken." })} />);
    expect(screen.getByRole("alert").textContent).toBe("Taken.");
  });
});
