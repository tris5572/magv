import { atom } from "jotai";
import { atomWithLazy } from "jotai/utils";

export const ARCHIVE_SORT_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
export const ARCHIVE_SORT_HIGHLIGHT_DURATION_MS = 1_000;
export type ArchiveSortKey = (typeof ARCHIVE_SORT_KEYS)[number];
export type ArchiveSortDestinations = Partial<Record<ArchiveSortKey, string>>;
type ArchiveSortConfig = Partial<Record<string, ArchiveSortDestinations>>;

const STORAGE_KEY = "magv.archiveSorting.v1";
// 既存の表示設定を引き継ぐ。
const LIST_VISIBILITY_STORAGE_KEY = "magv.archiveSortSidebar";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const storedConfigAtom = atomWithLazy((): ArchiveSortConfig => {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
    if (!isRecord(value)) return {};

    const config: ArchiveSortConfig = {};
    for (const [folder, entries] of Object.entries(value)) {
      if (!folder.startsWith("/") || !isRecord(entries)) continue;

      const destinations: ArchiveSortDestinations = {};
      for (const key of ARCHIVE_SORT_KEYS) {
        const destination = entries[key];
        if (typeof destination === "string" && destination.startsWith("/")) {
          destinations[key] = destination;
        }
      }
      if (Object.keys(destinations).length > 0) config[folder] = destinations;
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

export const setArchiveSortDestinationAtom = atom(
  null,
  (get, set, folder: string, key: ArchiveSortKey, destination: string | undefined) => {
    const config = { ...get(storedConfigAtom) };
    const destinations = { ...config[folder] };
    if (destination === undefined) delete destinations[key];
    else destinations[key] = destination;

    if (Object.keys(destinations).length === 0) delete config[folder];
    else config[folder] = destinations;

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    set(storedConfigAtom, config);
  },
);
