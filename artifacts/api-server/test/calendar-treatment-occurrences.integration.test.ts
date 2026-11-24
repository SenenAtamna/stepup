import { afterAll, beforeAll, describe, expect, it } from "vitest";

// This suite must never run against the app's configured live project. It is
// enabled only by the dedicated disposable Supabase test-project variables.
const TEST_URL = process.env.SUPABASE_TEST_URL ?? "";
const TEST_ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const TEST_SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const APP_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const RUN_TAG = `calendar_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const hasTestConfiguration = Boolean(
  TEST_URL && TEST_ANON_KEY && TEST_SERVICE_KEY && TEST_PROJECT_REF && APP_URL,
);

interface TestUser {
  id: string;
  email: string;
  token: string;
}

function headersForService() {
  return {
    apikey: TEST_SERVICE_KEY,
    Authorization: `Bearer ${TEST_SERVICE_KEY}`,
    "Content-Type": "application/json",
  };
}

function headersForUser(token: string) {
  return {
    apikey: TEST_ANON_KEY,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

async function createUser(suffix: string): Promise<TestUser> {
  const email = `${RUN_TAG}_${suffix}@stepupapp.co`;
  const password = `Pw_${RUN_TAG.slice(-10)}_${suffix}!`;
  const createdResponse = await fetch(`${TEST_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: headersForService(),
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!createdResponse.ok) {
    throw new Error(`Could not create isolated calendar test user (${createdResponse.status})`);
  }
  const created = await createdResponse.json();
  const signInResponse = await fetch(`${TEST_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: TEST_ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
  if (!signInResponse.ok) {
    if (created.id) await deleteUser(created.id);
    throw new Error(`Could not authenticate isolated calendar test user (${signInResponse.status})`);
  }
  const signedIn = await signInResponse.json();
  if (!created.id || !signedIn.access_token) {
    throw new Error("Isolated calendar test user did not receive an ID and access token");
  }
  return { id: created.id, email, token: signedIn.access_token };
}

async function deleteUser(userId: string): Promise<void> {
  await fetch(`${TEST_URL}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: headersForService(),
  }).catch(() => undefined);
}

async function callRpc(token: string, name: string, args: Record<string, unknown>) {
  return fetch(`${TEST_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: headersForUser(token),
    body: JSON.stringify(args),
  });
}

const describeIf = hasTestConfiguration ? describe : describe.skip;

describeIf("calendar treatment occurrence database safeguards", () => {
  let therapist: TestUser | undefined;
  let otherTherapist: TestUser | undefined;
  let therapistChildId: string | undefined;
  let otherChildId: string | undefined;
  let occurrenceId: string | undefined;
  let otherOccurrenceId: string | undefined;
  let sessionId: string | undefined;

  beforeAll(async () => {
    const testRef = new URL(TEST_URL).hostname.split(".")[0];
    const appHost = APP_URL ? new URL(APP_URL).hostname : "";
    if (testRef !== TEST_PROJECT_REF || new URL(TEST_URL).hostname === appHost) {
      throw new Error("Calendar integration tests require a distinct designated Supabase test project");
    }

    therapist = await createUser("owner");
    otherTherapist = await createUser("other");
    therapistChildId = crypto.randomUUID();
    otherChildId = crypto.randomUUID();
    for (const [childId, ownerId, name] of [
      [therapistChildId, therapist.id, "ילד בדיקת יומן"],
      [otherChildId, otherTherapist.id, "ילד בדיקת הרשאות"],
    ]) {
      const response = await fetch(`${TEST_URL}/rest/v1/children`, {
        method: "POST",
        headers: { ...headersForService(), Prefer: "return=minimal" },
        body: JSON.stringify({
          id: childId,
          therapist_id: ownerId,
          name: `${name} ${RUN_TAG}`,
          gender: "זכר",
          age: 7,
          diagnosis: "נתון בדיקה זמני",
          schedule: [],
        }),
      });
      if (!response.ok) {
        throw new Error(`Could not seed an isolated calendar test patient (${response.status})`);
      }
    }
  });

  afterAll(async () => {
    if (therapist) await deleteUser(therapist.id);
    if (otherTherapist) await deleteUser(otherTherapist.id);
  });

  it("enforces owner access, explicit same-child linking, one note per occurrence, and separate attendance", async () => {
    if (!therapist || !otherTherapist || !therapistChildId || !otherChildId) {
      throw new Error("Calendar test fixtures were not initialized");
    }
    const occurrenceDate = "2026-10-19";
    const firstOccurrence = await fetch(`${TEST_URL}/rest/v1/calendar_treatment_occurrences`, {
      method: "POST",
      headers: { ...headersForUser(therapist.token), Prefer: "return=representation" },
      body: JSON.stringify({
        therapist_id: therapist.id,
        child_id: therapistChildId,
        schedule_slot_id: crypto.randomUUID(),
        occurrence_date: occurrenceDate,
        start_time: "09:00",
        end_time: "09:45",
      }),
    });
    expect(firstOccurrence.ok).toBe(true);
    const firstRows = await firstOccurrence.json();
    occurrenceId = firstRows[0]?.id;
    expect(occurrenceId).toBeTruthy();

    const secondOccurrence = await fetch(`${TEST_URL}/rest/v1/calendar_treatment_occurrences`, {
      method: "POST",
      headers: { ...headersForUser(otherTherapist.token), Prefer: "return=representation" },
      body: JSON.stringify({
        therapist_id: otherTherapist.id,
        child_id: otherChildId,
        schedule_slot_id: crypto.randomUUID(),
        occurrence_date: occurrenceDate,
        start_time: "09:00",
        end_time: "09:45",
      }),
    });
    expect(secondOccurrence.ok).toBe(true);
    otherOccurrenceId = (await secondOccurrence.json())[0]?.id;

    const hiddenFromOtherTherapist = await fetch(
      `${TEST_URL}/rest/v1/calendar_treatment_occurrences?id=eq.${occurrenceId}&select=id`,
      { headers: headersForUser(otherTherapist.token) },
    );
    expect(hiddenFromOtherTherapist.ok).toBe(true);
    expect(await hiddenFromOtherTherapist.json()).toEqual([]);

    const deniedStatusChange = await callRpc(otherTherapist.token, "set_calendar_treatment_attendance", {
      p_occurrence_id: occurrenceId,
      p_attendance_status: "cancelled",
    });
    expect(deniedStatusChange.ok).toBe(false);

    const seedSessionId = crypto.randomUUID();
    const seededSession = await fetch(`${TEST_URL}/rest/v1/sessions`, {
      method: "POST",
      headers: { ...headersForService(), Prefer: "return=minimal" },
      body: JSON.stringify({
        id: seedSessionId,
        child_id: therapistChildId,
        date: `${occurrenceDate}T09:00:00+03:00`,
        observations: `תיעוד בדיקה זמני ${RUN_TAG}`,
        is_locked: false,
      }),
    });
    expect(seededSession.ok).toBe(true);
    sessionId = seedSessionId;

    const linkResponse = await callRpc(therapist.token, "link_calendar_treatment_session", {
      p_occurrence_id: occurrenceId,
      p_session_id: sessionId,
    });
    expect(linkResponse.ok).toBe(true);

    const linkedAttendance = await fetch(
      `${TEST_URL}/rest/v1/calendar_treatment_occurrences?id=eq.${occurrenceId}&select=attendance_status`,
      { headers: headersForUser(therapist.token) },
    );
    expect((await linkedAttendance.json())[0]?.attendance_status).toBe("held");

    for (const status of ["cancelled", "no_show"]) {
      const conflict = await callRpc(therapist.token, "set_calendar_treatment_attendance", {
        p_occurrence_id: occurrenceId,
        p_attendance_status: status,
      });
      expect(conflict.ok).toBe(false);
    }

    const crossChildLink = await callRpc(otherTherapist.token, "link_calendar_treatment_session", {
      p_occurrence_id: otherOccurrenceId,
      p_session_id: sessionId,
    });
    expect(crossChildLink.ok).toBe(false);

    const unlinkResponse = await callRpc(therapist.token, "unlink_calendar_treatment_session", {
      p_occurrence_id: occurrenceId,
    });
    expect(unlinkResponse.ok).toBe(true);

    const concurrentSessions = await Promise.all(
      [crypto.randomUUID(), crypto.randomUUID()].map((id) =>
        fetch(`${TEST_URL}/rest/v1/sessions`, {
          method: "POST",
          headers: { ...headersForService(), Prefer: "return=minimal" },
          body: JSON.stringify({
            id,
            child_id: therapistChildId,
            date: `${occurrenceDate}T09:00:00+03:00`,
            observations: `תיעוד בדיקה מקביל ${RUN_TAG}`,
            is_locked: false,
            calendar_occurrence_id: occurrenceId,
          }),
        }),
      ),
    );
    const createdCount = concurrentSessions.filter((response) => response.ok).length;
    expect(createdCount).toBe(1);
    expect(concurrentSessions.filter((response) => response.status === 409)).toHaveLength(1);

    const finalConflict = await callRpc(therapist.token, "set_calendar_treatment_attendance", {
      p_occurrence_id: occurrenceId,
      p_attendance_status: "cancelled",
    });
    expect(finalConflict.ok).toBe(false);

    const deleteSessionResponse = await fetch(
      `${TEST_URL}/rest/v1/sessions?calendar_occurrence_id=eq.${occurrenceId}`,
      { method: "DELETE", headers: headersForService() },
    );
    expect(deleteSessionResponse.ok).toBe(true);
    sessionId = undefined;

    const preservedAttendance = await fetch(
      `${TEST_URL}/rest/v1/calendar_treatment_occurrences?id=eq.${occurrenceId}&select=attendance_status`,
      { headers: headersForUser(therapist.token) },
    );
    expect((await preservedAttendance.json())[0]?.attendance_status).toBe("held");
  });

  it("links saved notes to one-off meetings without deleting the other record", async () => {
    if (!therapist || !therapistChildId) {
      throw new Error("Calendar test fixtures were not initialized");
    }
    const metadata = (childId: string, note = "") =>
      `__STEPUP_CALENDAR_EVENT_V1__:${JSON.stringify({
        durationMinutes: 45,
        eventMode: "meeting",
        eventCategory: null,
        childId,
        childType: "private",
        organizationId: null,
        participants: [],
        note,
      })}`;
    const createMeeting = async () => {
      const response = await fetch(`${TEST_URL}/rest/v1/calendar_events`, {
        method: "POST",
        headers: { ...headersForUser(therapist!.token), Prefer: "return=representation" },
        body: JSON.stringify({
          therapist_id: therapist!.id,
          title: `פגישת בדיקה ${RUN_TAG}`,
          type: "family",
          date: "2026-10-19T09:00:00+03:00",
          description: metadata(therapistChildId!),
        }),
      });
      expect(response.ok).toBe(true);
      return (await response.json())[0].id as string;
    };
    const createLinkedSession = async (eventId: string) => {
      const response = await fetch(`${TEST_URL}/rest/v1/sessions`, {
        method: "POST",
        headers: { ...headersForUser(therapist!.token), Prefer: "return=representation" },
        body: JSON.stringify({
          child_id: therapistChildId,
          therapist_id: therapist!.id,
          date: "2026-10-19T09:00:00+03:00",
          observations: `תיעוד ${RUN_TAG}`,
          is_locked: false,
          calendar_event_id: eventId,
        }),
      });
      expect(response.ok).toBe(true);
      return (await response.json())[0].id as string;
    };

    const meetingKept = await createMeeting();
    const sessionDeletedId = await createLinkedSession(meetingKept);
    const independentMeetingEdit = await fetch(
      `${TEST_URL}/rest/v1/calendar_events?id=eq.${meetingKept}`,
      {
        method: "PATCH",
        headers: { ...headersForUser(therapist.token), Prefer: "return=representation" },
        body: JSON.stringify({
          title: `פגישת בדיקה מעודכנת ${RUN_TAG}`,
          date: "2026-10-19T10:00:00+03:00",
          description: metadata(therapistChildId, "הערת אירוע מעודכנת"),
        }),
      },
    );
    expect(independentMeetingEdit.ok).toBe(true);
    const reassignmentAttempt = await fetch(
      `${TEST_URL}/rest/v1/calendar_events?id=eq.${meetingKept}`,
      {
        method: "PATCH",
        headers: { ...headersForUser(therapist.token), Prefer: "return=representation" },
        body: JSON.stringify({ description: metadata(otherChildId) }),
      },
    );
    expect(reassignmentAttempt.ok).toBe(false);
    const linkedSessionAfterEdit = await fetch(
      `${TEST_URL}/rest/v1/sessions?id=eq.${sessionDeletedId}&select=id,calendar_event_id,observations`,
      { headers: headersForUser(therapist.token) },
    );
    const linkedSessionRows = await linkedSessionAfterEdit.json();
    expect(linkedSessionRows).toEqual([{
      id: sessionDeletedId,
      calendar_event_id: meetingKept,
      observations: `תיעוד ${RUN_TAG}`,
    }]);
    const deleteSession = await fetch(
      `${TEST_URL}/rest/v1/sessions?id=eq.${sessionDeletedId}`,
      { method: "DELETE", headers: headersForUser(therapist.token) },
    );
    expect(deleteSession.ok).toBe(true);
    const meetingAfterSessionDelete = await fetch(
      `${TEST_URL}/rest/v1/calendar_events?id=eq.${meetingKept}&select=id`,
      { headers: headersForUser(therapist.token) },
    );
    expect((await meetingAfterSessionDelete.json())[0]?.id).toBe(meetingKept);

    const meetingDeleted = await createMeeting();
    const survivingSessionId = await createLinkedSession(meetingDeleted);
    const deleteMeeting = await fetch(
      `${TEST_URL}/rest/v1/calendar_events?id=eq.${meetingDeleted}`,
      { method: "DELETE", headers: headersForUser(therapist.token) },
    );
    expect(deleteMeeting.ok).toBe(true);
    const survivingSession = await fetch(
      `${TEST_URL}/rest/v1/sessions?id=eq.${survivingSessionId}&select=id,calendar_event_id`,
      { headers: headersForUser(therapist.token) },
    );
    const survivingRows = await survivingSession.json();
    expect(survivingRows).toEqual([{ id: survivingSessionId, calendar_event_id: null }]);
  });
});
