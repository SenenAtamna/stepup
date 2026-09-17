import { describe, expect, it } from 'vitest';
import {
  PRIVATE_CHILD_DIRECT_FILTER,
  PRIVATE_CHILD_RELATION_ID_SELECT,
  PRIVATE_CHILD_RELATION_FILTER,
  PRIVATE_CHILD_RELATION_SELECT,
  restrictDirectChildrenToPrivate,
  restrictToPrivateChildren,
} from './private-child-queries';

type RelationRow = {
  id: string;
  children: { organization_id: string | null } | null;
};

type DirectChildRow = {
  id: string;
  organization_id: string | null;
};

type QueryCall =
  | { method: 'select'; columns: string }
  | { method: 'is'; column: string; value: null };

function makeFakeQuery<T extends RelationRow | DirectChildRow>(rows: T[]) {
  const calls: QueryCall[] = [];
  let result = rows;

  const query = {
    select(columns: string) {
      calls.push({ method: 'select', columns });
      return query;
    },
    is(column: string, value: null) {
      calls.push({ method: 'is', column, value });
      if (column === PRIVATE_CHILD_RELATION_FILTER) {
        result = result.filter(
          (row): row is T & RelationRow =>
            'children' in row && row.children !== null && row.children.organization_id === value,
        );
      } else if (column === PRIVATE_CHILD_DIRECT_FILTER) {
        result = result.filter(
          (row): row is T & DirectChildRow => 'organization_id' in row && row.organization_id === value,
        );
      }
      return query;
    },
    data() {
      return result;
    },
  };

  return { query, calls };
}

describe('private mobile child query contract', () => {
  const mixedRelationRows: RelationRow[] = [
    { id: 'private-child', children: { organization_id: null } },
    { id: 'organization-child', children: { organization_id: 'org-1' } },
    { id: 'missing-child-relation', children: null },
  ];
  const mixedDirectRows: DirectChildRow[] = [
    { id: 'private-child', organization_id: null },
    { id: 'organization-child', organization_id: 'org-1' },
  ];

  it.each([
    ['dashboard sessions', restrictToPrivateChildren],
    ['sessions list', restrictToPrivateChildren],
    ['progress goals', restrictToPrivateChildren],
    ['progress session history', restrictToPrivateChildren],
  ])('%s keeps private children and excludes organization children', (_view, applyFilter) => {
    const { query } = makeFakeQuery(mixedRelationRows);

    query.select(`*, ${PRIVATE_CHILD_RELATION_SELECT}`);
    applyFilter(query);

    expect(query.data()).toEqual([{ id: 'private-child', children: { organization_id: null } }]);
  });

  it('uses an embedded inner relation and null organization filter for relation-backed views', () => {
    const { query, calls } = makeFakeQuery(mixedRelationRows);

    query.select(`*, ${PRIVATE_CHILD_RELATION_SELECT}`);
    restrictToPrivateChildren(query);

    expect(calls).toEqual([
      { method: 'select', columns: '*, children!inner(*)' },
      { method: 'is', column: 'children.organization_id', value: null },
    ]);
    expect(PRIVATE_CHILD_RELATION_ID_SELECT).toBe('children!inner(organization_id)');
  });

  it('keeps the dashboard child list on the direct private-child filter', () => {
    const { query, calls } = makeFakeQuery(mixedDirectRows);

    query.select('*');
    restrictDirectChildrenToPrivate(query);

    expect(calls).toEqual([{ method: 'select', columns: '*' }, { method: 'is', column: 'organization_id', value: null }]);
    expect(query.data()).toEqual([{ id: 'private-child', organization_id: null }]);
  });
});