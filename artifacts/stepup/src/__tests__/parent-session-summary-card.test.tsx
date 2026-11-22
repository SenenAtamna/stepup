// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ParentSessionSummaryCard } from "@/components/ParentSessionSummaryCard";

afterEach(cleanup);

describe("parent session summary card", () => {
  it("allows editing and exposes explicit copy and WhatsApp actions", () => {
    const onChange = vi.fn();
    const onCopy = vi.fn();
    const onWhatsApp = vi.fn();
    const onSave = vi.fn();
    render(
      <ParentSessionSummaryCard
        value="שלום, עדכון קצר"
        onChange={onChange}
        onCopy={onCopy}
        onWhatsApp={onWhatsApp}
        onSave={onSave}
      />,
    );

    fireEvent.change(screen.getByTestId("textarea-parent-session-summary"), {
      target: { value: "נוסח מעודכן" },
    });
    fireEvent.click(screen.getByTestId("button-copy-parent-session-summary"));
    fireEvent.click(screen.getByTestId("button-open-parent-session-whatsapp"));
    fireEvent.click(screen.getByTestId("button-save-parent-session-summary"));

    expect(onChange).toHaveBeenCalledWith("נוסח מעודכן");
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(onWhatsApp).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
