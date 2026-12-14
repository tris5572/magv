import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

export const nativeWindow = {
  setTitle: (title: string) => getCurrentWindow().setTitle(title),
  setFocus: () => getCurrentWindow().setFocus(),
};

export function listenFileDrop(onDrop: (paths: string[]) => void) {
  return listen<{ paths: string[] }>("tauri://drag-drop", ({ payload }) => onDrop(payload.paths));
}

let nativeCursorUpdate = Promise.resolve();
let nativeCursorVersion = 0;

/** IPC を直列化し、マウス移動後に古い非表示要求が適用されないようにする。 */
export function syncNativeCursor(hidden: boolean) {
  if (!isTauri()) return;

  const version = ++nativeCursorVersion;
  nativeCursorUpdate = nativeCursorUpdate
    .then(async () => {
      if (version === nativeCursorVersion) {
        await invoke<void>("set_native_cursor_hidden", { hidden });
      }
    })
    .catch((error: unknown) => {
      console.warn("カーソルの表示状態を OS に反映できなかった", error);
    });
}
