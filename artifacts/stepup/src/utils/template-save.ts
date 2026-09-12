/**
 * Persist a therapist template without requiring Supabase to return the row.
 * A write is successful only when Supabase returns a null error.
 */
export async function saveTemplateRow(
  client: { from: (table: string) => any },
  row: Record<string, unknown>,
): Promise<void> {
  const { error } = await client.from("therapist_templates").insert([row]);
  if (error) throw error;
}