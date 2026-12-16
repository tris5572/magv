import { listenFileDrop, syncNativeCursor } from "../api/window";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { type CSSProperties, useEffect, useLayoutEffect } from "react";
import { cursorHideRequestAtom, isCursorVisibleAtom, isOpeningRenameViewAtom } from "../atoms/app";
import { handleEventAtom } from "../atoms/event";
import { useAppMenu } from "../hooks/menu";
import { AppEvent } from "../types/event";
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
  const handleEvent = useSetAtom(handleEventAtom);

  useEffect(() => {
    let active = true;
    const unlisten = listenFileDrop(([path]) => {
      if (active && path) void handleEvent({ event: AppEvent.OPEN_FILE, payload: path });
    }).catch((error: unknown) => {
      console.error("ファイルドロップの監視を開始できなかった", error);
    });
    document.addEventListener("keydown", handleEvent);
    document.addEventListener("wheel", handleEvent);
    document.addEventListener("mousedown", handleEvent);
    return () => {
      active = false;
      void unlisten
        .then((stop) => stop?.())
        .catch((error: unknown) => {
          console.error("ファイルドロップの監視を解除できなかった", error);
        });
      document.removeEventListener("keydown", handleEvent);
      document.removeEventListener("wheel", handleEvent);
      document.removeEventListener("mousedown", handleEvent);
    };
  }, [handleEvent]);
}
