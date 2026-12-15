// client/src/features/conversations/useUserSearch.ts — Q['users','search',q] (GET /users?keyword=, server trả tối đa
// 20 người, không gồm chính mình) sau debounce 300 ms, chỉ khi q ≥ 2 ký tự; staleTime 30 s.
import { useQuery } from '@tanstack/react-query';
import { USER_SEARCH_MIN_QUERY } from '../../lib/api/contract';
import { useDebounced } from '../../lib/hooks/useDebounced';
import { USER_SEARCH_STALE_MS, conversationKeys, conversationsApi } from './conversations.api';

export const SEARCH_DEBOUNCE_MS = 300;

export function useUserSearch(raw: string) {
  const q = useDebounced(raw.trim(), SEARCH_DEBOUNCE_MS);
  const enabled = q.length >= USER_SEARCH_MIN_QUERY;
  const query = useQuery({
    queryKey: conversationKeys.userSearch(q),
    queryFn: () => conversationsApi.searchUsers(q),
    enabled,
    staleTime: USER_SEARCH_STALE_MS,
  });
  return { q, enabled, users: query.data ?? [], isFetching: query.isFetching };
}
