// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { EcoTransport, EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import { ECO_QUESTIONNAIRES } from "@workspace/stepup-catalog/ecological-questionnaires";
import { PrivateEcologicalPanel } from "@workspace/stepup-catalog/private-ecological-panel";

function makeWorkspace(overrides: Partial<EcoWorkspace> = {}): EcoWorkspace {
  return {
    manager: true,
    canContribute: true,
    profession: "occupational_therapist",
    currentUserId: "owner-id",
    organizationId: "",
    child: { name: "ילד/ה לדוגמה", age: 6 },
    questionnaire: ECO_QUESTIONNAIRES.occupational_therapist,
    domains: [{ id: "ot_sensory_regulation", label: "ויסות חושי" }],
    contributions: [],
    plans: [],
    overarchingGoals: [],
    environments: [{ id: "classroom", label: "כיתה" }],
    configVersion: 1,
    team: [],
    ...overrides,
  };
}

describe("private ecological workspace panel", () => {
  afterEach(() => cleanup());

  it("shows plan controls and share tools only to the private-child owner", async () => {
    const transport: Pick<EcoTransport, "load" | "mutate"> = {
      load: vi.fn(async () => makeWorkspace()),
      mutate: vi.fn(async () => ({ ok: true as const })),
    };
    render(<PrivateEcologicalPanel
      childId="child-id"
      userId="owner-id"
      transport={transport}
      ownerTools={<button type="button">כלי בעלים</button>}
    />);

    expect(await screen.findByTestId("tab-private-eco-plan")).toBeTruthy();
    expect(screen.getByText("כלי בעלים")).toBeTruthy();
    expect(screen.getByText("בניית תל״א אקולוגית פרטית")).toBeTruthy();
  });

  it("keeps contributors in their own observation view without owner merge tools", async () => {
    const transport: Pick<EcoTransport, "load" | "mutate"> = {
      load: vi.fn(async () => makeWorkspace({
        manager: false,
        currentUserId: "contributor-id",
      })),
      mutate: vi.fn(async () => ({ ok: true as const })),
    };
    render(<PrivateEcologicalPanel
      childId="child-id"
      userId="contributor-id"
      transport={transport}
      ownerTools={<button type="button">כלי בעלים</button>}
    />);

    expect(await screen.findByTestId("tab-private-eco-mine")).toBeTruthy();
    expect(screen.queryByTestId("tab-private-eco-plan")).toBeNull();
    expect(screen.queryByText("כלי בעלים")).toBeNull();
    expect(screen.getByText(/בעל\/ת התיק בוחר\/ת את המקורות/)).toBeTruthy();
  });

  it("does not show contributions or owner controls to a viewer with no final plan", async () => {
    const transport: Pick<EcoTransport, "load" | "mutate"> = {
      load: vi.fn(async () => makeWorkspace({
        manager: false,
        canContribute: false,
        profession: null,
        currentUserId: "viewer-id",
        questionnaire: null,
        contributions: [],
      })),
      mutate: vi.fn(async () => ({ ok: true as const })),
    };
    render(<PrivateEcologicalPanel
      childId="child-id"
      userId="viewer-id"
      transport={transport}
      ownerTools={<button type="button">כלי בעלים</button>}
    />);

    expect(await screen.findByTestId("private-eco-no-access")).toBeTruthy();
    expect(screen.queryByText("כלי בעלים")).toBeNull();
    expect(screen.queryByTestId("tab-private-eco-mine")).toBeNull();
  });
});
