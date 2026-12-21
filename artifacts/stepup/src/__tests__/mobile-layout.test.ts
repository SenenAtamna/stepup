import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(resolve(__dirname, path), "utf8");

describe("session and child-profile mobile layout contracts", () => {
  it("removes the in-flow support banner and uses the dynamic mobile viewport", () => {
    const app = source("../App.tsx");
    const layout = source("../components/DashboardLayout.tsx");
    const support = source("../components/AdminWhatsAppHelp.tsx");

    expect(app).not.toContain("FloatingSupportHelp");
    expect(app).not.toContain("AdminWhatsAppHelp");
    expect(app).toContain("min-h-[100dvh]");
    expect(layout).toContain("min-h-[100dvh]");
    expect(layout).not.toContain("overflow-y-auto p-3");
    expect(layout).toContain("pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))]");
    expect(support).not.toContain("תמיכה 24/7");
    expect(support).not.toContain("variant === \"floating\"");
  });

  it("shares a presentation-only child-profile tab switcher across both profile routes", () => {
    const privateProfile = source("../pages/ChildProfile.tsx");
    const organizationProfile = source("../pages/OrganizationChildProfile.tsx");
    const switcher = source("../components/child-profile/ChildProfileTabSwitcher.tsx");

    expect(privateProfile).toContain("ChildProfileTabSwitcher");
    expect(organizationProfile).toContain("ChildProfileTabSwitcher");
    expect(switcher).toContain("grid-cols-2");
    expect(switcher).toContain("md:grid-cols-[repeat(var(--tab-count),minmax(0,1fr))]");
    expect(switcher).toContain("col-span-2 md:col-span-1");
    expect(switcher).toContain("min-h-11");
    expect(switcher).not.toMatch(/\b(?:invokeApi|supabase|useQuery)\b/);
    expect(organizationProfile).toContain("canRecordSession");
    expect(organizationProfile).not.toContain('id: "smart_area"');
    expect(organizationProfile).toContain('id: "programs"');
    expect(organizationProfile).toContain('id: "documents"');
    expect(organizationProfile).toContain('id: "team"');
    expect(organizationProfile).toContain('compact');
    expect(organizationProfile).toContain('organization-program-tab-');
  });

  it("reserves the mobile sticky action bar and safe area on both child profiles", () => {
    expect(source("../pages/ChildProfile.tsx"))
      .toContain("pb-[calc(7rem+env(safe-area-inset-bottom))]");
    expect(source("../pages/OrganizationChildProfile.tsx"))
      .toContain("pb-[calc(7rem+env(safe-area-inset-bottom))]");
  });

  it("keeps every child-profile hook above its loading and missing-data returns", () => {
    for (const pagePath of ["../pages/ChildProfile.tsx", "../pages/OrganizationChildProfile.tsx"]) {
      const page = source(pagePath);
      const firstGuard = page.indexOf("if (loading) {");
      expect(firstGuard, `${pagePath} has a render guard`).toBeGreaterThan(-1);
      expect(
        /\b(?:React\.)?use(?:State|Effect|Memo|Callback|Ref)\s*\(/.test(page.slice(firstGuard)),
        `${pagePath} must not call hooks after its first render guard`,
      ).toBe(false);
    }
  });

  it("uses dynamic viewport scrolling and sticky save actions for session dialogs", () => {
    const privateDialog = source("../components/SessionDialog.tsx");
    const organizationPage = source("../pages/OrganizationChildProfile.tsx");
    const organizationForm = source("../components/OrganizationSessionForm.tsx");
    expect(privateDialog).toContain("session-dialog-content");
    expect(privateDialog).toContain("max-h-[90dvh]");
    expect(organizationPage).toContain("organization-session-dialog");
    expect(organizationPage).toContain("max-h-[90dvh]");
    expect(organizationForm).toContain("sticky bottom-0");
  });

  it("prevents mobile input zoom in session and parent-summary fields", () => {
    const css = source("../index.css");
    expect(css).toContain("@media (max-width: 767px)");
    expect(css).toContain(".session-dialog-content textarea");
    expect(css).toContain(".organization-session-form [role=\"combobox\"]");
    expect(css).toContain("font-size: 16px !important");
  });

  it("keeps agreed-goal text wrap-safe and quick actions thumb-sized", () => {
    const summary = source("../components/AgreedGoalsSummary.tsx");
    expect(summary).toContain("break-words");
    expect(summary).toContain("[overflow-wrap:anywhere]");
    expect(summary).toContain("min-h-11");
    expect(summary).toContain("min-w-[9rem]");
    expect(summary).toContain("button-filter-my-agreed-goals");
    expect(summary).toContain("button-filter-all-team-goals");
    expect(summary).toContain("<details");
    expect(summary).toContain("text-goal-last-practiced-");
  });

  it("keeps identity, organization actions, profile navigation, and sidebar items unified", () => {
    const privateProfile = source("../pages/ChildProfile.tsx");
    const organizationProfile = source("../pages/OrganizationChildProfile.tsx");
    const sidebar = source("../components/DashboardLayout.tsx");
    expect(privateProfile).toContain('searchParams.get("report") ? "documents" : initialSection');
    expect(privateProfile).toContain('requestedSection === "annual_plan" || requestedSection === "profile"');
    expect(privateProfile).toContain("private-child-profile-header");
    expect(organizationProfile).toContain("organization-child-profile-header");
    expect(organizationProfile).toContain("עריכת פרופיל מקצועי");
    expect(organizationProfile).toContain("תצפיות");
    expect(organizationProfile).toContain("organization-agreed-goals-count");
    expect(organizationProfile).not.toContain("text-organization-child-name");
    expect((sidebar.match(/label: 'מסמכים'/g) || []).length).toBe(1);
    expect(sidebar).toContain("items.findIndex((candidate) => candidate.path === item.path)");
  });

  it("keeps guided and ecological questionnaires thumb-friendly and safe-area aware", () => {
    const guided = source("../components/GuidedQuestionnaire.tsx");
    const editProfile = source("../components/EditChildDialog.tsx");
    const organizationProfile = source("../components/OrganizationClinicalProfileEditor.tsx");
    const questionField = source("../../../../lib/stepup-catalog/src/ecological/QuestionField.tsx");
    const contributionEditor = source("../../../../lib/stepup-catalog/src/ecological/ContributionEditor.tsx");
    const ecologicalStyles = source("../../../../lib/stepup-catalog/src/ecological/EcoStyles.tsx");
    expect(guided).toContain("guided-questionnaire-domain-stepper");
    expect(guided).toContain("w-full min-w-0 max-w-full gap-2 overflow-x-auto");
    expect(guided).toContain("overflow-x-clip");
    expect(editProfile).toContain("max-w-[95vw] sm:max-w-[950px]");
    expect(editProfile).toContain("max-h-[90dvh] overflow-x-hidden");
    expect(editProfile).toContain("guided-profile-form w-full min-w-0");
    expect(organizationProfile).toContain("guided-profile-form w-full min-w-0 max-w-full");
    expect(guided).toContain("min-h-12 w-full");
    expect(guided).toContain("env(safe-area-inset-bottom)");
    expect(guided).toContain("נשמר אוטומטית");
    expect(questionField).toContain("+ הוספת הערה / פירוט");
    expect(questionField).toContain("aria-expanded={noteOpen}");
    expect(contributionEditor).toContain("eco-sticky-footer");
    expect(ecologicalStyles).toContain("min-height:48px");
    expect(ecologicalStyles).toContain("font-size:16px");
    expect(ecologicalStyles).toContain("safe-area-inset-bottom");
  });
});
