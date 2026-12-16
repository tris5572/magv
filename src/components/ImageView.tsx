import { Menu } from "../api/menu";
import { useAtomValue, useSetAtom } from "jotai";
import { type CSSProperties } from "react";
import { pageDirectionAtom } from "../atoms/app";
import { logErrorAtom } from "../atoms/log";
import { handleEventAtom } from "../atoms/event";
import {
  canMoveNextAtom,
  canMovePrevAtom,
  viewingImageAtom,
  canRevealInFinderAtom,
} from "../atoms/source";
import { AppEvent } from "../types/event";
import { SingleImageView } from "./SingleImageView";

/**
 * 画像を表示するコンポーネント
 */
export function ImageView() {
  const viewingImage = useAtomValue(viewingImageAtom);
  const pageDirection = useAtomValue(pageDirectionAtom);
  const createMenu = useContextMenu();
  const logError = useSetAtom(logErrorAtom);

  async function handleContextMenu(event: React.MouseEvent) {
    event.preventDefault();
    let menu: Menu | undefined;
    try {
      menu = await createMenu();
      await menu.popup();
    } catch (error) {
      logError(error, "メニューを表示できなかった");
    } finally {
      await menu
        ?.close()
        .catch((error: unknown) => console.warn("メニューを解放できなかった", error));
    }
  }

  // 画像なし
  if (!viewingImage) {
    return (
      <div style={SINGLE_STYLE} onContextMenu={handleContextMenu}>
        <EmptyMessage />
      </div>
    );
  }

  // 見開き表示
  if (viewingImage?.type === "double") {
    return (
      <div style={getDoubleStyle(pageDirection)} onContextMenu={handleContextMenu}>
        <SingleImageView source={viewingImage?.source1} isHalf justify="left" />
        <SingleImageView source={viewingImage?.source2} isHalf justify="right" />
      </div>
    );
  }

  // 単体表示
  return (
    <div style={SINGLE_STYLE} onContextMenu={handleContextMenu}>
      <SingleImageView source={viewingImage?.source} />
    </div>
  );
}

/** 画像単体表示時のスタイル */
const SINGLE_STYLE: CSSProperties = {
  height: "100%",
  // ルーペの重なり順を画像表示領域内に限定する
  isolation: "isolate",
  overflow: "hidden",
};

/**
 * 見開き表示時のスタイルを返す
 * @param pageDirection ページの開き方向
 */
function getDoubleStyle(pageDirection: "right" | "left"): CSSProperties {
  return {
    height: "100%",
    isolation: "isolate",
    display: "flex",
    flexDirection: pageDirection === "left" ? "row-reverse" : "row",
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  };
}

/** 空のメッセージのスタイル */
const PLACEHOLDER_STYLE: CSSProperties = {
  height: "100%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  textAlign: "center",
  userSelect: "none",
  "-webkit-user-select": "none",
  background: "var(--black-color)",
  color: "color-mix(in srgb, var(--white-color) 50%, transparent)",
  fontSize: "1.6rem",
};

/**
 * 画像を表示していない空のときにメッセージを表示するコンポーネント
 */
function EmptyMessage() {
  return (
    <div style={PLACEHOLDER_STYLE}>
      ファイルをドロップしてください
      <br />
      <br />
      画像をまとめた zip / rar ファイル
      <br />
      画像ファイル
      <br />
      画像が入ったフォルダ
    </div>
  );
}

/**
 * コンテキストメニューを生成するカスタムフック
 */
function useContextMenu() {
  const handleEvent = useSetAtom(handleEventAtom);
  const canMoveNext = useAtomValue(canMoveNextAtom);
  const canMovePrev = useAtomValue(canMovePrevAtom);
  const canRevealInFinder = useAtomValue(canRevealInFinderAtom);

  // 有効/無効の切り替えに、前後ページの有無を反転して使用しているため、開いているかどうかも条件に含めている
  return () =>
    Menu.new({
      items: [
        {
          text: "次のページ",
          action: () => void handleEvent(AppEvent.MOVE_NEXT_PAGE),
          enabled: canMoveNext,
        },
        {
          text: "前のページ",
          action: () => void handleEvent(AppEvent.MOVE_PREV_PAGE),
          enabled: canMovePrev,
        },
        {
          item: "Separator",
        },
        {
          text: "最後のページ",
          action: () => void handleEvent(AppEvent.MOVE_LAST_PAGE),
          enabled: canMoveNext,
        },
        {
          text: "最初のページ",
          action: () => void handleEvent(AppEvent.MOVE_FIRST_PAGE),
          enabled: canMovePrev,
        },
        {
          item: "Separator",
        },
        {
          item: "Fullscreen",
          text: "フルスクリーン",
        },
        {
          item: "Separator",
        },
        {
          text: "Finderで開く",
          enabled: canRevealInFinder,
          action: () => {
            void handleEvent(AppEvent.REVEAL_IN_FINDER);
          },
        },
      ],
    });
}
