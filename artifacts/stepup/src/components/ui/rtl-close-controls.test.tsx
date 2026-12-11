// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "./dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "./sheet";
import { AlertDialogHeader } from "./alert-dialog";

afterEach(cleanup);

describe("RTL close controls", () => {
  it("places dialog close at logical end and gives its header clearance", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>כותרת בדיקה</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );

    const closeButton = screen.getByRole("button", { name: "סגירה" });
    expect(closeButton.className).toContain("end-3");
    expect(closeButton.className).toContain("min-h-[44px]");
    expect(closeButton.className).toContain("min-w-[44px]");
    expect(screen.getByText("כותרת בדיקה").parentElement?.className).toContain(
      "pe-12",
    );
  });

  it("uses the same logical close target and clearance in sheets", () => {
    render(
      <Sheet open>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>כותרת מגירה</SheetTitle>
          </SheetHeader>
        </SheetContent>
      </Sheet>,
    );

    const closeButton = screen.getByRole("button", { name: "סגירה" });
    expect(closeButton.className).toContain("end-3");
    expect(closeButton.className).toContain("min-h-[44px]");
    expect(screen.getByText("כותרת מגירה").parentElement?.className).toContain(
      "pe-12",
    );
  });

  it("keeps alert-dialog headers aligned to the logical start without adding a close button", () => {
    const { container } = render(
      <AlertDialogHeader data-testid="alert-header">כותרת אישור</AlertDialogHeader>,
    );
    expect(container.querySelector('[data-testid="alert-header"]')?.className)
      .toContain("text-start");
    expect(screen.queryByRole("button", { name: "סגירה" })).toBeNull();
  });
});
