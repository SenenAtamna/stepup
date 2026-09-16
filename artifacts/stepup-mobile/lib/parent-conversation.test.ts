import { describe, expect, it } from 'vitest';
import {
  buildParentConversationUpdate,
  readParentConversation,
} from './parent-conversation';

describe('parent conversation contract', () => {
  it('loads the dedicated fields without mixing in observation data', () => {
    expect(readParentConversation({
      parent_conversation_date: '2026-09-12',
      parent_conversation_method: 'in_person',
      parent_conversation_notes: 'סיכום השיחה',
    })).toEqual({
      date: '2026-09-12',
      method: 'in_person',
      notes: 'סיכום השיחה',
    });
  });

  it('builds exact save and clear payloads for both supported methods', () => {
    expect(buildParentConversationUpdate({
      date: ' 2026-09-12 ',
      method: 'phone',
      notes: '  סיכמנו על עדכון שבועי.  ',
    })).toEqual({
      parent_conversation_date: '2026-09-12',
      parent_conversation_method: 'phone',
      parent_conversation_notes: 'סיכמנו על עדכון שבועי.',
    });

    expect(buildParentConversationUpdate({
      date: '2026-09-12',
      method: 'in_person',
      notes: 'סיכום',
    }, true)).toEqual({
      parent_conversation_date: null,
      parent_conversation_method: null,
      parent_conversation_notes: null,
    });
  });
});