export const STEPUP_PUBLIC_URL = "https://stepupapp.co";

export function organizationPath(organizationId: string) {
  return `/organization/${encodeURIComponent(organizationId)}`;
}

export function organizationShareUrl(organizationId: string) {
  return new URL(organizationPath(organizationId), STEPUP_PUBLIC_URL).toString();
}

export function organizationWorkspacePath(organizationId: string) {
  return `/stepup-school-clinic/org/${encodeURIComponent(organizationId)}/`;
}

export function organizationChildPath(organizationId: string, childId: string) {
  return `/organization/${encodeURIComponent(organizationId)}/child/${encodeURIComponent(childId)}`;
}
