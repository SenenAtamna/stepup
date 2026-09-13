import assert from "node:assert/strict";
import test from "node:test";
import { isClientOnlyRoute } from "../server.mjs";

const validRoutes = [
  "/auth",
  "/dashboard",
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
  "/helpers",
  "/calendar",
  "/shared-with-me",
  "/shared-with-me/share-123",
  "/document-download",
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
  "/child/patient-123/not-real",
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