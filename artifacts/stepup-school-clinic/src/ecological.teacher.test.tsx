import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EcologicalPanel } from "@workspace/stepup-catalog/ecological-panel";
import { ecoFixture, fixtureTransport } from "./test-fixtures/ecological";

afterEach(() => cleanup());

describe("ecological panel teacher fixture", () => {
  it("teacher sees her own answers selected by author AND profession", async () => {
    render(<EcologicalPanel organizationId="org" childId="c1" transport={fixtureTransport(ecoFixture())} />);
    expect(await screen.findByTestId("tab-eco-mine")).toHaveTextContent("הפרופיל שלי · גננת");
    expect(screen.getByTestId("text-teacher-directions")).toBeInTheDocument();
    const editor = screen.getByTestId("eco-my-profile");
    expect(editor).toHaveTextContent("גרסה 2");
    expect(editor).not.toHaveTextContent("גרסה 7");
    expect(editor).not.toHaveTextContent("גרסה 9");
  });

  it("ordinary teacher has no builder or settings", async () => {
    render(<EcologicalPanel organizationId="org" childId="c1" transport={fixtureTransport(ecoFixture())} />);
    await screen.findByTestId("tab-eco-mine");
    expect(screen.queryByTestId("tab-eco-plan")).toBeNull();
    expect(screen.queryByTestId("tab-eco-settings")).toBeNull();
    expect(screen.queryByTestId("eco-team-permissions")).toBeNull();
  });

  it("manager who is also a teacher keeps builder and read-only team config link", async () => {
    render(<EcologicalPanel organizationId="org" childId="c1" transport={fixtureTransport(ecoFixture({ manager: true }))} />);
    expect(await screen.findByTestId("tab-eco-mine")).toHaveTextContent("הפרופיל שלי · גננת");
    expect(screen.getByTestId("tab-eco-plan")).toBeInTheDocument();
    expect(screen.getByTestId("tab-eco-settings")).toBeInTheDocument();
    expect(screen.getByTestId("link-org-team-config")).toHaveAttribute("href", "/stepup-school-clinic/org/org/team");
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("shows kindergarten terms in the questionnaire but saves the approved source option unchanged", async () => {
    const workspace = ecoFixture();
    workspace.questionnaire = {
      ...workspace.questionnaire!,
      sections: [{
        section_id: "s1",
        section_title: "השתתפות בכיתה",
        fields: [{
          id: "activity", label: "פעילות בכיתה", type: "single_select", required: false,
          options: ["משחק בכיתה"],
        }],
      }],
    };
    workspace.environments = [{ id: "yard", label: "חצר בית הספר" }];
    const transport = fixtureTransport(workspace);
    render(<EcologicalPanel organizationId="org" childId="c1" transport={transport} />);

    expect(await screen.findByTestId("eco-questionnaire-domain-step-s1"))
      .toHaveTextContent("השתתפות בגן");
    fireEvent.click(screen.getByRole("radio", { name: "משחק בגן" }));
    fireEvent.click(screen.getByTestId("button-save-contribution"));

    await waitFor(() => expect(transport.mutate).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.objectContaining({
        action: "contribution",
        content: expect.objectContaining({ answers: { activity: "משחק בכיתה" } }),
      }),
    ));
  });
});
