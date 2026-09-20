import { beforeEach, describe, expect, it, vi } from "vitest";

const { customFetch } = vi.hoisted(() => ({
  customFetch: vi.fn(),
}));

vi.mock("@workspace/api-client-react", () => ({
  customFetch,
}));

import { fetchOrganizationContext, leaveOrganization } from "./mobile-api";

const organizationOne = {
  id: "organization-one",
  name: "ארגון ראשון",
  organization_role: "therapist",
};
const organizationTwo = {
  id: "organization-two",
  name: "ארגון שני",
  organization_role: "therapist",
};

describe("mobile multi-organization context", () => {
  beforeEach(() => {
    customFetch.mockReset();
  });

  it("keeps the remaining organization's assignment after leaving the selected organization", async () => {
    customFetch
      .mockResolvedValueOnce({
        organizations: [organizationOne, organizationTwo],
        active_organization_id: organizationOne.id,
        organization: organizationOne,
        organization_role: "therapist",
        pending_request: null,
        pending_requests: [],
        organization_patients: [{ id: "patient-one", name: "מטופל ראשון" }],
      })
      .mockResolvedValueOnce({
        organizations: [organizationOne, organizationTwo],
        active_organization_id: organizationTwo.id,
        organization: organizationTwo,
        organization_role: "therapist",
        pending_request: null,
        pending_requests: [],
        organization_patients: [{ id: "patient-two", name: "מטופל שני" }],
      })
      .mockResolvedValueOnce({
        success: true,
        active_organization_id: organizationTwo.id,
      })
      .mockResolvedValueOnce({
        organizations: [organizationTwo],
        active_organization_id: organizationTwo.id,
        organization: organizationTwo,
        organization_role: "therapist",
        pending_request: null,
        pending_requests: [],
        organization_patients: [{ id: "patient-two", name: "מטופל שני" }],
      });

    const initial = await fetchOrganizationContext();
    expect(initial.organizations).toHaveLength(2);
    expect(initial.organization_patients).toEqual([{ id: "patient-one", name: "מטופל ראשון" }]);

    const switched = await fetchOrganizationContext(organizationTwo.id);
    expect(switched.active_organization_id).toBe(organizationTwo.id);
    expect(switched.organization_patients).toEqual([{ id: "patient-two", name: "מטופל שני" }]);

    await expect(leaveOrganization(organizationOne.id)).resolves.toEqual({
      success: true,
      active_organization_id: organizationTwo.id,
    });

    const refreshed = await fetchOrganizationContext();
    expect(refreshed.organizations).toEqual([organizationTwo]);
    expect(refreshed.active_organization_id).toBe(organizationTwo.id);
    expect(refreshed.organization_patients).toEqual([{ id: "patient-two", name: "מטופל שני" }]);

    expect(customFetch).toHaveBeenNthCalledWith(
      2,
      "/api/organization-context",
      expect.objectContaining({
        body: JSON.stringify({ organization_id: organizationTwo.id }),
      }),
    );
    expect(customFetch).toHaveBeenNthCalledWith(
      3,
      "/api/organization-leave",
      expect.objectContaining({
        body: JSON.stringify({ organization_id: organizationOne.id }),
      }),
    );
  });
});