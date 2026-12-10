import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { type CSSProperties, useCallback, useEffect, useLayoutEffect } from "react";
import {
  appViewMode,
  cursorHideRequestAtom,
  isCursorVisibleAtom,
  isOpeningRenameViewAtom,
} from "../atoms/app";
import { handleEventAtom } from "../atoms/event";
import { openFileAtom } from "../atoms/source";
import { useAppMenu } from "../hooks/menu";
import { AppViewMode } from "../types/app";
import { shouldShowCursorOnMouseMove } from "../utils/event";
import { ArchiveSortBar } from "./ArchiveSortBar";
import { ArchiveSortError } from "./ArchiveSortError";
import { ArchiveSortSettings } from "./ArchiveSortSettings";
import { ImageView } from "./ImageView";
import { Indicator } from "./Indicator";
import { Log } from "./Log";
import { RenameBox } from "./RenameBox";
import { TopMenu } from "./TopMenu";

const APP_STYLE: CSSProperties = {
  height: "100dvh",
  width: "100dvw",
  display: "grid",
  gridTemplateRows: "minmax(0, 1fr) 32px",
};

const VIEWER_STYLE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  minHeight: 0,
};

const PAGE_AREA_STYLE: CSSProperties = {
  position: "relative",
  flex: 1,
  minHeight: 0,
};

let nativeCursorUpdate = Promise.resolve();
let nativeCursorVersion = 0;

/** IPC を直列化し、マウス移動後に古い非表示要求が適用されないようにする。 */
function syncNativeCursor(hidden: boolean) {
  if (!isTauri()) return;

  const version = ++nativeCursorVersion;
  nativeCursorUpdate = nativeCursorUpdate
    .then(async () => {
      if (version === nativeCursorVersion) {
        await invoke("set_native_cursor_hidden", { hidden });
      }
    })
    .catch((error: unknown) => {
      console.warn("カーソルの表示状態を OS に反映できなかった", error);
    });
}

/**
 * アプリのメインコンポーネント
 */
export function App() {
  const isOpeningRenameView = useAtomValue(isOpeningRenameViewAtom);

  useEventListener();
  useCursorVisibilityController();
  useAppMenu();

  return (
    <main style={APP_STYLE}>
      <div style={VIEWER_STYLE}>
        <ArchiveSortBar />
        <div style={PAGE_AREA_STYLE}>
          <ImageView />
          <TopMenu />
          {
            // 表示時にテキストボックスへフォーカスを当てるために、外部で表示/非表示を切り替えている
            isOpeningRenameView && <RenameBox />
          }
          <Log />
        </div>
      </div>
      <Indicator />
      <ArchiveSortError />
      <ArchiveSortSettings />
    </main>
  );
}

/**
 * カーソル表示を制御するカスタムフック
 */
function useCursorVisibilityController() {
  const store = useStore();

  useLayoutEffect(() => {
    const root = document.documentElement;
    const syncVisibility = () => {
      const hidden = store.get(cursorHideRequestAtom) !== null;
      root.classList.toggle("cursor-hidden", hidden);
      syncNativeCursor(hidden);
    };
    const showCursor = () => store.set(isCursorVisibleAtom, true);
    const handleMouseMove = (event: MouseEvent) => {
      if (shouldShowCursorOnMouseMove(store.get(isCursorVisibleAtom), event)) {
        showCursor();
      }
    };

    const unsubscribe = store.sub(cursorHideRequestAtom, syncVisibility);
    syncVisibility();
    // ページバーのドラッグ処理より先に再表示を判定する。
    document.addEventListener("mousemove", handleMouseMove, true);
    window.addEventListener("blur", showCursor);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove, true);
      window.removeEventListener("blur", showCursor);
      unsubscribe();
      root.classList.remove("cursor-hidden");
      syncNativeCursor(false);
    };
  }, [store]);
}

/**
 * App コンポーネントのイベントリスナーを登録するカスタムフック
 */
function useEventListener() {
  const store = useStore();
  const openSource = useSetAtom(openFileAtom);
  const handleEvent = useSetAtom(handleEventAtom);

  // ファイルがドロップされたときの処理
  const handleDrop = useCallback(
    async (path: string) => {
      if (store.get(appViewMode) === AppViewMode.Image) await openSource(path);
    },
    [openSource, store],
  );

  // ファイルをドロップしたときのリスナーを設定
  useEffect(() => {
    const unlisten = listen<{ paths: string[] }>("tauri://drag-drop", (event) => {
      void handleDrop(event.payload.paths[0]);
    });
    return () => {
      void unlisten.then((f) => f());
    };
  }, [handleDrop]);

  // キー押下のイベントリスナーを設定
  useEffect(() => {
    document.addEventListener("keydown", handleEvent);
    return () => {
      document.removeEventListener("keydown", handleEvent);
    };
  }, [handleEvent]);

  // マウスホイール操作のイベントリスナーを設定
  useEffect(() => {
    document.addEventListener("wheel", handleEvent);
    return () => {
      document.removeEventListener("wheel", handleEvent);
    };
  }, [handleEvent]);

  // マウスクリックのイベントリスナーを設定
  useEffect(() => {
    document.addEventListener("mousedown", handleEvent);
    return () => {
      document.removeEventListener("mousedown", handleEvent);
    };
  }, [handleEvent]);
}
