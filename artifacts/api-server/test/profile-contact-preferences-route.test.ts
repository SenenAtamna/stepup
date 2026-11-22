import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, profileUpdate } = vi.hoisted(() => ({
  createClient: vi.fn(),
  profileUpdate: vi.fn(),
}));

let savedProfile: Record<string, unknown>;
let consentEventSequence = 0;

vi.mock("@supabase/supabase-js", () => ({
  createClient,
}));

import profileRouter from "../src/routes/profile";

let server: Server | undefined;
let url = "";

async function startProfileRoute() {
  const caller = {
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: "therapist-user-id" } }, error: null })),
    },
  };
  const admin = {
    from(table: string) {
      if (table !== "profiles") throw new Error(`unexpected table ${table}`);
      return {
        update: profileUpdate,
      };
    },
  };
  createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : caller,
  );
  profileUpdate.mockImplementation((values: Record<string, unknown>) => {
    const previousConsent = savedProfile.service_updates_consent;
    const nextProfile = { ...savedProfile, ...values };
    if (
      Object.prototype.hasOwnProperty.call(values, "service_updates_consent") &&
      values.service_updates_consent !== previousConsent
    ) {
      const eventTimestamp = new Date(Date.now() + ++consentEventSequence * 1000).toISOString();
      if (values.service_updates_consent === true) {
        nextProfile.service_updates_consent_at = eventTimestamp;
      } else {
        nextProfile.service_updates_consent_withdrawn_at = eventTimestamp;
      }
    }
    savedProfile = nextProfile;
    const query = {
      eq: vi.fn(() => query),
      select: vi.fn(() => query),
      maybeSingle: vi.fn(async () => ({
        data: { id: "therapist-user-id", ...savedProfile },
        error: null,
      })),
    };
    return query;
  });

  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  const app = express();
  app.use(express.json());
  app.use(profileRouter);
  server = app.listen(0);
  await new Promise<void>((resolve) => server?.once("listening", resolve));
  const address = server?.address();
  if (!address || typeof address === "string") throw new Error("test server did not expose a port");
  url = `http://127.0.0.1:${address.port}/profile`;
}

const baseProfile = {
  full_name: "נועה כהן",
  id_number: "",
  birth_date: "",
  profession: "פיזיותרפיה",
  license_number: "",
  institution: "",
};

async function updateProfile(extra: Record<string, unknown>) {
  return fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer therapist-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...baseProfile, ...extra }),
  });
}

async function stopServer() {
  if (!server) return;
  await new Promise<void>((resolve, reject) => {
    server!.close((error) => (error ? reject(error) : resolve()));
  });
  server = undefined;
}

describe("POST /profile contact preferences", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    consentEventSequence = 0;
    savedProfile = {
      service_updates_consent: false,
      service_updates_consent_at: null,
      service_updates_consent_withdrawn_at: null,
    };
  });

  afterEach(async () => {
    await stopServer();
  });

  it("saves a normalized phone and server-timestamped opt-in", async () => {
    await startProfileRoute();
    const response = await updateProfile({
      phone: "050 123-4567",
      service_updates_consent: true,
    });

    expect(response.status).toBe(200);
    const update = profileUpdate.mock.calls[0][0];
    expect(update).toMatchObject({
      phone: "0501234567",
      service_updates_consent: true,
    });
    expect(update).not.toHaveProperty("service_updates_consent_at");
    expect(Date.parse(String(savedProfile.service_updates_consent_at))).not.toBeNaN();
    expect((await response.json()).profile).toMatchObject({
      phone: "0501234567",
      service_updates_consent: true,
    });
  });

  it("allows a kindergarten therapist profile to save without touching email-marketing preferences", async () => {
    await startProfileRoute();
    const response = await updateProfile({
      profession: "גננת",
      phone: "0501234567",
      service_updates_consent: false,
    });

    expect(response.status).toBe(200);
    expect(profileUpdate.mock.calls[0][0]).toMatchObject({
      profession: "גננת",
      phone: "0501234567",
      service_updates_consent: false,
    });
    expect((await response.json()).profile).toMatchObject({ profession: "גננת" });
  });

  it("stores a phone without consent and supports withdrawing previous consent", async () => {
    await startProfileRoute();

    const phoneOnly = await updateProfile({
      phone: "0501234567",
      service_updates_consent: false,
    });
    expect(phoneOnly.status).toBe(200);
    expect(profileUpdate.mock.calls[0][0]).toMatchObject({
      phone: "0501234567",
      service_updates_consent: false,
    });
    expect(savedProfile.service_updates_consent_withdrawn_at).toBeNull();

    const revoke = await updateProfile({
      phone: "0501234567",
      service_updates_consent: false,
    });
    expect(revoke.status).toBe(200);
    expect(profileUpdate.mock.calls[1][0]).toMatchObject({
      service_updates_consent: false,
    });
    expect(savedProfile.service_updates_consent_withdrawn_at).toBeNull();
  });

  it("records grant, withdrawal, then a new grant without erasing the withdrawal time", async () => {
    await startProfileRoute();

    await updateProfile({ service_updates_consent: true });
    const firstGrantAt = savedProfile.service_updates_consent_at;
    expect(Date.parse(String(firstGrantAt))).not.toBeNaN();
    expect(savedProfile.service_updates_consent_withdrawn_at).toBeNull();

    await updateProfile({ service_updates_consent: false });
    const withdrawnAt = savedProfile.service_updates_consent_withdrawn_at;
    expect(Date.parse(String(withdrawnAt))).not.toBeNaN();
    expect(savedProfile.service_updates_consent_at).toBe(firstGrantAt);

    await updateProfile({ service_updates_consent: true });
    expect(savedProfile.service_updates_consent).toBe(true);
    expect(Date.parse(String(savedProfile.service_updates_consent_at))).not.toBeNaN();
    expect(savedProfile.service_updates_consent_at).not.toBe(firstGrantAt);
    expect(savedProfile.service_updates_consent_withdrawn_at).toBe(withdrawnAt);
    expect(profileUpdate.mock.calls.map(([values]) => values.service_updates_consent)).toEqual([
      true,
      false,
      true,
    ]);
    expect(profileUpdate.mock.calls.every(([values]) =>
      !Object.prototype.hasOwnProperty.call(values, "service_updates_consent_at") &&
      !Object.prototype.hasOwnProperty.call(values, "service_updates_consent_withdrawn_at")
    )).toBe(true);
  });

  it("does not allow therapists to supply consent event timestamps", async () => {
    await startProfileRoute();
    const response = await updateProfile({
      service_updates_consent: true,
      service_updates_consent_at: "2000-01-01T00:00:00.000Z",
    });

    expect(response.status).toBe(400);
    expect(profileUpdate).not.toHaveBeenCalled();
  });

  it("rejects invalid phone numbers before persistence", async () => {
    await startProfileRoute();
    const response = await updateProfile({
      phone: "not-a-phone",
      service_updates_consent: true,
    });

    expect(response.status).toBe(400);
    expect(profileUpdate).not.toHaveBeenCalled();
  });
});
