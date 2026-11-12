# Task 623: kindergarten-teacher ecological regression

The reusable fixture/API harness is
`scripts/kindergarten-teacher-ecological-regression.mjs`, exposed as
`pnpm run organization:teacher-ecological-regression`.

## Safety

- Set only `SUPABASE_TEST_URL`, `SUPABASE_TEST_ANON_KEY`,
  `SUPABASE_TEST_SERVICE_ROLE_KEY`, `SUPABASE_TEST_PROJECT_REF`, and the
  application URL (`SUPABASE_PRODUCTION_URL` or `VITE_SUPABASE_URL`).
- The harness calls `assertIsolatedTestProject` before setup/cleanup writes and
  refuses a project other than the designated isolated test ref.
- Start the API and both web frontends with the test URL/keys only. Verify both
  transformed browser client modules target the test ref before using the UI.
- The setup command keeps synthetic passwords in a mode-0600 file under the
  system temp directory; do not print, copy, or commit that fixture file.

## Run

1. Run `pnpm run organization:teacher-ecological-regression setup`. Record the
   printed fixture path and use the manager credentials in that protected file
   for the browser login. Setup leaves the manager's profession and child
   assignment untouched so those actions can be tested in the UI.
   For a targeted responsive/API follow-up that does not repeat those UI steps,
   run `TASK623_APP_ORIGIN=https://<isolated-app-origin>
   TASK623_FIXTURE_PATH=<fixture-path> pnpm run
   organization:teacher-ecological-regression prepare`. This sets only the
   organization teacher designation and manager assignment through the real
   authenticated school-clinic API; the manager's private profession is left
   unchanged.
2. At a 390px viewport, sign in as the manager. In
   `/stepup-school-clinic/`, select the synthetic organization, open **צוות**,
   set the manager's own organization profession to **גננת**, and save. Verify
   the UI confirms the private profession was not changed.
3. In **ילדים**, edit the synthetic child, check the manager assignment while
   keeping the peer assignment, save, and open the child. Open **הפרופיל שלי ·
   גננת**, enter the fixture's `expectedClinicAnswer` and `expectedClinicNote`,
   save, reload, and verify both values.
4. In StepUp, open
   `/organization/{mainOrg}/child/{child}` and use the prominent **תל״א אקולוגי
   · הפרופיל שלי · גננת** entry. Enter `expectedStepUpAnswer` and
   `expectedStepUpNote`, save, reload, reopen the profile, and verify the latest
   version and values.
5. Run
   `TASK623_APP_ORIGIN=https://<isolated-app-origin> TASK623_FIXTURE_PATH=<fixture-path> pnpm run organization:teacher-ecological-regression verify`.
   This signs in the three synthetic users and calls the real ecological API:
   it checks the manager's saved answer/note, unchanged private profession,
   org-only teacher designation and assignment; peer own-form isolation; and
   cross-organization denial/own-organization access.
6. Always run
   `TASK623_FIXTURE_PATH=<fixture-path> pnpm run organization:teacher-ecological-regression cleanup`.
   Cleanup deletes only IDs in that run's fixture file and verifies its child
   and organization rows are gone. Restore the normal development workflow
   environment afterward.

## Targeted 390px layout and authorship follow-up

This follow-up does not require saving a manager contribution. After `setup`,
run `prepare`, sign in as the manager, and open the questionnaire in each
authenticated surface at 390×844. On each form page, run this Stagehand
read/assert snippet (the same read-only page evaluation works in Playwright):

```js
await page.setViewportSize(390, 844);
const layout = await page.evaluate(() => {
  const root = document.querySelector(".eco");
  const support = document.querySelector('[data-testid="link-whatsapp-support-floating"]');
  const selector = ".eco input, .eco select, .eco textarea, .eco button, .eco a, .eco [role=checkbox], .eco [role=radio]";
  const label = (el) => {
    const id = el.id ? `#${el.id}` : "";
    const testId = el.getAttribute("data-testid");
    const classes = [...el.classList].slice(0, 3).map((name) => `.${name}`).join("");
    return `${el.tagName.toLowerCase()}${id}${classes}${testId ? `[data-testid=${testId}]` : ""}`;
  };
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
  };
  const controls = root ? [...root.querySelectorAll(selector)].filter((el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden";
  }) : [];
  const ancestors = (el) => {
    const chain = [];
    for (let p = el?.parentElement; p && chain.length < 5; p = p.parentElement) {
      const s = getComputedStyle(p);
      chain.push({ element: label(p), overflowX: s.overflowX, width: p.getBoundingClientRect().width });
    }
    return chain;
  };
  const clippedControls = controls.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.left < -1 || r.right > window.innerWidth + 1;
  }).map((el) => ({ element: label(el), box: box(el), ancestors: ancestors(el) }));
  const supportBox = support ? box(support) : null;
  const supportOverlaps = supportBox ? controls.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.left < supportBox.right && r.right > supportBox.x
      && r.top < supportBox.bottom && r.bottom > supportBox.y;
  }).map((el) => ({ element: label(el), box: box(el), ancestors: ancestors(el) })) : [];
  const doc = document.documentElement;
  const body = document.body;
  const noPageOverflow = doc.scrollWidth <= doc.clientWidth + 1
    && body.scrollWidth <= body.clientWidth + 1;
  return {
    ok: Boolean(root) && noPageOverflow && clippedControls.length === 0 && supportOverlaps.length === 0,
    viewport: { innerWidth: window.innerWidth, innerHeight: window.innerHeight },
    document: { clientWidth: doc.clientWidth, scrollWidth: doc.scrollWidth, bodyClientWidth: body.clientWidth, bodyScrollWidth: body.scrollWidth },
    noPageOverflow,
    clippedControls,
    support: support ? { box: supportBox, position: getComputedStyle(support).position, ancestors: ancestors(support) } : null,
    supportOverlaps,
  };
});
if (!layout.ok) throw new Error(JSON.stringify(layout, null, 2));
```

The report includes offending control/support bounding boxes and ancestor
overflow styles for triage. Run it once in the clinic ecological form and once
in the StepUp ecological profile; retain each returned object as evidence.
Then run
`TASK623_APP_ORIGIN=https://<isolated-app-origin> TASK623_FIXTURE_PATH=<fixture-path> pnpm run organization:teacher-ecological-regression verify-authorship`.
That authenticated negative API check submits a peer contribution carrying
forged `authorId`, `author_id`, `userId`, and `user_id` values for the manager,
then confirms the server rejected it without a peer write or attributed it
only to the authenticated peer and left the manager contribution unchanged.

The script does not automate browser clicks; it supplies isolated synthetic
records, real authenticated API verification, and scoped cleanup for the
manual Stagehand UI journey above.
