// Live verification that the RESTRICTIVE RLS subscription-gate policies are
// applied in the target Supabase project. Simulates the exact attack the code
// review flagged: an expired user holding an ALREADY-ISSUED JWT hitting
// PostgREST directly.
//
// Steps:
//  1. Seed a confirmed user (service-role admin API) with an active profile.
//  2. Sign in → capture JWT while active.
//  3. Verify the JWT can read its own profile + children rows (baseline).
//  4. Flip profile to expired (service role).
//  5. Re-use the SAME JWT: SELECT + INSERT against protected tables must be
//     denied (0 rows / error) — proving live RLS enforcement.
//  6. Flip back to active: same JWT works again (immediate restore).
//  7. Cleanup.
const URL = process.env.VITE_SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY;
const SVC = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !ANON || !SVC) { console.error("missing env"); process.exit(2); }

const svcH = { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json" };
const tag = `rlsverify_${Date.now()}`;
const email = `${tag}@stepupapp.co`;
const password = `Pw_${tag}!`;
let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

// 1. seed
const cr = await fetch(`${URL}/auth/v1/admin/users`, { method: "POST", headers: svcH, body: JSON.stringify({ email, password, email_confirm: true }) });
if (!cr.ok) { console.error("seed failed", cr.status, await cr.text()); process.exit(2); }
const { id } = await cr.json();
const setProfile = async (fields) => {
  const r = await fetch(`${URL}/rest/v1/profiles?id=eq.${id}`, { method: "PATCH", headers: { ...svcH, Prefer: "return=minimal" }, body: JSON.stringify(fields) });
  if (!r.ok) throw new Error(`setProfile ${r.status} ${await r.text()}`);
};
try {
  await setProfile({ subscription_status: "active", payment_exempt: false });

  // 2. sign in while active → JWT
  const tr = await fetch(`${URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  if (!tr.ok) throw new Error(`signin ${tr.status} ${await tr.text()}`);
  const { access_token: jwt } = await tr.json();
  const userH = { apikey: ANON, Authorization: `Bearer ${jwt}` };
  const rest = async (path, init = {}) => {
    const r = await fetch(`${URL}/rest/v1/${path}`, { ...init, headers: { ...userH, "Content-Type": "application/json", ...(init.headers || {}) } });
    let body = null; try { body = await r.json(); } catch {}
    return { status: r.status, body };
  };

  // 3. baseline: active user reads own profile + children
  const p0 = await rest(`profiles?id=eq.${id}&select=id,subscription_status`);
  check("active JWT reads own profile", p0.status === 200 && Array.isArray(p0.body) && p0.body.length === 1, `status=${p0.status} rows=${p0.body?.length}`);
  const c0 = await rest(`children?select=id&limit=1`);
  check("active JWT can query children table", c0.status === 200, `status=${c0.status}`);

  // 4. expire the user (service role; JWT unchanged)
  await setProfile({ subscription_status: "expired" });

  // 5. SAME JWT must now be denied by RESTRICTIVE RLS
  // NOTE: `profiles` is intentionally NOT gated — the client must be able to
  // read its own profile to display the "subscription inactive" screen.
  const p1 = await rest(`profiles?id=eq.${id}&select=id&limit=1`);
  check("expired JWT: own profile still readable (by design, for block screen)", p1.status === 200, `status=${p1.status}`);
  const c1 = await rest(`children?select=id&limit=1`);
  const childDenied = c1.status !== 200 || (Array.isArray(c1.body) && c1.body.length === 0);
  // For children (user owns none) empty result is ambiguous; INSERT is decisive:
  const ins = await rest(`children`, { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ therapist_id: id, name: `rls_probe_${tag}` }) });
  const insertDenied = ins.status >= 400;
  check("expired JWT: children SELECT yields nothing/denied", childDenied, `status=${c1.status}`);
  check("expired JWT: INSERT into children denied", insertDenied, `status=${ins.status} ${JSON.stringify(ins.body)?.slice(0, 120)}`);

  // Sanity that denial comes from the subscription gate, not broken creds:
  // 6. restore active → same JWT works again
  await setProfile({ subscription_status: "active" });
  const p2 = await rest(`profiles?id=eq.${id}&select=id&limit=1`);
  check("reactivated: same JWT reads profile again", p2.status === 200 && p2.body?.length === 1, `status=${p2.status} rows=${p2.body?.length}`);
  const ins2 = await rest(`children`, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ therapist_id: id, name: `rls_probe_ok_${tag}` }) });
  check("reactivated: same JWT can INSERT child", ins2.status === 201, `status=${ins2.status} ${JSON.stringify(ins2.body)?.slice(0, 120)}`);
  if (ins2.status === 201 && ins2.body?.[0]?.id) {
    await fetch(`${URL}/rest/v1/children?id=eq.${ins2.body[0].id}`, { method: "DELETE", headers: svcH });
  }
} finally {
  // 7. cleanup
  await fetch(`${URL}/rest/v1/children?therapist_id=eq.${id}`, { method: "DELETE", headers: svcH }).catch(() => {});
  await fetch(`${URL}/rest/v1/profiles?id=eq.${id}`, { method: "DELETE", headers: svcH }).catch(() => {});
  await fetch(`${URL}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: svcH }).catch(() => {});
}
console.log(failures === 0 ? "\nALL LIVE RLS CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
