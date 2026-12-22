/** Histórico de busca: topo, sem duplicata case-insensitive, máx. 12. */
import { broadcastDbChange, getDb } from './db';
import { dbReadStats, l1 } from './l1Cache';
import { SETTINGS_KEYS } from './settings';

export const MAX_SEARCH_HISTORY = 12;

export async function getSearchHistory(limit = MAX_SEARCH_HISTORY): Promise<string[]> {
  if (l1.searchHistory !== null) return l1.searchHistory.slice(0, limit);
  if (l1.searchHistoryInFlight) return (await l1.searchHistoryInFlight).slice(0, limit);
  const epoch = l1.epoch;
  const pending = (async () => {
    dbReadStats.searchHistory += 1;
    const row = await getDb().app_settings.get(SETTINGS_KEYS.searchHistory);
    let list: string[] = [];
    if (row?.value) {
      try {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed)) {
          list = parsed.filter((i): i is string => typeof i === 'string' && i.trim().length > 0);
        }
      } catch {
        list = [];
      }
    }
    if (epoch === l1.epoch) l1.searchHistory = [...list];
    return list;
  })();
  l1.searchHistoryInFlight = pending;
  try {
    return (await pending).slice(0, limit);
  } finally {
    if (l1.searchHistoryInFlight === pending) l1.searchHistoryInFlight = null;
  }
}

async function writeSearchHistory(list: string[]): Promise<string[]> {
  const normalized = list.slice(0, MAX_SEARCH_HISTORY);
  await getDb().app_settings.put({ key: SETTINGS_KEYS.searchHistory, value: JSON.stringify(normalized) });
  l1.epoch += 1;
  l1.searchHistory = [...normalized];
  l1.searchHistoryInFlight = null;
  broadcastDbChange({ type: 'settings-changed', key: SETTINGS_KEYS.searchHistory });
  return normalized;
}

export async function recordSearchHistory(query: string): Promise<string[]> {
  const trimmed = (query || '').trim();
  if (!trimmed) return getSearchHistory();
  const existing = await getSearchHistory(MAX_SEARCH_HISTORY);
  const norm = trimmed.toLowerCase();
  return writeSearchHistory([trimmed, ...existing.filter((i) => i.trim().toLowerCase() !== norm)]);
}

export async function removeSearchHistoryItem(query: string): Promise<string[]> {
  const norm = (query || '').trim().toLowerCase();
  if (!norm) return getSearchHistory();
  const existing = await getSearchHistory(MAX_SEARCH_HISTORY);
  return writeSearchHistory(existing.filter((i) => i.trim().toLowerCase() !== norm));
}

export async function clearSearchHistory(): Promise<void> {
  await writeSearchHistory([]);
}
