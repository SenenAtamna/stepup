export type ParentConversationMethod = 'in_person' | 'phone';

export interface ParentConversationValues {
  date: string;
  method: ParentConversationMethod | null;
  notes: string;
}

export function readParentConversation(data: {
  parent_conversation_date?: string | null;
  parent_conversation_method?: ParentConversationMethod | null;
  parent_conversation_notes?: string | null;
}): ParentConversationValues {
  return {
    date: data.parent_conversation_date ?? '',
    method: data.parent_conversation_method ?? null,
    notes: data.parent_conversation_notes ?? '',
  };
}

export function buildParentConversationUpdate(
  values: ParentConversationValues,
  clear = false,
) {
  if (clear) {
    return {
      parent_conversation_date: null,
      parent_conversation_method: null,
      parent_conversation_notes: null,
    };
  }

  return {
    parent_conversation_date: values.date.trim() || null,
    parent_conversation_method: values.method,
    parent_conversation_notes: values.notes.trim() || null,
  };
}