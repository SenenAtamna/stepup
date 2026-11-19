import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  cleanupManagedBrowserFixture,
  createManagedBrowserFixture,
  createPort,
  launchChromium,
  recoverInterruptedRuns,
  requiredEnv,
  startProxy,
  startService,
  stopService,
  waitForExpression,
  waitForHttp,
} from "./organization-browser-smoke.mjs";

const testUrl = process.env.SUPABASE_TEST_URL ?? "";
const anonKey = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const serviceKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const testProjectRef = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const clinicPath = "/stepup-school-clinic/";

function serviceHeaders(extra = {}) {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function insertTestRow(table, row) {
  const response = await fetch(`${testUrl}/rest/v1/${table}`, {
    method: "POST",
    headers: serviceHeaders({ Prefer: "return=representation" }),
    body: JSON.stringify(row),
  });
  if (!response.ok) {
    throw new Error(`Could not create isolated TACHI fixture in ${table}: HTTP ${response.status} ${await response.text()}`);
  }
  const rows = await response.json();
  return rows[0];
}

async function patchTestRows(table, filter, values) {
  const response = await fetch(`${testUrl}/rest/v1/${table}?${filter}`, {
    method: "PATCH",
    headers: serviceHeaders({ Prefer: "return=minimal" }),
    body: JSON.stringify(values),
  });
  if (!response.ok) {
    throw new Error(`Could not update isolated TACHI fixture in ${table}: HTTP ${response.status} ${await response.text()}`);
  }
}

async function deleteTestRows(table, filter) {
  const response = await fetch(`${testUrl}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: serviceHeaders(),
  });
  if (!response.ok) {
    throw new Error(`Could not clean isolated TACHI fixture from ${table}: HTTP ${response.status} ${await response.text()}`);
  }
}

async function selectTestRows(table, query) {
  const response = await fetch(`${testUrl}/rest/v1/${table}?${query}`, {
    headers: serviceHeaders(),
  });
  if (!response.ok) {
    throw new Error(`Could not verify isolated TACHI fixture in ${table}: HTTP ${response.status} ${await response.text()}`);
  }
  return response.json();
}

async function signInTestUser(account) {
  const response = await fetch(`${testUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: account.email, password: account.password }),
  });
  if (!response.ok) throw new Error(`Disposable organization sign-in failed: HTTP ${response.status}`);
  const session = await response.json();
  return {
    ...session,
    expires_at: session.expires_at ?? Math.floor(Date.now() / 1000) + (session.expires_in ?? 3600),
  };
}

function setValueExpression(selector, value, index = 0) {
  return `(() => {
    const fields = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const field = fields[${index}];
    if (!field) throw new Error("Missing form field " + ${JSON.stringify(selector)} + " at index " + ${index});
    const next = ${JSON.stringify(value)};
    if (field instanceof HTMLSelectElement) {
      if (![...field.options].some((option) => option.value === next)) {
        throw new Error("Expected option is not available for " + ${JSON.stringify(selector)} + ": " + next);
      }
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(field, next);
      field.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value").set.call(field, next);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return fields.length;
  })()`;
}

async function fillLabel(client, label, value, index = 0) {
  await client.evaluate(setValueExpression(`[aria-label=${JSON.stringify(label)}]`, value, index));
}

async function fillAllLabels(client, label, values) {
  const result = await client.evaluate(`(() => {
    const fields = [...document.querySelectorAll('[aria-label=' + ${JSON.stringify(JSON.stringify(label))} + ']')];
    const values = ${JSON.stringify(values)};
    if (fields.length < values.length) {
      throw new Error("Expected " + values.length + " fields for " + ${JSON.stringify(label)} + ", found " + fields.length);
    }
    values.forEach((next, index) => {
      const field = fields[index];
      if (field instanceof HTMLSelectElement) {
        if (![...field.options].some((option) => option.value === next)) {
          throw new Error("Expected option is not available for " + ${JSON.stringify(label)} + ": " + next);
        }
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(field, next);
        field.dispatchEvent(new Event("change", { bubbles: true }));
      } else {
        const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, "value").set.call(field, next);
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    return fields.length;
  })()`);
  if (result < values.length) throw new Error(`Only ${result} fields found for ${label}`);
}

async function selectCheckboxesInGroup(client, groupLabel, options) {
  await client.evaluate(`(() => {
    const fieldsets = [...document.querySelectorAll("fieldset")];
    const fieldset = fieldsets.find((item) =>
      item.querySelector("legend")?.textContent?.trim() === ${JSON.stringify(groupLabel)});
    if (!fieldset) throw new Error("Checkbox group not found: " + ${JSON.stringify(groupLabel)});
    for (const option of ${JSON.stringify(options)}) {
      const label = [...fieldset.querySelectorAll("label")].find((item) =>
        item.textContent?.trim().includes(option));
      const checkbox = label?.querySelector('input[type="checkbox"]');
      if (!checkbox) throw new Error("Checkbox option not found: " + option);
      if (!checkbox.checked) checkbox.click();
    }
  })()`);
}

async function installBrowserSession(client, baseUrl, account, entryPath = "/") {
  const origin = new URL(baseUrl).origin;
  const session = await signInTestUser(account);
  await client.send("Page.navigate", { url: `${baseUrl}${entryPath}` });
  await waitForExpression(client, `window.location.origin === ${JSON.stringify(origin)} && Boolean(document.querySelector("#root"))`, "test app origin");
  await client.evaluate("localStorage.clear(); sessionStorage.clear();");
  await client.evaluate(
    `localStorage.setItem(${JSON.stringify(`sb-${testProjectRef}-auth-token`)}, ${JSON.stringify(JSON.stringify(session))})`,
  );
  return session;
}

async function openChildRoute(client, baseUrl, path, label) {
  await client.send("Page.navigate", { url: `${baseUrl}${path}` });
  await waitForExpression(
    client,
    `window.location.pathname === ${JSON.stringify(path)} && Boolean(document.querySelector('[data-testid="organization-child-identity"]'))`,
    label,
  );
}

async function clickSelector(client, selector, label) {
  await client.evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) throw new Error("Missing browser click target: " + ${JSON.stringify(selector)});
    element.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  })()`);
  await new Promise((resolve) => setTimeout(resolve, 150));
  const point = await client.evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) throw new Error("Missing browser click target: " + ${JSON.stringify(selector)});
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  await client.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
  await client.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
  await client.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
  await new Promise((resolve) => setTimeout(resolve, 100));
}

async function typeIntoSelector(client, selector, value, label) {
  await clickSelector(client, selector, label);
  await client.send("Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA", modifiers: 2 });
  await client.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA", modifiers: 2 });
  await client.send("Input.insertText", { text: value });
}

async function openProfessionalProfile(client, label) {
  const profileTab = '[data-testid="organization-child-record-tabs"] [role="tab"][aria-label="מידע נוסף"]';
  await clickSelector(client, profileTab, `${label} additional-information tab`);
  await waitForExpression(
    client,
    `document.querySelector(${JSON.stringify(profileTab)})?.getAttribute("data-state") === "active"`,
    `${label} additional-information tab`,
  );
  await clickSelector(client, '[data-testid="organization-more-profile-trigger"]', `${label} professional-profile section`);
  await waitForExpression(client, 'Boolean(document.querySelector(\'[data-testid="organization-clinical-profile"]\'))', `${label} profile form`);
}

async function saveProfessionalProfile(client, profile, childId, organizationId, mainBaseUrl, networkDiagnostics) {
  await installBrowserSession(client, mainBaseUrl, profile.account);
  await openChildRoute(
    client,
    mainBaseUrl,
    `/organization/${organizationId}/child/${childId}`,
    `${profile.label} child record`,
  );
  await openProfessionalProfile(client, profile.label);
  await waitForExpression(
    client,
    'Boolean(document.querySelector("#organization-profile-background") && document.querySelector("#organization-profile-strengths"))',
    `${profile.label} professional profile fields`,
  );

  const marker = `${profile.marker} ${organizationId.slice(0, 8)}`;
  await typeIntoSelector(client, "#organization-profile-background", `${marker}: הקשר והתפקוד`, `${profile.label} background`);
  await typeIntoSelector(client, "#organization-profile-strengths", `${marker}: חוזקות ותחומי עניין`, `${profile.label} strengths`);
  await typeIntoSelector(client, "#organization-profile-adaptations", `${marker}: תמיכות והתאמות`, `${profile.label} accommodations`);
  if (await client.evaluate('Boolean(document.querySelector("#organization-profile-diagnosis"))')) {
    await typeIntoSelector(client, "#organization-profile-diagnosis", `${marker}: מידע תפקודי`, `${profile.label} functional context`);
  }
  await clickSelector(client, '[data-testid^="guided-question-option-"]', `${profile.label} questionnaire answer`);
  await waitForExpression(
    client,
    'Boolean(document.querySelector(\'[data-testid="button-save-organization-clinical-profile"]\')) && !document.querySelector(\'[data-testid="button-save-organization-clinical-profile"]\').disabled',
    `${profile.label} profile save action`,
  );
  await clickSelector(client, '[data-testid="button-save-organization-clinical-profile"]', `${profile.label} save profile`);
  const query = `child_id=eq.${encodeURIComponent(childId)}&therapist_id=eq.${encodeURIComponent(profile.account.id)}&select=id,profession,content`;
  let rows = [];
  const saveDeadline = Date.now() + 15_000;
  while (Date.now() < saveDeadline) {
    rows = await selectTestRows("school_clinic_child_profiles", query);
    if (rows.length === 1) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const saved = rows[0];
  if (
    rows.length !== 1
    || saved.profession !== profile.profession
    || !String(saved.content?.background ?? "").includes(marker)
    || !String(saved.content?.strengths ?? "").includes(marker)
    || !Object.values(saved.content?.answers ?? {}).some((answers) => Array.isArray(answers) && answers.length > 0)
  ) {
    const state = await client.evaluate(`(() => ({
      background: document.querySelector("#organization-profile-background")?.value ?? null,
      strengths: document.querySelector("#organization-profile-strengths")?.value ?? null,
      adaptations: document.querySelector("#organization-profile-adaptations")?.value ?? null,
      saveButton: {
        exists: Boolean(document.querySelector('[data-testid="button-save-organization-clinical-profile"]')),
        disabled: document.querySelector('[data-testid="button-save-organization-clinical-profile"]')?.disabled ?? null,
      },
      notices: [...document.querySelectorAll('[role="alert"], [role="status"]')].map((item) => item.innerText).filter(Boolean),
    }))()`);
    throw new Error(`${profile.label} professional details were not persisted through the profile UI: ${JSON.stringify({
      rows,
      state,
      network: networkDiagnostics,
    })}`);
  }
}

async function openPlanPanel(client, childId, label) {
  await waitForExpression(
    client,
    'Boolean(document.querySelector(\'[data-testid="organization-plan-documents"]\'))',
    `${label} plan documents section`,
  );
  await clickSelector(client, '[data-testid="tab-tachi-plan"]', `${label} TACHI tab`);
  await waitForExpression(
    client,
    'document.querySelector(\'[data-testid="tab-tachi-plan"]\')?.getAttribute("aria-pressed") === "true"',
    `${label} TACHI plan tab`,
  );
  await waitForExpression(
    client,
    '!document.querySelector(\'[data-testid="organization-plan-documents"]\')?.innerText.includes("טוען תוכניות…")',
    `${label} plan documents loaded`,
  );
}

async function createChildThroughUi(client, baseUrl, fixture, staff, schoolYear, childName) {
  const listPath = `${clinicPath}org/${fixture.organization.id}/children`;
  await installBrowserSession(client, baseUrl, fixture.managerUser, clinicPath);
  await client.send("Page.navigate", { url: `${baseUrl}${listPath}` });
  await waitForExpression(
    client,
    `window.location.pathname === ${JSON.stringify(listPath)} && Boolean(document.querySelector('[data-testid="button-add-child"]'))`,
    "manager child list",
  );
  await client.evaluate('document.querySelector(\'[data-testid="button-add-child"]\')?.click()');
  await waitForExpression(client, 'Boolean(document.querySelector(\'[data-testid="input-child-name"]\'))', "new child form");
  await client.evaluate(setValueExpression('[data-testid="input-child-name"]', childName));
  await client.evaluate(setValueExpression('[data-testid="input-child-age"]', "9"));
  await client.evaluate(setValueExpression('[data-testid="input-child-class"]', "ג׳3"));
  await client.evaluate(setValueExpression('[data-testid="select-child-educational-setting"]', "mainstream_personal_eligibility"));
  await client.evaluate(`(() => {
    const track = document.querySelector('[data-testid="option-track-tachi"] input');
    if (!track) throw new Error("TACHI track option is missing");
    if (!track.checked) track.click();
    for (const id of ${JSON.stringify(staff.map((member) => member.id))}) {
      const checkbox = document.querySelector('[data-testid="checkbox-child-therapist-' + id + '"]');
      if (!checkbox) throw new Error("Assigned team member is missing from the child form: " + id);
      if (!checkbox.checked) checkbox.click();
    }
  })()`);
  await client.evaluate('document.querySelector(\'[data-testid="button-save-child"]\')?.click()');
  await waitForExpression(
    client,
    `window.location.pathname === ${JSON.stringify(listPath)} && document.body.innerText.includes(${JSON.stringify(childName)}) && !document.querySelector('[data-testid="input-child-name"]')`,
    "anonymous grade-three TACHI child saved through the UI",
  );

  const rows = await selectTestRows(
    "school_clinic_children",
    `organization_id=eq.${encodeURIComponent(fixture.organization.id)}&name=eq.${encodeURIComponent(childName)}&select=id,name,age,class_name,active_track,active_track_manually_set`,
  );
  if (rows.length !== 1) throw new Error("The UI-created anonymous child was not persisted exactly once");
  const child = rows[0];
  if (
    child.age !== 9
    || child.class_name !== "ג׳3"
    || child.active_track !== "tachi"
  ) {
    throw new Error(`The UI-created student has incorrect grade, age, or TACHI track: ${JSON.stringify(child)}`);
  }
  const assignments = await selectTestRows(
    "school_clinic_child_assignments",
    `organization_id=eq.${encodeURIComponent(fixture.organization.id)}&child_id=eq.${encodeURIComponent(child.id)}&status=eq.${encodeURIComponent("פעילה")}&select=therapist_id`,
  );
  if (!staff.every((member) => assignments.some((assignment) => assignment.therapist_id === member.id))) {
    throw new Error("The UI-created student is missing one or more assigned team members");
  }
  const settings = await selectTestRows(
    "school_clinic_child_educational_settings",
    `organization_id=eq.${encodeURIComponent(fixture.organization.id)}&child_id=eq.${encodeURIComponent(child.id)}&school_year=eq.${encodeURIComponent(schoolYear)}&select=setting_type`,
  );
  if (settings.length !== 1 || settings[0].setting_type !== "mainstream_personal_eligibility") {
    throw new Error("The UI-created student's TACHI education setting was not saved");
  }
  return child;
}

async function createTachiThroughUi(client, baseUrl, fixture, child, schoolYear, team) {
  await installBrowserSession(client, baseUrl, fixture.otherUser, clinicPath);
  const childPath = `${clinicPath}org/${fixture.organization.id}/children/${child.id}`;
  await client.send("Page.navigate", { url: `${baseUrl}${childPath}` });
  await waitForExpression(
    client,
    `window.location.pathname === ${JSON.stringify(childPath)} && document.querySelector('[data-testid="child-active-track"]')?.innerText.includes("תח״י")`,
    "class teacher TACHI child record",
  );
  await openPlanPanel(client, child.id, "class teacher");
  await waitForExpression(
    client,
    'Boolean(document.querySelector(\'[data-testid="button-new-plan-document"]\'))',
    "class teacher TACHI creation action",
  );
  await clickSelector(client, '[data-testid="button-new-plan-document"]', "create the TACHI document");
  await waitForExpression(
    client,
    'Boolean(document.querySelector(\'[aria-label="חוזקות, תחומי עניין ומוקדי הצלחה במסגרת הרגילה"]\'))',
    "new TACHI form created through the UI",
  );
  await client.evaluate(setValueExpression('.organization-plan-period input', schoolYear));
  await client.evaluate(setValueExpression('[aria-label="שלב התוכנית"]', "גיבוש תחילת שנה"));
  await client.evaluate(setValueExpression('[aria-label="חוזקות, תחומי עניין ומוקדי הצלחה במסגרת הרגילה"]', "אוהב משחקי בנייה, סקרן ומגיב היטב להדגמה חזותית."));
  await client.evaluate(setValueExpression('[aria-label="עמדת התלמיד/ה, רצונותיו/ה וביטוי עצמי"]', "בחר במשחקי בנייה ואמר: אני רוצה לבנות עם חבר."));
  await client.evaluate(setValueExpression('[aria-label="בקשות ההורים ושיתוף המשפחה"]', "ההורים מבקשים לעודד השתתפות עצמאית עם בני גיל ולשמור על תקשורת ברורה."));
  await client.evaluate(setValueExpression('[aria-label="פירוט שעות התמיכה והאופן שבו הן ניתנות (בתוך הכיתה/הגן או מחוצה לה)"]', "תמיכה משולבת בכיתה, בתרגול קצר בקבוצה קטנה ובהיוועצות עם הצוות."));
  await client.evaluate(setValueExpression('[aria-label="האם תועדה זכאות לתמיכת סייעת?"]', "כן"));
  await client.evaluate(setValueExpression('[aria-label="הגדרת תפקיד המשלב/ת (במידה וקיימת זכאות)"]', "לתת רמז חזותי קצר, להמתין ליוזמת התלמיד ולעודד עצמאות לפני סיוע."));
  await selectCheckboxesInGroup(
    client,
    "סוגי התמיכות הניתנות לתלמיד/ה במסגרת הרגילה",
    ["הוראה מותאמת (גננת שילוב / מורה שילוב)", "תמיכת סייע/ת (משלב/ת)"],
  );
  await selectCheckboxesInGroup(client, "אופן ההתערבות", ["טיפול מוכלל בסביבת הלמידה", "היוועצות"]);

  const domains = ["לימודי", "שפתי / תקשורתי", "רגשי / התנהגותי", "חברתי", "מוטורי / חושי", "כישורי חיים והתארגנות"];
  await fillAllLabels(client, "תחום תפקוד", domains);
  await fillAllLabels(client, "מוקדי כוח, חוזקות ומשאבים", domains.map((_, index) => `חוזקה תפקודית ${index + 1}: התמדה, סקרנות ובחירה.`));
  await fillAllLabels(client, "מוקדים לחיזוק ותמיכה נדרשת", domains.map((_, index) => `מוקד לחיזוק ${index + 1}: השתתפות, ארגון והתמדה עם תמיכה מדורגת.`));
  await client.evaluate(`(() => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === "הוספת מטרה שנתית");
    if (!button) throw new Error("Annual TACHI goal add button not found");
    button.click();
  })()`);
  await waitForExpression(client, 'document.querySelectorAll(\'[aria-label="יעד קצר טווח"]\').length === 3', "three short-term objectives in the TACHI editor");
  await fillLabel(client, "תחום המטרה", "חברתי והשתתפות בקבוצת השווים");
  await fillLabel(client, "מטרה שנתית — פעולה נצפית של התלמיד/ה", "יצטרף לפעילות זוגית או קבוצתית, יציע תור וישתף פעולה במשימה קצרה עם בן גיל.");
  await fillLabel(client, "זיקה לתוכנית הלימודים הכיתתית ולדרישות המסגרת", "השתתפות במשימות למידה שיתופיות ובפעילות הכיתתית בהתאם לתוכנית הכיתה.");
  await fillLabel(client, "נקודת מוצא מתועדת", "כיום מצטרף לאחר הזמנה ותיווך של מבוגר, ועדיין זקוק לתמיכה בהמתנה לתור.");
  await fillLabel(client, "תוצאה שנתית ומדד הצלחה ברור", "ישתתף בפעילות קבוצתית ב-4 מתוך 5 הזדמנויות עם תיווך חזותי אחד לכל היותר.");
  await fillLabel(client, "מועד להשגת המטרה", "עד הערכת סוף שנה תשפ״ז");
  await fillLabel(client, "תפקיד האחראי/ת למטרה", "מחנכת / גננת");
  await fillLabel(client, "אחראי/ת מתוך הצוות המשויך", team.classTeacher.id);

  const objectiveTexts = [
    "יבחר משחק משותף ויצטרף אליו לאחר הזמנה אחת של בן גיל.",
    "ימתין לתורו ויעביר פריט לבן גיל במהלך משחק קצר.",
    "ישלים משימה שיתופית קצרה ויציע רעיון או בחירה לבן גיל.",
  ];
  const objectiveIndicators = [
    "ב-4 מתוך 5 הזדמנויות בשבוע, יצטרף למשחק בתוך שתי דקות לאחר הזמנה אחת לכל היותר.",
    "ב-4 מתוך 5 סבבי משחק, ימתין לתור וישתתף בשני חילופי תור לפחות.",
    "ב-4 מתוך 5 משימות קבוצתיות, ישלים את חלקו ויביע בחירה אחת לפחות, עם תזכורת אחת לכל היותר.",
  ];
  await fillAllLabels(client, "יעד קצר טווח", objectiveTexts);
  await fillAllLabels(client, "אמת מידה להצלחה", objectiveIndicators);
  await fillAllLabels(client, "פרק זמן / מועד להשגה", ["עד הערכת ביניים תשפ״ז", "עד חודש מרץ תשפ״ז", "עד הערכת סוף שנה תשפ״ז"]);
  await fillAllLabels(client, "כיצד יתועד וייבדק היעד", ["רישום תדירות הצטרפות במשחק שבועי", "טבלת תצפית על חילופי תור", "תיעוד משימה קבוצתית ורמת התיווך"]);
  await fillAllLabels(client, "אמצעים, התאמות והנגשה", [
    "כרטיס בחירה חזותי והזמנה קצרה.",
    "סימון חזותי לתור והמתנה של חמש שניות.",
    "פירוק המשימה לשלבים ובחירה בין שתי דרכי השתתפות.",
  ]);
  await fillAllLabels(client, "תפקיד האחראי/ת ליעד", ["מחנכת / גננת", "מורת שילוב", "צוות פרא־רפואי / טיפולי"]);
  await fillAllLabels(client, "אחראי/ת מתוך הצוות המשויך", [
    team.classTeacher.id,
    team.classTeacher.id,
    team.inclusionTeacher.id,
    team.occupationalTherapist.id,
  ]);
  await client.evaluate(`(() => {
    const headings = [...document.querySelectorAll("strong")];
    const cards = [1, 2, 3].map((index) => {
      const heading = headings.find((item) => item.textContent?.trim() === "יעד קצר " + index);
      return heading?.closest("section");
    });
    const groupLabel = "סוגי התאמה או שינוי";
    const kinds = ["התאמה", "שינוי", "חלופה"];
    for (let index = 0; index < cards.length; index++) {
      const card = cards[index];
      const fieldset = [...(card?.querySelectorAll("fieldset") ?? [])]
        .find((item) => item.querySelector("legend")?.textContent?.trim() === groupLabel);
      const label = [...(fieldset?.querySelectorAll("label") ?? [])]
        .find((item) => item.textContent?.trim() === kinds[index]);
      const checkbox = label?.querySelector('input[type="checkbox"]');
      if (!checkbox) throw new Error("TACHI objective accommodation type is missing for objective " + (index + 1));
      if (!checkbox.checked) checkbox.click();
    }
  })()`);
  await waitForExpression(
    client,
    'document.querySelectorAll(\'[aria-label="יעד קצר טווח"]\').length === 3 && document.querySelectorAll(\'[aria-label="אמת מידה להצלחה"]\').length === 3',
    "all three measurable objective rows filled",
  );
  await client.evaluate(`(() => {
    const form = document.querySelector('[data-testid="organization-plan-documents"] form');
    const button = [...(form?.querySelectorAll("button") ?? [])]
      .find((item) => item.textContent?.includes("שליחה לבדיקה"));
    if (!button) throw new Error("TACHI submit-for-review action is missing");
    button.click();
  })()`);
  await waitForExpression(
    client,
    'document.querySelector(\'[data-testid="organization-plan-documents"]\')?.innerText.includes("הוגש לבדיקה")',
    "TACHI submitted for institutional approval",
  );

  const documents = await selectTestRows(
    "organization_plan_documents",
    `organization_id=eq.${encodeURIComponent(fixture.organization.id)}&child_id=eq.${encodeURIComponent(child.id)}&document_type=eq.tachi_inclusion_plan&school_year=eq.${encodeURIComponent(schoolYear)}&select=id,status,content,author_id`,
  );
  if (documents.length !== 1 || documents[0].status !== "submitted" || documents[0].author_id !== fixture.otherUser.id) {
    throw new Error("The TACHI plan was not created and submitted through the class-teacher UI");
  }
  const plan = documents[0];
  const goals = plan.content?.repeatSections?.tachi_goals ?? [];
  const objectives = goals[0]?.objectives ?? [];
  if (
    goals.length !== 1
    || objectives.length !== 3
    || objectives.some((item) => !item.values?.objective || !item.values?.success_criteria || !item.values?.timeframe || !item.values?.accommodations)
    || new Set(objectives.map((item) => item.values?.objective)).size !== 3
  ) {
    throw new Error("The submitted TACHI plan does not contain one SMART goal and exactly three completed objectives");
  }
  return plan;
}

async function approvePlanThroughUi(client, baseUrl, fixture, child, plan) {
  await installBrowserSession(client, baseUrl, fixture.managerUser, clinicPath);
  const childPath = `${clinicPath}org/${fixture.organization.id}/children/${child.id}`;
  await client.send("Page.navigate", { url: `${baseUrl}${childPath}` });
  await waitForExpression(
    client,
    `window.location.pathname === ${JSON.stringify(childPath)} && document.querySelector('[data-testid="child-active-track"]')?.innerText.includes("תח״י")`,
    "manager TACHI child record",
  );
  await openPlanPanel(client, child.id, "manager");
  await waitForExpression(client, 'Boolean(document.querySelector(\'[data-testid="button-approve-tachi"]\'))', "institutional approval action");
  await client.evaluate('document.querySelector(\'[data-testid="button-approve-tachi"]\')?.click()');
  await waitForExpression(
    client,
    'document.querySelector(\'[data-testid="tachi-institutional-approval"]\')?.innerText.includes("אושרה מוסדית")',
    "institutionally approved TACHI plan",
  );
  const approved = await selectTestRows(
    "organization_plan_documents",
    `id=eq.${encodeURIComponent(plan.id)}&select=id,status,institutional_approved_by,institutional_approved_at`,
  );
  if (
    approved.length !== 1
    || approved[0].status !== "approved"
    || approved[0].institutional_approved_by !== fixture.managerUser.id
    || !approved[0].institutional_approved_at
  ) {
    throw new Error("The TACHI plan was not approved institutionally through the manager UI");
  }
}

async function verifyAndResyncObjectives(client, baseUrl, fixture, child) {
  const childPath = `${clinicPath}org/${fixture.organization.id}/children/${child.id}`;
  await installBrowserSession(client, baseUrl, fixture.managerUser, clinicPath);
  await client.send("Page.navigate", { url: `${baseUrl}${childPath}` });
  await waitForExpression(client, `window.location.pathname === ${JSON.stringify(childPath)} && Boolean(document.querySelector('[data-testid="button-sync-approved-goals"]'))`, "active-goal sync action");

  const query = `organization_id=eq.${encodeURIComponent(fixture.organization.id)}&child_id=eq.${encodeURIComponent(child.id)}&source_track=eq.tachi&is_active=eq.true&select=id,title,source_track,source_key,source_goal_id,source_objective_id,source_metadata`;
  const initial = await selectTestRows("school_clinic_goals", query);
  if (initial.length !== 3 || new Set(initial.map((row) => row.source_key)).size !== 3) {
    throw new Error(`Expected three unique active TACHI objectives after approval, found ${initial.length}`);
  }
  await client.evaluate('document.querySelector(\'[data-testid="button-sync-approved-goals"]\')?.click()');
  await waitForExpression(
    client,
    'document.body.innerText.includes("מטרות מאושרות") || document.querySelector(\'[data-testid="button-sync-approved-goals"]\')?.textContent?.includes("סנכרון")',
    "repeat active-goal sync completed",
  );
  const synced = await selectTestRows("school_clinic_goals", query);
  if (
    synced.length !== 3
    || new Set(synced.map((row) => row.source_key)).size !== 3
    || synced.some((row) => row.source_track !== "tachi" || !row.source_metadata?.successIndicator)
  ) {
    throw new Error(`Repeated approval sync created duplicates or lost objective metadata: ${synced.length} rows`);
  }
  return synced;
}

async function recordPracticeAndVerify(client, baseUrl, fixture, child, goal) {
  await installBrowserSession(client, baseUrl, fixture.user, clinicPath);
  const childPath = `${clinicPath}org/${fixture.organization.id}/children/${child.id}`;
  await client.send("Page.navigate", { url: `${baseUrl}${childPath}` });
  await waitForExpression(
    client,
    `window.location.pathname === ${JSON.stringify(childPath)} && Boolean(document.querySelector('[data-testid="button-add-session"]'))`,
    "assigned occupational therapist child record",
  );
  await client.evaluate('document.querySelector(\'[data-testid="button-add-session"]\')?.click()');
  const goalCheckbox = `[data-testid="checkbox-session-goal-${goal.id}"]`;
  await waitForExpression(client, `Boolean(document.querySelector(${JSON.stringify(goalCheckbox)}))`, "an injected TACHI objective in session logging");
  await client.evaluate(`document.querySelector(${JSON.stringify(goalCheckbox)})?.click()`);
  const note = `תרגול תח״י בבדיקת מסך ${fixture.runTag}: הצטרף למשחק לאחר הזמנה חזותית.`;
  await client.evaluate(setValueExpression('[data-testid="textarea-session-note"]', note));
  const statusSelector = `[data-testid="select-session-goal-status-${goal.id}"]`;
  await client.evaluate(setValueExpression(statusSelector, "achieved"));
  await client.evaluate('document.querySelector(\'[data-testid="button-save-session"]\')?.click()');
  await waitForExpression(
    client,
    `document.body.innerText.includes(${JSON.stringify(note)}) && !document.querySelector('[data-testid="button-save-session"]')`,
    "linked TACHI practice saved",
  );
  const sessions = await selectTestRows(
    "school_clinic_sessions",
    `organization_id=eq.${encodeURIComponent(fixture.organization.id)}&child_id=eq.${encodeURIComponent(child.id)}&therapist_id=eq.${encodeURIComponent(fixture.user.id)}&select=id,note,form_data`,
  );
  const session = sessions.find((item) => item.note === note);
  const worked = session?.form_data?.worked_goals?.find((item) => item.id === goal.id);
  if (!session || !worked || worked.source_track !== "tachi" || worked.status !== "achieved") {
    throw new Error("The session did not persist its linked TACHI objective and status");
  }

  await client.send("Page.reload");
  await waitForExpression(
    client,
    `window.location.pathname === ${JSON.stringify(childPath)} && Boolean(document.querySelector('[data-testid="tab-tachi-plan"]'))`,
    "child record after refreshing the browser",
  );
  await openPlanPanel(client, child.id, "therapist after refresh");
  await waitForExpression(
    client,
    `document.querySelector('[data-testid="tachi-practice-summary"]')?.innerText.includes(${JSON.stringify(note)})`,
    "the persisted practice summary in the reopened TACHI plan",
  );
  return { note, sessionId: session.id };
}

async function downloadAndVerifyDocx(baseUrl, fixture, child, plan, schoolYear, expectedText) {
  const session = await signInTestUser(fixture.managerUser);
  const response = await fetch(
    `${baseUrl}/api/school-clinic/children/${encodeURIComponent(child.id)}/plan-documents/${encodeURIComponent(plan.id)}/docx`,
    {
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        "X-Organization-Id": fixture.organization.id,
      },
    },
  );
  const bytes = Buffer.from(await response.arrayBuffer());
  const contentType = response.headers.get("content-type") ?? "";
  if (
    response.status !== 200
    || !contentType.includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    || bytes.length < 1_000
  ) {
    throw new Error(`TACHI DOCX export failed: status=${response.status}, type=${contentType}, size=${bytes.length}`);
  }
  const filePath = join(tmpdir(), `stepup-tachi-${randomUUID()}.docx`);
  try {
    await writeFile(filePath, bytes);
    const xml = execFileSync("unzip", ["-p", filePath, "word/document.xml"], { encoding: "utf8" });
    const text = xml
      .replace(/<w:tab[^>]*\/>/g, " ")
      .replace(/<w:br[^>]*\/>/g, " ")
      .replace(/<\/w:p>/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/\s+/g, " ");
    const required = [
      child.name,
      "ג׳3",
      schoolYear,
      "גיבוש תחילת שנה",
      "מוקדי כוח",
      "מוקדים לחיזוק",
      "חוזקה תפקודית 1: התמדה, סקרנות ובחירה.",
      "מוקד לחיזוק 1: השתתפות, ארגון והתמדה עם תמיכה מדורגת.",
      "עמדת התלמיד/ה",
      "בקשות ההורים",
      ...expectedText.objectives,
      ...expectedText.indicators,
      ...expectedText.accommodations,
      "התאמה",
      "שינוי",
      "חלופה",
      "מנהל/ת המסגרת",
      "מחנכת הכיתה",
      "מורת שילוב",
      "הורה / אפוטרופוס",
      "תיאור התפקוד ביחס למטרות",
      "הופק ע״י STEPUP",
    ];
    const missing = required.filter((item) => !text.includes(item));
    if (missing.length) throw new Error(`TACHI DOCX is missing expected content: ${missing.join(" | ")}`);
    return { size: bytes.length, text };
  } finally {
    await rm(filePath, { force: true });
  }
}

async function cleanChildAndVerify(childId, organizationId) {
  if (!childId) return true;
  const encodedChildId = encodeURIComponent(childId);
  const childFilter = `child_id=eq.${encodedChildId}`;
  for (const table of [
    "school_clinic_sessions",
    "school_clinic_goals",
    "organization_plan_documents",
    "school_clinic_child_profiles",
    "school_clinic_child_educational_settings",
    "school_clinic_child_assignments",
  ]) {
    await deleteTestRows(table, childFilter);
  }
  await deleteTestRows("school_clinic_children", `id=eq.${encodedChildId}&organization_id=eq.${encodeURIComponent(organizationId)}`);
  const remaining = await selectTestRows(
    "school_clinic_children",
    `id=eq.${encodedChildId}&organization_id=eq.${encodeURIComponent(organizationId)}&select=id`,
  );
  if (remaining.length) throw new Error("The isolated anonymous TACHI child remained after cleanup");
  for (const table of [
    "school_clinic_sessions",
    "school_clinic_goals",
    "organization_plan_documents",
    "school_clinic_child_profiles",
    "school_clinic_child_educational_settings",
    "school_clinic_child_assignments",
  ]) {
    const rows = await selectTestRows(table, `${childFilter}&select=id`);
    if (rows.length) throw new Error(`Isolated TACHI child data remains in ${table}`);
  }
  return true;
}

async function main() {
  requiredEnv();
  if (!testUrl || !anonKey || !serviceKey || !testProjectRef) {
    throw new Error("The isolated Supabase test project credentials are not configured");
  }
  await recoverInterruptedRuns();

  const fixture = await createManagedBrowserFixture();
  let api;
  let mainVite;
  let clinicVite;
  let mainProxy;
  let clinicProxy;
  let browser;
  let child;
  let scenarioChildName;
  let cleaned = false;
  try {
    const schoolYearStart = new Date().getMonth() + 1 >= 9 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const schoolYear = `${schoolYearStart}-${schoolYearStart + 1}`;
    const childName = `ת.מ בדיקת דפדפן ${fixture.runTag}`;
    scenarioChildName = childName;
    const staff = [
      { ...fixture.otherUser, profession: "מחנכת כיתה" },
      { ...fixture.unassignedUser, profession: "מורה לחינוך מיוחד · מורת שילוב" },
      { ...fixture.user, profession: "ריפוי בעיסוק" },
    ];
    await patchTestRows("profiles", `id=eq.${encodeURIComponent(staff[0].id)}`, { profession: staff[0].profession });
    await patchTestRows("profiles", `id=eq.${encodeURIComponent(staff[1].id)}`, { profession: staff[1].profession });
    await insertTestRow("organization_educational_settings", {
      organization_id: fixture.organization.id,
      enabled_setting_types: ["mainstream_personal_eligibility"],
      updated_by: fixture.managerUser.id,
    });

    const apiPort = await createPort();
    const mainVitePort = await createPort();
    const clinicVitePort = await createPort();
    api = startService("tachi-full-e2e-api", "pnpm", ["--filter", "@workspace/api-server", "run", "dev"], {
      ...process.env,
      PORT: String(apiPort),
      NODE_ENV: "development",
      VITE_SUPABASE_URL: testUrl,
      VITE_SUPABASE_ANON_KEY: anonKey,
      SUPABASE_URL: testUrl,
      SUPABASE_PRODUCTION_URL: testUrl,
      SUPABASE_SERVICE_ROLE_KEY: serviceKey,
      EMAIL_DELIVERY_DISABLED: "1",
      DISABLE_AUTH_BAN_SYNC: "1",
    });
    await waitForHttp(`http://127.0.0.1:${apiPort}/api/healthz`, api, "the isolated-test API server");
    mainVite = startService("tachi-full-e2e-stepup-web", "pnpm", ["--filter", "@workspace/stepup", "run", "dev"], {
      ...process.env,
      PORT: String(mainVitePort),
      BASE_PATH: "/",
      NODE_ENV: "development",
      VITE_SUPABASE_URL: testUrl,
      VITE_SUPABASE_ANON_KEY: anonKey,
    });
    await waitForHttp(`http://127.0.0.1:${mainVitePort}/`, mainVite, "the StepUp professional-profile app");
    clinicVite = startService("tachi-full-e2e-school-clinic-web", "pnpm", ["--filter", "@workspace/stepup-school-clinic", "run", "dev"], {
      ...process.env,
      PORT: String(clinicVitePort),
      BASE_PATH: clinicPath,
      NODE_ENV: "development",
      VITE_SUPABASE_URL: testUrl,
      VITE_SUPABASE_ANON_KEY: anonKey,
    });
    await waitForHttp(`http://127.0.0.1:${clinicVitePort}${clinicPath}`, clinicVite, "the school/clinic management app");
    const safeAiMock = {
      enabled: true,
      respond({ method, pathname }) {
        if (method === "POST" && pathname.endsWith("/ieps/recommend-goals")) {
          return { status: 200, body: { recommendations: [] } };
        }
        return null;
      },
    };
    mainProxy = await startProxy(mainVitePort, apiPort, safeAiMock);
    clinicProxy = await startProxy(clinicVitePort, apiPort, safeAiMock);
    const mainBaseUrl = `http://127.0.0.1:${mainProxy.port}`;
    const clinicBaseUrl = `http://127.0.0.1:${clinicProxy.port}`;

    browser = await launchChromium();
    await browser.client.send("Page.enable");
    await browser.client.send("Runtime.enable");
    await browser.client.send("Network.enable");
    const networkDiagnostics = [];
    browser.client.on("Network.responseReceived", (event) => {
      if (!event.response?.url?.includes("/professional-profile")) return;
      const record = {
        url: event.response.url,
        status: event.response.status,
        requestId: event.requestId,
      };
      networkDiagnostics.push(record);
      if (event.response.status >= 400) {
        browser.client.send("Network.getResponseBody", { requestId: event.requestId })
          .then((result) => { record.errorBody = result.body; })
          .catch(() => undefined);
      }
    });
    browser.client.on("Network.loadingFailed", (event) => {
      if (event.requestId) networkDiagnostics.push({ requestId: event.requestId, failure: event.errorText });
    });

    child = await createChildThroughUi(
      browser.client,
      clinicBaseUrl,
      fixture,
      staff,
      schoolYear,
      childName,
    );

    const profileChecks = [
      {
        account: fixture.otherUser,
        profession: "מחנכת כיתה",
        marker: `מחנכת כיתה ${fixture.runTag}`,
        label: "class teacher",
      },
      {
        account: fixture.unassignedUser,
        profession: "מורה לחינוך מיוחד · מורת שילוב",
        marker: `מורת שילוב ${fixture.runTag}`,
        label: "inclusion teacher",
      },
      {
        account: fixture.user,
        profession: "ריפוי בעיסוק",
        marker: `ריפוי בעיסוק ${fixture.runTag}`,
        label: "occupational therapist",
      },
    ];
    for (const profile of profileChecks) {
      await saveProfessionalProfile(browser.client, profile, child.id, fixture.organization.id, mainBaseUrl, networkDiagnostics);
    }

    const team = {
      classTeacher: fixture.otherUser,
      inclusionTeacher: fixture.unassignedUser,
      occupationalTherapist: fixture.user,
    };
    const plan = await createTachiThroughUi(
      browser.client,
      clinicBaseUrl,
      fixture,
      child,
      schoolYear,
      team,
    );
    await approvePlanThroughUi(browser.client, clinicBaseUrl, fixture, child, plan);
    const activeObjectives = await verifyAndResyncObjectives(browser.client, clinicBaseUrl, fixture, child);
    const planObjectives = plan.content.repeatSections.tachi_goals[0].objectives.map((item) => item.values);
    const expectedObjectiveTexts = planObjectives.map((item) => item.objective);
    if (!expectedObjectiveTexts.every((text) => activeObjectives.some((goal) => goal.title === text))) {
      throw new Error("Not all three saved TACHI objectives appeared in the active-goal pool");
    }
    const practice = await recordPracticeAndVerify(
      browser.client,
      clinicBaseUrl,
      fixture,
      child,
      activeObjectives[0],
    );
    const docx = await downloadAndVerifyDocx(
      clinicBaseUrl,
      fixture,
      child,
      plan,
      schoolYear,
      {
        objectives: expectedObjectiveTexts,
        indicators: planObjectives.map((item) => item.success_criteria),
        accommodations: planObjectives.map((item) => item.accommodations),
      },
    );

    await browser.close();
    browser = undefined;
    await Promise.allSettled([mainProxy.close(), clinicProxy.close()]);
    mainProxy = undefined;
    clinicProxy = undefined;
    await Promise.allSettled([stopService(api), stopService(mainVite), stopService(clinicVite)]);
    api = mainVite = clinicVite = undefined;

    await cleanChildAndVerify(child.id, fixture.organization.id);
    await deleteTestRows("organization_educational_settings", `organization_id=eq.${encodeURIComponent(fixture.organization.id)}`);
    await cleanupManagedBrowserFixture(fixture);
    cleaned = true;
    console.log(JSON.stringify({
      full_live_tachi_e2e_status: "PASS",
      multi_discipline_team_and_details_added_first_ok: true,
      tachi_created_via_ui_for_grade_3_or_4_anonymous_child_ok: true,
      all_3_objectives_injected_and_daily_log_persisted_ok: true,
      tachi_docx_export_verified_ok: true,
      test_data_cleaned_up_ok: cleaned,
      issues_found: [],
      evidence: {
        grade: child.class_name,
        age: child.age,
        school_year: schoolYear,
        team_profiles_saved: profileChecks.map((profile) => profile.label),
        objective_count_in_pool: activeObjectives.length,
        duplicate_free_after_resync: true,
        practice_session_persisted_after_refresh: true,
        docx_bytes: docx.size,
      },
    }));
  } finally {
    await browser?.close().catch(() => undefined);
    await Promise.allSettled([mainProxy?.close(), clinicProxy?.close()]);
    await Promise.allSettled([stopService(api), stopService(mainVite), stopService(clinicVite)]);
    if (!cleaned) {
      let cleanupError;
      const children = child?.id
        ? [child]
        : scenarioChildName
          ? await selectTestRows(
            "school_clinic_children",
            `organization_id=eq.${encodeURIComponent(fixture.organization.id)}&name=eq.${encodeURIComponent(scenarioChildName)}&select=id`,
          ).catch((error) => {
            cleanupError ??= error;
            return [];
          })
          : [];
      for (const candidate of children) {
        await cleanChildAndVerify(candidate.id, fixture.organization.id).catch((error) => {
          cleanupError ??= error;
        });
      }
      if (fixture.organization?.id) {
        await deleteTestRows("organization_educational_settings", `organization_id=eq.${encodeURIComponent(fixture.organization.id)}`).catch((error) => {
          cleanupError ??= error;
        });
      }
      await cleanupManagedBrowserFixture(fixture).catch((error) => {
        cleanupError ??= error;
      });
      if (cleanupError) throw new Error(`Isolated test data cleanup failed: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`);
    }
  }
}

main().catch((error) => {
  console.error(`[tachi-full-ui-e2e] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
