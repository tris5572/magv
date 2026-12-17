import { nativeWindow, makeImages } from "./testSetup";
import { first, second, third, moved, inboxRows } from "./sortingSetup";
import { readArchiveIdentity, moveArchive, type MovedArchive } from "../../api/archive";
import { exists, rename } from "../../api/filesystem";
import { revealItemInDir } from "../../api/opener";
import { createStore } from "jotai";
import { AppEvent } from "../../types/event";
import { extractArchiveImages } from "../../utils/archive";
import { createExclamationAddedPath, getFileList } from "../../utils/files";
import { singleOrDoubleAtom } from "../app";
import {
  DEFAULT_ARCHIVE_SORT_ROWS,
  archiveSortErrorAtom,
  setArchiveSortRowsAtom,
} from "../archiveSorting";
import { logMessageAtom } from "../log";
import {
  viewingImageAtom,
  archiveSortHighlightAtom,
  archiveSortUndoAtom,
  archiveSortShortcutAtom,
  currentArchiveSortRowsAtom,
  handleAppEvent,
  openFileAtom,
  openingFolderPathAtom,
  openingImageIndexAtom,
  recentSourcePathListAtom,
  revealInFinderAtom,
} from "../source";

describe("アーカイブの振り分け", () => {
  test("上部の取り消しは移動後に有効になり、取り消し中の連打を防ぐ", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    await store.set(openFileAtom, second);
    expect(store.get(archiveSortUndoAtom)).toBeUndefined();
    vi.mocked(moveArchive).mockResolvedValueOnce({ path: moved, identity: "id" });
    await store.set(archiveSortShortcutAtom, "1");
    expect(store.get(archiveSortUndoAtom)).toEqual({ from: second, to: moved, enabled: true });

    const undo = { event: AppEvent.SORT_ARCHIVE, payload: "0" } as const;
    vi.mocked(moveArchive).mockResolvedValueOnce({ path: second, identity: "id" });
    const pending = store.set(handleAppEvent, undo);
    expect(store.get(archiveSortUndoAtom)?.enabled).toBe(false);
    await store.set(handleAppEvent, undo);
    await pending;
    expect(moveArchive).toHaveBeenCalledTimes(2);
    expect(store.get(archiveSortUndoAtom)).toBeUndefined();
  });

  test("振り分け後に次のアーカイブを表示し、取り消すと元のページを開いて最新の一覧で前後移動する", async () => {
    const store = createStore();
    store.set(singleOrDoubleAtom, "single");
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    store.set(setArchiveSortRowsAtom, "/sorted", [
      { key: "1", destination: "/another-folder" },
      ...DEFAULT_ARCHIVE_SORT_ROWS.slice(1),
    ]);
    vi.mocked(moveArchive).mockResolvedValueOnce({ path: moved, identity: "id" });
    await store.set(openFileAtom, second);
    await store.set(handleAppEvent, AppEvent.MOVE_NEXT_PAGE);
    const page = store.get(viewingImageAtom);

    await store.set(archiveSortShortcutAtom, "1");

    expect(moveArchive).toHaveBeenLastCalledWith({
      source: second,
      destination: "/sorted/2.zip",
      addSuffix: true,
      expectedIdentity: `identity:${second}`,
    });
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("3.zip");
    expect(store.get(viewingImageAtom)).not.toBe(page);
    expect(store.get(openingImageIndexAtom)).toBe(0);
    expect(store.get(openingFolderPathAtom)).toBe("/inbox");
    expect(store.get(currentArchiveSortRowsAtom)).toEqual(inboxRows);
    expect(store.get(archiveSortHighlightAtom)?.row.key).toBe("1");
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBeUndefined();
    expect(store.get(recentSourcePathListAtom)).toEqual([third, moved]);

    vi.mocked(getFileList).mockResolvedValue([first, third]);
    await store.set(handleAppEvent, AppEvent.SWITCH_PREV_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("1.zip");
    await store.set(handleAppEvent, AppEvent.SWITCH_NEXT_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("3.zip");
    expect(getFileList).toHaveBeenCalledTimes(1);

    vi.mocked(getFileList).mockResolvedValue(["/inbox/1a.zip", second, "/inbox/2a.zip"]);

    vi.mocked(moveArchive).mockResolvedValueOnce({ path: second, identity: "id" });
    await store.set(archiveSortShortcutAtom, "0");
    expect(store.get(archiveSortHighlightAtom)).toBeUndefined();
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBeUndefined();
    expect(moveArchive).toHaveBeenLastCalledWith({
      source: moved,
      destination: second,
      addSuffix: false,
      expectedIdentity: "id",
    });
    expect(getFileList).toHaveBeenLastCalledWith(second, "archive");
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("2.zip");
    expect(store.get(openingImageIndexAtom)).toBe(1);
    await store.set(archiveSortShortcutAtom, "0");
    expect(moveArchive).toHaveBeenCalledTimes(2);
    expect(getFileList).toHaveBeenCalledTimes(2);

    await store.set(handleAppEvent, AppEvent.SWITCH_PREV_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("1a.zip");
    await store.set(handleAppEvent, AppEvent.SWITCH_NEXT_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("2.zip");
    await store.set(handleAppEvent, AppEvent.SWITCH_NEXT_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("2a.zip");
  });

  test("取り消し後に一覧を取得できない場合は開く処理の失敗を通知し、再移動しない", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    vi.mocked(moveArchive)
      .mockResolvedValueOnce({ path: moved, identity: "id" })
      .mockResolvedValueOnce({ path: second, identity: "id" });
    await store.set(openFileAtom, second);
    await store.set(archiveSortShortcutAtom, "1");

    vi.mocked(getFileList).mockRejectedValueOnce(new Error("一覧取得失敗"));
    await store.set(archiveSortShortcutAtom, "0");
    expect(store.get(archiveSortErrorAtom)).toBe(
      "元に戻したアーカイブを開けなかった。\n一覧取得失敗",
    );
    await store.set(archiveSortShortcutAtom, "0");
    expect(moveArchive).toHaveBeenCalledTimes(2);
  });

  test("C の振り分け後は D を開き、上下どちらからも B と D の間で C を飛ばす", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    vi.mocked(getFileList).mockResolvedValue(
      ["A", "B", "C", "D", "E"].map((name) => `/inbox/${name}.zip`),
    );
    vi.mocked(moveArchive).mockResolvedValueOnce({ path: "/sorted/C.zip", identity: "id" });
    await store.set(openFileAtom, "/inbox/C.zip");
    await store.set(archiveSortShortcutAtom, "1");
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("D.zip");

    const up = AppEvent.SWITCH_PREV_SOURCE;
    const down = AppEvent.SWITCH_NEXT_SOURCE;
    for (const [event, name] of [
      [up, "B"],
      [down, "D"],
      [down, "E"],
      [up, "D"],
      [up, "B"],
    ] as const) {
      await store.set(handleAppEvent, event);
      expect(nativeWindow.setTitle).toHaveBeenLastCalledWith(`${name}.zip`);
    }
  });

  test("連続で振り分ける際は移動済みの項目を飛ばし、末尾では現在のページを保持する", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    vi.mocked(moveArchive)
      .mockResolvedValueOnce({ path: moved, identity: "second-id" })
      .mockResolvedValueOnce({ path: "/sorted/1.zip", identity: "first-id" })
      .mockResolvedValueOnce({ path: "/sorted/3.zip", identity: "third-id" });

    await store.set(openFileAtom, second);
    await store.set(archiveSortShortcutAtom, "1");
    await store.set(handleAppEvent, AppEvent.SWITCH_PREV_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("1.zip");

    await store.set(archiveSortShortcutAtom, "1");
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("3.zip");
    const lastPage = store.get(viewingImageAtom);
    await store.set(archiveSortShortcutAtom, "1");

    expect(vi.mocked(moveArchive).mock.calls).toEqual([
      [expect.objectContaining({ source: second })],
      [expect.objectContaining({ source: first })],
      [expect.objectContaining({ source: third })],
    ]);
    expect(store.get(viewingImageAtom)).toBe(lastPage);
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenLastCalledWith(["/sorted/3.zip"]);
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBeUndefined();
  });

  test("次のアーカイブを開けない場合はエラーを通知し、移動は取り消せる", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    vi.mocked(extractArchiveImages).mockImplementation(async (path) => {
      if (path === third) throw new Error("破損したアーカイブ");
      return makeImages();
    });
    vi.mocked(moveArchive)
      .mockResolvedValueOnce({ path: moved, identity: "id" })
      .mockResolvedValueOnce({ path: second, identity: "id" });
    await store.set(openFileAtom, second);
    const page = store.get(viewingImageAtom);

    await store.set(archiveSortShortcutAtom, "1");

    expect(store.get(viewingImageAtom)).toBe(page);
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBe(
      "次のアーカイブを開けなかった。\n破損したアーカイブ",
    );
    await store.set(archiveSortShortcutAtom, "0");
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("2.zip");
  });

  test("振り分け後のランダム移動の候補確認中に改名しても、新しい名前で戻れる", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    vi.mocked(moveArchive).mockResolvedValueOnce({ path: moved, identity: "id" });
    await store.set(openFileAtom, second);
    await store.set(archiveSortShortcutAtom, "1");
    const renaming = Promise.withResolvers<void>();
    vi.mocked(createExclamationAddedPath).mockResolvedValue("/inbox/!3.zip");
    vi.mocked(rename).mockReturnValueOnce(renaming.promise);
    const pending = store.set(handleAppEvent, AppEvent.ADD_EXCLAMATION_MARK);
    const checking = Promise.withResolvers<boolean>();
    vi.mocked(exists).mockReturnValueOnce(checking.promise);
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      const switching = store.set(handleAppEvent, AppEvent.SWITCH_RANDOM_SOURCE);
      expect(exists).toHaveBeenCalledWith(first);
      renaming.resolve();
      await pending;
      checking.resolve(true);
      await switching;
    } finally {
      random.mockRestore();
    }
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("1.zip");
    await store.set(handleAppEvent, AppEvent.SWITCH_NEXT_SOURCE);
    expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("!3.zip");
  });

  test("リネーム中の振り分けを抑止し、失敗後は元のパスで移動を要求する", async () => {
    const store = createStore();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    await store.set(openFileAtom, second);
    const renaming = Promise.withResolvers<void>();
    vi.mocked(createExclamationAddedPath).mockResolvedValue("/inbox/!2.zip");
    vi.mocked(rename).mockReturnValueOnce(renaming.promise);
    const pending = store.set(handleAppEvent, AppEvent.ADD_EXCLAMATION_MARK);
    try {
      await vi.waitFor(() => expect(rename).toHaveBeenCalledWith(second, "/inbox/!2.zip"));
      await store.set(archiveSortShortcutAtom, "1");
      expect(moveArchive).not.toHaveBeenCalled();
    } finally {
      renaming.reject(new Error("rename failed"));
      await expect(pending).rejects.toThrow("rename failed");
    }
    vi.mocked(moveArchive).mockRejectedValueOnce("移動先がない");
    await store.set(archiveSortShortcutAtom, "1");
    expect(moveArchive).toHaveBeenCalledWith(
      expect.objectContaining({
        source: second,
        expectedIdentity: `identity:${second}`,
      }),
    );
  });

  test("移動中の入力は二重実行せず、取消に失敗した場合は再試行できる", async () => {
    const store = createStore();
    const source = "/inbox/busy.zip";
    const destination = "/sorted/busy.zip";
    const moving = Promise.withResolvers<MovedArchive>();
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    vi.mocked(moveArchive).mockReturnValueOnce(moving.promise);
    await store.set(openFileAtom, source);
    const pending = store.set(archiveSortShortcutAtom, "1");
    try {
      await store.set(archiveSortShortcutAtom, "1");
      await store.set(openFileAtom, third);
      expect(moveArchive).toHaveBeenCalledTimes(1);
      expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("busy.zip");
    } finally {
      moving.resolve({ path: destination, identity: "id" });
      await pending;
    }

    vi.mocked(moveArchive).mockRejectedValueOnce("復元先に同名の項目がある");
    await store.set(archiveSortShortcutAtom, "0");
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBe(
      "移動を取り消せなかった。\n復元先に同名の項目がある",
    );
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenLastCalledWith([destination]);

    vi.mocked(moveArchive).mockResolvedValueOnce({ path: source, identity: "id" });
    await store.set(archiveSortShortcutAtom, "0");
    expect(store.get(archiveSortErrorAtom)).toBeUndefined();
    await store.set(revealInFinderAtom);
    expect(revealItemInDir).toHaveBeenLastCalledWith([source]);
    expect(moveArchive).toHaveBeenCalledTimes(3);
  });

  test("同じパスのアーカイブが入れ替わった場合も、最後に表示した内容の識別子で移動を要求する", async () => {
    const store = createStore();
    const path = "/inbox/replaced.zip";
    store.set(setArchiveSortRowsAtom, "/inbox", inboxRows);
    await store.set(openFileAtom, path);
    vi.mocked(readArchiveIdentity).mockResolvedValue("new identity");
    vi.mocked(moveArchive).mockRejectedValueOnce("閲覧時から移動元のファイルが変更されている");

    await store.set(archiveSortShortcutAtom, "1");
    expect(moveArchive).toHaveBeenLastCalledWith(
      expect.objectContaining({ source: path, expectedIdentity: `identity:${path}` }),
    );
    expect(store.get(logMessageAtom)).toBe("");
    expect(store.get(archiveSortErrorAtom)).toBe(
      "移動できなかった。\n閲覧時から移動元のファイルが変更されている",
    );
    expect(store.get(archiveSortHighlightAtom)).toBeUndefined();

    await store.set(openFileAtom, path);
    expect(extractArchiveImages).toHaveBeenCalledTimes(2);
  });
});
