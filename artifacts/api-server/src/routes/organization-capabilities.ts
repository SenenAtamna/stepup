import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { GetOrganizationCapabilitiesParams, GetOrganizationCapabilitiesResponse, SaveOrganizationCapabilitiesBody } from "@workspace/api-zod";
import { optionalCapabilities } from "@workspace/stepup-catalog/organization-capabilities";
import { CapabilityError, loadOrganizationCapabilities } from "../lib/organization-capabilities";

const router: IRouter = Router();
router.route("/admin/organizations/:organizationId/capabilities").all(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (!["GET", "PUT"].includes(req.method)) { res.sendStatus(405); return; }
    if (!req.headers.authorization) { res.sendStatus(401); return; }
    const options = { auth: { persistSession: false, autoRefreshToken: false } };
    const caller = createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_ANON_KEY!, {
      ...options, global: { headers: { Authorization: req.headers.authorization } },
    });
    const admin = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
    const { data: { user }, error } = await caller.auth.getUser();
    if (error || !user) { res.sendStatus(401); return; }
    const profile = await admin.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
    if (profile.error) throw profile.error;
    if (profile.data?.is_admin !== true) { res.status(403).json({ error: "הפעולה מותרת למנהל/ת המערכת בלבד" }); return; }
    const params = GetOrganizationCapabilitiesParams.safeParse(req.params);
    if (!params.success) { res.status(400).json({ error: "מזהה ארגון לא תקין" }); return; }
    const { organizationId } = params.data;
    const organization = await admin.from("organizations").select("id").eq("id", organizationId).maybeSingle();
    if (organization.error) throw organization.error;
    if (!organization.data) { res.status(404).json({ error: "הארגון לא נמצא" }); return; }
    if (req.method === "PUT") {
      const body = SaveOrganizationCapabilitiesBody.safeParse(req.body);
      if (!body.success || Object.keys(body.data.overrides).some((key) => !optionalCapabilities.some((item) => item.key === key))) {
        res.status(400).json({ error: "תוספת לא מוכרת או ערך לא תקין" }); return;
      }
      // Verify registry/default parity before changing any persisted state.
      await loadOrganizationCapabilities(admin, organizationId);
      const saved = await caller.rpc("set_organization_capabilities", {
        p_organization_id: organizationId, p_overrides: body.data.overrides,
      });
      if (saved.error) {
        if (saved.error.code === "42501") { res.sendStatus(403); return; }
        if (saved.error.code === "P0002") { res.sendStatus(404); return; }
        throw saved.error;
      }
    }
    res.json(GetOrganizationCapabilitiesResponse.parse(await loadOrganizationCapabilities(admin, organizationId)));
  } catch (error) {
    req.log?.error({ err: error }, "Organization capability configuration failed");
    res.status(error instanceof CapabilityError ? error.status : 503).json({
      error: "לא ניתן לטעון או לשמור את הגדרות התוספות. נסו שוב.",
      code: "capability_configuration_unavailable",
    });
  }
});
export default router;
