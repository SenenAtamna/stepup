import assert from "node:assert/strict";
import test from "node:test";
import { isClientOnlyRoute } from "../server.mjs";

const validRoutes = [
  "/auth",
  "/dashboard",
  "/organization",
  "/organization/",
  "/organizations",
  "/organization-document-download",
  "/organization/org-123",
  "/organization/org-123/",
  "/organization/org-123/child/child-456",
  "/organization/child/legacy-child-456",
  "/admin",
  "/admin/users",
  "/admin/organizations",
  "/admin/billing",
  "/admin/messages",
  "/admin/audit",
  "/admin/alerts",
  "/admin/pricing-calculator",
  "/admin/settings",
  "/child/patient-123",
  "/child/patient-123/",
  "/child/patient-123/preparation/prep-456/worksheet",
  "/private-ecological/child-456",
  "/helpers",
  "/calendar",
  "/shared-with-me",
  "/shared-with-me/share-123",
  "/document-download",
  "/email-unsubscribe",
  "/email-unsubscribe/",
  "/child-share",
  "/report-share",
  "/templates",
];

const invalidRoutes = [
  "/dashboard/not-real",
  "/auth/not-real",
  "/admin/not-real",
  "/admin/pricing",
  "/admin/users/not-real",
  "/child",
  "/organization/not-real/path",
  "/organization/org-123/child",
  "/organization/org-123/child/child-456/not-real",
  "/organization/child",
  "/organization-document-download/not-real",
  "/child/patient-123/not-real",
  "/private-ecological/child-456/not-real",
  "/child/patient-123/preparation/prep-456",
  "/child/patient-123/preparation/prep-456/worksheet/not-real",
  "/helpers/not-real",
  "/calendar/not-real",
  "/shared-with-me/share-123/not-real",
  "/document-download/not-real",
];

test("recognizes every client-only React route used for direct navigation", () => {
  for (const route of validRoutes) {
    assert.equal(isClientOnlyRoute(route), true, route);
  }
});

test("rejects unknown nested paths instead of serving the SPA shell", () => {
  for (const route of invalidRoutes) {
    assert.equal(isClientOnlyRoute(route), false, route);
  }
});