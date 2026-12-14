import { nativeWindow } from "./testSetup";
import { first, second, moved, inboxRows } from "./sortingSetup";
import { moveArchive, type MovedArchive } from "../../api/archive";
import { createStore } from "jotai";
import { getImageOrientation } from "../../utils/utils";
import { DEFAULT_ARCHIVE_SORT_ROWS, setArchiveSortRowsAtom } from "../archiveSorting";
import {
  archiveSortHighlightAtom,
  archiveSortShortcutAtom,
  currentArchiveSortRowsAtom,
  openFileAtom,
} from "../source";

describe("アーカイブの振り分け", () => {
  test("一覧の割り当ては閲覧元フォルダと設定の変更に追従する", async () => {
    const store = createStore();
    const otherRows = [{ key: "1", destination: "/other" }, ...DEFAULT_ARCHIVE_SORT_ROWS.slice(1)];
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    store.set(setArchiveSortRowsAtom, "/unrelated", otherRows);
    expect(store.get(currentArchiveSortRowsAtom)).toBeUndefined();

    await store.set(openFileAtom, first);
    expect(store.get(currentArchiveSortRowsAtom)).toEqual(inboxRows);
    const reordered = [{ key: "a", destination: "/last" }, ...inboxRows.slice(0, -1)];
    store.set(setArchiveSortRowsAtom, "/inbox", reordered);
    expect(store.get(currentArchiveSortRowsAtom)).toEqual(reordered);

    const orientation = Promise.withResolvers<"portrait">();
    vi.mocked(getImageOrientation).mockReturnValueOnce(orientation.promise);
    const opening = store.set(openFileAtom, "/unrelated/list.zip");
    try {
      await vi.waitFor(() => expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("list.zip"));
      expect(store.get(currentArchiveSortRowsAtom)).toEqual(reordered);
    } finally {
      orientation.resolve("portrait");
      await opening;
    }
    expect(store.get(currentArchiveSortRowsAtom)).toEqual(otherRows);
    await store.set(openFileAtom, "/unassigned/list.zip");
    expect(store.get(currentArchiveSortRowsAtom)).toEqual(DEFAULT_ARCHIVE_SORT_ROWS);
  });

  test("キーなしの同じ移動先を一覧で選ぶと、その欄だけを強調し次を開く", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", [
      { destination: "/sorted" },
      { destination: "/sorted" },
    ]);
    await store.set(openFileAtom, second);
    const row = store.get(currentArchiveSortRowsAtom)![1]!;
    vi.mocked(moveArchive).mockResolvedValueOnce({ path: moved, identity: "id" });
    await store.set(archiveSortShortcutAtom, row);
    expect(moveArchive).toHaveBeenLastCalledWith(
      expect.objectContaining({
        source: second,
        destination: "/sorted/2.zip",
      }),
    );
    expect(store.get(archiveSortHighlightAtom)?.row).toBe(row);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("3.zip");
  });

  test("同じキーでの連続した移動でも、最後の移動から3秒間強調し直す", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    await store.set(openFileAtom, first);

    vi.useFakeTimers();
    try {
      const moving = Promise.withResolvers<MovedArchive>();
      const loadingNextPage = Promise.withResolvers<void>();
      const nextOrientation = Promise.withResolvers<"portrait">();
      vi.mocked(moveArchive).mockReturnValueOnce(moving.promise);
      vi.mocked(getImageOrientation).mockImplementationOnce(() => {
        loadingNextPage.resolve();
        return nextOrientation.promise;
      });
      const pending = store.set(archiveSortShortcutAtom, "1");
      expect(store.get(archiveSortHighlightAtom)).toBeUndefined();
      moving.resolve({ path: "/sorted/1.zip", identity: "first-id" });
      try {
        await loadingNextPage.promise;
        expect(store.get(archiveSortHighlightAtom)).toEqual({
          row: inboxRows[0],
          id: 1,
          expiresAt: 3_000,
        });
      } finally {
        nextOrientation.resolve("portrait");
        await pending;
      }

      vi.advanceTimersByTime(2_900);
      vi.mocked(moveArchive).mockResolvedValueOnce({
        path: "/sorted/2.zip",
        identity: "second-id",
      });
      await store.set(archiveSortShortcutAtom, "1");
      expect(store.get(archiveSortHighlightAtom)).toEqual({
        row: inboxRows[0],
        id: 2,
        expiresAt: 5_900,
      });

      vi.advanceTimersByTime(2_999);
      expect(store.get(archiveSortHighlightAtom)).toEqual({
        row: inboxRows[0],
        id: 2,
        expiresAt: 5_900,
      });
      vi.advanceTimersByTime(1);
      expect(store.get(archiveSortHighlightAtom)).toBeUndefined();

      vi.mocked(moveArchive).mockResolvedValueOnce({ path: "/sorted/3.zip", identity: "third-id" });
      await store.set(archiveSortShortcutAtom, "1");
      expect(store.get(archiveSortHighlightAtom)).toEqual({
        row: inboxRows[0],
        id: 3,
        expiresAt: 8_900,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
