import type { SupabaseClient } from "@supabase/supabase-js";

const ORGANIZATION_DOCUMENT_BUCKET = "school-clinic-documents";
const STORAGE_LIST_PAGE_SIZE = 1000;
const STORAGE_REMOVE_BATCH_SIZE = 100;

type StorageEntry = {
  name?: unknown;
  id?: string | null;
};

function isOrganizationStoragePath(organizationId: string, candidate: unknown): candidate is string {
  if (typeof candidate !== "string") return false;
  const prefix = `${organizationId}/`;
  if (!candidate.startsWith(prefix)) return false;
  const segments = candidate.slice(prefix.length).split("/");
  return segments.length > 0 && segments.every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

async function listOrganizationStoragePaths(
  storageBucket: ReturnType<SupabaseClient["storage"]["from"]>,
  organizationId: string,
  folder: string,
  paths: Set<string>,
): Promise<void> {
  for (let offset = 0; ; offset += STORAGE_LIST_PAGE_SIZE) {
    const { data, error } = await storageBucket.list(folder, {
      limit: STORAGE_LIST_PAGE_SIZE,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`Organization storage listing failed: ${error.message}`);
    if (!Array.isArray(data)) {
      throw new Error("Organization storage listing returned an invalid response");
    }

    for (const entry of data as StorageEntry[]) {
      if (typeof entry.name !== "string") continue;
      const path = `${folder}/${entry.name}`;
      if (!isOrganizationStoragePath(organizationId, path)) continue;
      if (entry.id === null) {
        await listOrganizationStoragePaths(storageBucket, organizationId, path, paths);
      } else {
        paths.add(path);
      }
    }

    if (data.length < STORAGE_LIST_PAGE_SIZE) return;
  }
}

/**
 * Remove all generated clinic documents scoped to an organization.
 *
 * This runs before the organization deletion RPC. Storage deletion is
 * idempotent, so a partial failure or a later database failure can be retried
 * while the organization's database records are still available.
 */
export async function removeOrganizationStorageFiles(
  admin: SupabaseClient,
  organizationId: string,
): Promise<void> {
  if (!organizationId || organizationId.includes("/")) {
    throw new Error("Invalid organization id for storage cleanup");
  }

  const [reportsResult, deliveriesResult] = await Promise.all([
    admin
      .from("school_clinic_reports")
      .select("document_storage_path")
      .eq("organization_id", organizationId),
    admin
      .from("school_clinic_document_deliveries")
      .select("storage_path")
      .eq("organization_id", organizationId),
  ]);
  if (reportsResult.error) throw new Error(`Organization report paths could not be read: ${reportsResult.error.message}`);
  if (deliveriesResult.error) throw new Error(`Organization delivery paths could not be read: ${deliveriesResult.error.message}`);

  const paths = new Set<string>();
  for (const row of reportsResult.data ?? []) {
    if (isOrganizationStoragePath(organizationId, row.document_storage_path)) {
      paths.add(row.document_storage_path);
    }
  }
  for (const row of deliveriesResult.data ?? []) {
    if (isOrganizationStoragePath(organizationId, row.storage_path)) {
      paths.add(row.storage_path);
    }
  }

  const storageBucket = admin.storage.from(ORGANIZATION_DOCUMENT_BUCKET);
  await listOrganizationStoragePaths(storageBucket, organizationId, organizationId, paths);

  const allPaths = Array.from(paths);
  for (let offset = 0; offset < allPaths.length; offset += STORAGE_REMOVE_BATCH_SIZE) {
    const { error } = await storageBucket.remove(allPaths.slice(offset, offset + STORAGE_REMOVE_BATCH_SIZE));
    if (error) throw new Error(`Organization storage cleanup failed: ${error.message}`);
  }
}
