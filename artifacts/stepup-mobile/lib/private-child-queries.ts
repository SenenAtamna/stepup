/**
 * The private mobile views use an embedded child relation so the organization
 * filter removes the parent row as well as the related child payload.
 */
export const PRIVATE_CHILD_RELATION_SELECT = 'children!inner(*)';
export const PRIVATE_CHILD_RELATION_ID_SELECT = 'children!inner(organization_id)';
export const PRIVATE_CHILD_RELATION_FILTER = 'children.organization_id';
export const PRIVATE_CHILD_DIRECT_FILTER = 'organization_id';

type NullFilterableQuery<T> = {
  is: (column: string, value: null) => T;
};

export function restrictToPrivateChildren<T>(query: NullFilterableQuery<T>): T {
  return query.is(PRIVATE_CHILD_RELATION_FILTER, null);
}

export function restrictDirectChildrenToPrivate<T>(query: NullFilterableQuery<T>): T {
  return query.is(PRIVATE_CHILD_DIRECT_FILTER, null);
}