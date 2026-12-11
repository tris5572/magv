import { atom } from "jotai";
import { atomWithLazy } from "jotai/utils";

const DEFAULT_KEYS = "123456789".split("");
export const ARCHIVE_SORT_KEYS = [...DEFAULT_KEYS, ..."abcdefghijklmnopqrstuvwxyz".split("")];
export const ARCHIVE_SORT_HIGHLIGHT_DURATION_MS = 1_000;
export type ArchiveSortRow = Readonly<{ key?: string; destination?: string }>;
export const DEFAULT_ARCHIVE_SORT_ROWS: readonly ArchiveSortRow[] = DEFAULT_KEYS.map((key) => ({
  key,
}));
type ArchiveSortConfig = Partial<Record<string, readonly ArchiveSortRow[]>>;

const STORAGE_KEY = "magv.archiveSorting.v2";
const LEGACY_STORAGE_KEY = "magv.archiveSorting.v1";
// 既存の表示設定を引き継ぐ。
const LIST_VISIBILITY_STORAGE_KEY = "magv.archiveSortSidebar";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeArchiveSortKey(key: string) {
  return key.length === 1 && /^[1-9a-z]$/i.test(key) ? key.toLowerCase() : undefined;
}

export function getArchiveSortDestination(
  rows: readonly ArchiveSortRow[] | undefined,
  key: string,
) {
  return rows?.find((row) => row.key === key)?.destination;
}

function readDestination(value: unknown) {
  return typeof value === "string" && value.startsWith("/") ? value : undefined;
}

function readRows(entries: readonly unknown[]): ArchiveSortRow[] {
  const usedKeys = new Set<string>();
  return DEFAULT_ARCHIVE_SORT_ROWS.map((_, index) => {
    const entry = entries[index];
    if (!isRecord(entry)) return {};

    const key = typeof entry.key === "string" ? normalizeArchiveSortKey(entry.key) : undefined;
    const destination = readDestination(entry.destination);
    if (!key || usedKeys.has(key)) return destination ? { destination } : {};
    usedKeys.add(key);
    return destination ? { key, destination } : { key };
  });
}

const storedConfigAtom = atomWithLazy((): ArchiveSortConfig => {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    const value: unknown = JSON.parse(
      stored ?? window.localStorage.getItem(LEGACY_STORAGE_KEY) ?? "{}",
    );
    if (!isRecord(value)) return {};

    const config: ArchiveSortConfig = {};
    for (const [folder, entries] of Object.entries(value)) {
      if (!folder.startsWith("/")) continue;
      if (stored !== null && Array.isArray(entries)) {
        config[folder] = readRows(entries);
      } else if (stored === null && isRecord(entries)) {
        const rows = DEFAULT_KEYS.map((key) => {
          const destination = readDestination(entries[key]);
          return destination ? { key, destination } : { key };
        });
        if (rows.some((row) => row.destination)) config[folder] = rows;
      }
    }
    return config;
  } catch {
    return {};
  }
});

export const archiveSortConfigAtom = atom((get) => get(storedConfigAtom));

const ARCHIVE_SORT_ERROR_DURATION_MS = 5_000;
const storedSortErrorAtom = atom<{ message: string; timeout: ReturnType<typeof setTimeout> }>();

export const archiveSortErrorAtom = atom((get) => get(storedSortErrorAtom)?.message);

export const setArchiveSortErrorAtom = atom(null, (get, set, message: string | undefined) => {
  clearTimeout(get(storedSortErrorAtom)?.timeout);
  if (message === undefined) {
    set(storedSortErrorAtom, undefined);
    return;
  }

  const timeout = setTimeout(
    () => set(storedSortErrorAtom, undefined),
    ARCHIVE_SORT_ERROR_DURATION_MS,
  );
  set(storedSortErrorAtom, { message, timeout });
});

const storedListVisibilityAtom = atomWithLazy(() => {
  try {
    return window.localStorage.getItem(LIST_VISIBILITY_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
});

export const archiveSortListVisibleAtom = atom(
  (get) => get(storedListVisibilityAtom),
  (_get, set, visible: boolean) => {
    set(storedListVisibilityAtom, visible);
    try {
      window.localStorage.setItem(LIST_VISIBILITY_STORAGE_KEY, String(visible));
    } catch (error) {
      console.warn("振り分け先一覧の表示設定を保存できなかった", error);
    }
  },
);

export const setArchiveSortRowsAtom = atom(
  null,
  (get, set, folder: string, nextRows: readonly ArchiveSortRow[]) => {
    const config = { ...get(storedConfigAtom) };
    const rows = readRows(nextRows);
    const isDefault = DEFAULT_ARCHIVE_SORT_ROWS.every(
      ({ key }, index) => rows[index]?.key === key && !rows[index]?.destination,
    );
    if (isDefault) delete config[folder];
    else config[folder] = rows;

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    set(storedConfigAtom, config);
  },
);
