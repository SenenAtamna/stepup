const UUID_SEGMENT =
  /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/giu;

export function sanitizeRequestUrl(url: string | undefined): string | undefined {
  return url?.split("?")[0].replace(UUID_SEGMENT, ":id");
}
