import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { removeOrganizationStorageFiles } from "../src/lib/organization-storage-cleanup";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const hasSupabaseEnv = Boolean(SUPABASE_URL && SERVICE_ROLE_KEY);
const RUN_TAG = `organization_storage_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const BUCKET = "school-clinic-documents";
const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const LIST_PAGE_SIZE = 1000;

const describeIfConfigured = hasSupabaseEnv ? describe : describe.skip;

describeIfConfigured("organization storage cleanup against Supabase Storage", () => {
  let admin: SupabaseClient;
  const organizationIds: string[] = [];
  const uploadedPathsByOrganization = new Map<string, string[]>();
  let targetOrganizationId = "";
  let neighboringOrganizationId = "";

  async function createOrganization(label: string): Promise<string> {
    const { data, error } = await admin
      .from("organizations")
      .insert({
        name: `${label} ${RUN_TAG}`,
        type: "clinic",
        join_code: `${label.slice(0, 3).toUpperCase()}${RUN_TAG.replace(/\D/g, "").slice(-8)}`,
      })
      .select("id")
      .single();
    if (error) throw new Error(`Failed to create disposable organization: ${error.message}`);
    if (!data?.id) throw new Error("Disposable organization was created without an id");

    const id = String(data.id);
    organizationIds.push(id);
    uploadedPathsByOrganization.set(id, []);
    return id;
  }

  async function uploadFixtureFile(organizationId: string, path: string): Promise<void> {
    uploadedPathsByOrganization.get(organizationId)?.push(path);
    const { error } = await admin.storage.from(BUCKET).upload(
      path,
      new Uint8Array([83, 116, 101, 112, 85, 112]),
      { contentType: DOCX_MIME_TYPE, upsert: false },
    );
    if (error) throw new Error(`Failed to upload disposable storage fixture: ${error.message}`);
  }

  async function listOrganizationFiles(organizationId: string): Promise<string[]> {
    const bucket = admin.storage.from(BUCKET);
    const paths: string[] = [];

    async function listFolder(folder: string): Promise<void> {
      for (let offset = 0; ; offset += LIST_PAGE_SIZE) {
        const { data, error } = await bucket.list(folder, {
          limit: LIST_PAGE_SIZE,
          offset,
          sortBy: { column: "name", order: "asc" },
        });
        if (error) throw new Error(`Failed to inspect disposable storage fixture: ${error.message}`);
        if (!Array.isArray(data)) throw new Error("Storage returned an invalid listing");

        for (const entry of data) {
          if (entry.id === null) {
            await listFolder(`${folder}/${entry.name}`);
          } else {
            paths.push(`${folder}/${entry.name}`);
          }
        }

        if (data.length < LIST_PAGE_SIZE) return;
      }
    }

    await listFolder(organizationId);
    return paths.sort();
  }

  beforeAll(async () => {
    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    targetOrganizationId = await createOrganization("target-storage");
    neighboringOrganizationId = await createOrganization("neighbor-storage");

    await uploadFixtureFile(
      targetOrganizationId,
      `${targetOrganizationId}/children/child-a/reports/nested/plan.docx`,
    );
    await uploadFixtureFile(
      targetOrganizationId,
      `${targetOrganizationId}/unreferenced/older-export/orphan.docx`,
    );
    await uploadFixtureFile(
      targetOrganizationId,
      `${targetOrganizationId}/unreferenced/loose-file.docx`,
    );
    await uploadFixtureFile(
      neighboringOrganizationId,
      `${neighboringOrganizationId}/children/child-b/reports/keep.docx`,
    );

    expect(await listOrganizationFiles(targetOrganizationId)).toEqual(
      [...(uploadedPathsByOrganization.get(targetOrganizationId) ?? [])].sort(),
    );
    expect(await listOrganizationFiles(neighboringOrganizationId)).toEqual(
      [...(uploadedPathsByOrganization.get(neighboringOrganizationId) ?? [])].sort(),
    );
  }, 120_000);

  afterAll(async () => {
    let cleanupError: unknown;
    const attempt = async (cleanup: () => Promise<void>) => {
      try {
        await cleanup();
      } catch (error) {
        cleanupError ??= error;
      }
    };

    if (admin) {
      for (const organizationId of organizationIds) {
        const paths = uploadedPathsByOrganization.get(organizationId) ?? [];
        if (paths.length > 0) {
          await attempt(async () => {
            const { error } = await admin.storage.from(BUCKET).remove(paths);
            if (error) throw new Error(`Failed to remove disposable storage files: ${error.message}`);
          });
        }
        await attempt(async () => {
          const { error } = await admin.from("organizations").delete().eq("id", organizationId);
          if (error) throw new Error(`Failed to remove disposable organization: ${error.message}`);
        });
      }
    }

    if (cleanupError) throw cleanupError;
  }, 120_000);

  it("cleans only this organization's nested and unreferenced files, then succeeds on retry after a partial delete", async () => {
    if (!targetOrganizationId || !neighboringOrganizationId) {
      throw new Error("Storage cleanup fixtures were not initialized");
    }

    const targetPaths = uploadedPathsByOrganization.get(targetOrganizationId) ?? [];
    const neighborPaths = uploadedPathsByOrganization.get(neighboringOrganizationId) ?? [];
    let injectedPartialFailure = false;
    const partialFailureAdmin = new Proxy(admin, {
      get(target, property) {
        if (property !== "storage") return Reflect.get(target, property, target);

        const storage = target.storage;
        return new Proxy(storage, {
          get(storageTarget, storageProperty) {
            if (storageProperty !== "from") {
              const value = Reflect.get(storageTarget, storageProperty, storageTarget);
              return typeof value === "function" ? value.bind(storageTarget) : value;
            }

            return (bucketName: string) => {
              const bucket = storageTarget.from(bucketName);
              return new Proxy(bucket, {
                get(bucketTarget, bucketProperty) {
                  if (bucketProperty !== "remove") {
                    const value = Reflect.get(bucketTarget, bucketProperty, bucketTarget);
                    return typeof value === "function" ? value.bind(bucketTarget) : value;
                  }

                  return async (paths: string[]) => {
                    if (injectedPartialFailure) return bucketTarget.remove(paths);
                    injectedPartialFailure = true;

                    const partialResult = await bucketTarget.remove(paths.slice(0, 1));
                    if (partialResult.error) return partialResult;
                    return {
                      data: null,
                      error: { message: "simulated interruption after partial storage deletion" },
                    };
                  };
                },
              });
            };
          },
        });
      },
    });

    expect(targetPaths).toHaveLength(3);
    expect(neighborPaths).toHaveLength(1);
    await expect(
      removeOrganizationStorageFiles(partialFailureAdmin, targetOrganizationId),
    ).rejects.toThrow("simulated interruption after partial storage deletion");
    expect(injectedPartialFailure).toBe(true);
    expect(await listOrganizationFiles(targetOrganizationId)).toHaveLength(2);
    expect(await listOrganizationFiles(neighboringOrganizationId)).toEqual([...neighborPaths].sort());

    await removeOrganizationStorageFiles(admin, targetOrganizationId);

    expect(await listOrganizationFiles(targetOrganizationId)).toEqual([]);
    expect(await listOrganizationFiles(neighboringOrganizationId)).toEqual([...neighborPaths].sort());
  }, 120_000);
});
