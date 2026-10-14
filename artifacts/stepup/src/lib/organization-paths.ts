export function organizationPath(organizationId: string) {
  return `/organization/${encodeURIComponent(organizationId)}`;
}

export function organizationWorkspacePath(organizationId: string) {
  return `/stepup-school-clinic/org/${encodeURIComponent(organizationId)}/`;
}

export function organizationChildPath(organizationId: string, childId: string) {
  return `/organization/${encodeURIComponent(organizationId)}/child/${encodeURIComponent(childId)}`;
}
