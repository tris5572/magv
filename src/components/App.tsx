import { listen } from "@tauri-apps/api/event";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { type CSSProperties, useCallback, useEffect, useLayoutEffect } from "react";
import { isCursorVisibleAtom, isOpeningRenameViewAtom } from "../atoms/app";
import { handleEventAtom } from "../atoms/event";
import { openFileAtom } from "../atoms/source";
import { useAppMenu } from "../hooks/menu";
import { shouldShowCursorOnMouseMove } from "../utils/event";
import { ImageView } from "./ImageView";
import { Indicator } from "./Indicator";
import { Log } from "./Log";
import { RenameBox } from "./RenameBox";
import { TopMenu } from "./TopMenu";

const APP_STYLE: CSSProperties = {
  height: "100dvh",
  width: "100dvw",
  display: "grid",
  gridTemplateRows: "1fr 32px",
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
      <ImageView />
      <TopMenu />
      <Indicator />
      {
        // 表示時にテキストボックスへフォーカスを当てるために、外部で表示/非表示を切り替えている
        isOpeningRenameView && <RenameBox />
      }
      <Log />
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
      root.classList.toggle("cursor-hidden", !store.get(isCursorVisibleAtom));
    };
    const handleMouseMove = (event: MouseEvent) => {
      if (shouldShowCursorOnMouseMove(store.get(isCursorVisibleAtom), event)) {
        store.set(isCursorVisibleAtom, true);
      }
    };

    const unsubscribe = store.sub(isCursorVisibleAtom, syncVisibility);
    syncVisibility();
    // ページバーのドラッグ処理より先に再表示を判定する。
    document.addEventListener("mousemove", handleMouseMove, true);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove, true);
      unsubscribe();
      root.classList.remove("cursor-hidden");
    };
  }, [store]);
}

/**
 * App コンポーネントのイベントリスナーを登録するカスタムフック
 */
function useEventListener() {
  const openSource = useSetAtom(openFileAtom);
  const handleEvent = useSetAtom(handleEventAtom);

  // ファイルがドロップされたときの処理
  const handleDrop = useCallback(
    async (path: string) => {
      await openSource(path);
    },
    [openSource],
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
