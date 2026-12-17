import { nativeWindow } from "./testSetup";
import { second, moved } from "./sortingSetup";
import { moveArchive } from "../../api/archive";
import { createStore } from "jotai";
import { AppViewMode } from "../../types/app";
import { searchAtBrowser } from "../../utils/utils";
import { appViewMode, isOpeningRenameViewAtom } from "../app";
import { DEFAULT_ARCHIVE_SORT_ROWS, setArchiveSortRowsAtom } from "../archiveSorting";
import { handleEventAtom } from "../event";
import { openFileAtom } from "../source";

describe("アーカイブの振り分け", () => {
  test.each<{ assignedKey: string; keys: KeyboardEventInit }>([
    { assignedKey: "9", keys: { key: "9" } },
    { assignedKey: "f", keys: { key: "F" } },
    { assignedKey: "shift+1", keys: { key: "!", code: "Digit1", shiftKey: true } },
    { assignedKey: "alt+0", keys: { key: "º", code: "Digit0", altKey: true } },
    { assignedKey: "alt+e", keys: { key: "Dead", code: "KeyE", altKey: true } },
    {
      assignedKey: "ctrl+shift+meta+k",
      keys: {
        key: "K",
        code: "KeyK",
        ctrlKey: true,
        shiftKey: true,
        metaKey: true,
      },
    },
  ])(
    "振り分けキー $assignedKey は割り当てと完全に一致した場合だけ実行する",
    async ({ assignedKey, keys }) => {
      vi.stubGlobal(
        "KeyboardEvent",
        class extends Event {
          constructor(type: string, init: KeyboardEventInit) {
            super(type, init);
            Object.assign(this, { ctrlKey: false, metaKey: false, shiftKey: false }, init);
          }
        },
      );
      class EditableElement {
        isContentEditable = true;
      }
      vi.stubGlobal("HTMLElement", EditableElement);
      const store = createStore();
      const input = new KeyboardEvent("keydown", keys);
      Object.defineProperty(input, "target", { value: new EditableElement() });
      const press = (event: KeyboardEvent) =>
        expect(store.set(handleEventAtom, event)).resolves.toBeUndefined();
      const key = new KeyboardEvent("keydown", keys);
      await store.set(openFileAtom, second);
      if (assignedKey === "f") {
        await press(new KeyboardEvent("keydown", { key: "f" }));
        expect(searchAtBrowser).toHaveBeenCalledTimes(1);
        vi.mocked(searchAtBrowser).mockClear();
      }
      store.set(setArchiveSortRowsAtom, "/inbox", [
        ...DEFAULT_ARCHIVE_SORT_ROWS.filter((row) => row.key !== assignedKey),
        { key: assignedKey, destination: "/sorted" },
      ]);

      await press(input);
      await press(new KeyboardEvent("keydown", { ...keys, repeat: true }));
      await press(new KeyboardEvent("keydown", { ...keys, ctrlKey: !keys.ctrlKey }));
      await press(new KeyboardEvent("keydown", { ...keys, isComposing: true }));
      store.set(appViewMode, AppViewMode.Setting);
      await press(key);
      store.set(appViewMode, AppViewMode.Image);
      store.set(isOpeningRenameViewAtom, true);
      await press(key);
      expect(moveArchive).not.toHaveBeenCalled();

      store.set(isOpeningRenameViewAtom, false);
      vi.mocked(moveArchive).mockResolvedValueOnce({ path: moved, identity: "id" });
      await press(key);
      expect(moveArchive).toHaveBeenCalledExactlyOnceWith({
        source: second,
        destination: "/sorted/2.zip",
        addSuffix: true,
        expectedIdentity: `identity:${second}`,
      });
      expect(searchAtBrowser).not.toHaveBeenCalled();
      expect(nativeWindow.setTitle).toHaveBeenLastCalledWith("3.zip");
    },
  );
});
