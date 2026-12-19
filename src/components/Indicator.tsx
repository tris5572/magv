import { useAtomValue, useStore } from "jotai";
import React, { useCallback, useEffect, useRef } from "react";
import { appViewMode, pageDirectionAtom, singleOrDoubleAtom } from "../atoms/app";
import { openingImageIndexAtom } from "../atoms/source";
import { useImageData } from "../hooks/images";

/** コンポーネント全体のラッパーのスタイル */
const CONTAINER_STYLE: React.CSSProperties = {
  width: "100dvw",
  backgroundColor: "transparent",
  height: "32px",
  cursor: "pointer",
  position: "relative",
  userSelect: "none",
  "-webkit-user-select": "none",
};

/** ページ表記のスタイル */
const PAGE_STRING_STYLE: React.CSSProperties = {
  width: "100dvw",
  height: "32px",
  position: "absolute",
  top: 0,
  left: 0,
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  color: "var(--muted)",
  fontSize: "1.3rem",
};

/**
 * 画像のページ位置を表示するインジケーターコンポーネント
 */
export function Indicator() {
  const imageData = useImageData();
  const elementRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);
  const layout = useAtomValue(singleOrDoubleAtom);
  const direction = useAtomValue(pageDirectionAtom);
  const store = useStore();

  const index = imageData.index;
  const list = imageData.list;
  const moveIndex = imageData.moveIndex;

  const last = list.length;
  const pageStr = `${index + 1} / ${last}`;
  const barWidth = last <= 1 ? 0 : (index / (last - 1)) * 100;

  /** 進捗バーの色が付いた部分のスタイル */
  const barStyle: React.CSSProperties = {
    position: "absolute",
    top: 0,
    height: "32px",
    background: "linear-gradient(to bottom, var(--accent) 2px, #7a85ff30 2px)",
    width: `${barWidth}%`,
    right: direction === "left" ? 0 : undefined,
    left: direction === "right" ? 0 : undefined,
  };

  /** クリックまたはドラッグによるページ移動処理のために呼び出されるコールバック */
  const handleMoveEvent = useCallback(
    (e: React.MouseEvent<HTMLDivElement> | MouseEvent) => {
      if (elementRef.current) {
        const clickX = e.clientX;
        const width = elementRef.current.clientWidth;

        const ratio = direction === "left" ? 1 - clickX / width : clickX / width;
        const idx = Math.floor(ratio * list.length);

        if (e.type === "mousemove" && idx === store.get(openingImageIndexAtom)) {
          return;
        }
        void moveIndex(idx);
      }
    },
    [direction, list.length, moveIndex, store],
  );

  /** クリック時に呼び出されるコールバック */
  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      // 左クリックのときだけ移動処理を実行する
      if (e.button === 0) {
        handleMoveEvent(e);
        isDragging.current = true;
      }
    },
    [handleMoveEvent],
  );

  /** ドラッグ中に呼び出されるコールバック */
  const handleDrag = useCallback(
    (e: MouseEvent) => {
      if (isDragging.current) {
        handleMoveEvent(e);
      }
    },
    [handleMoveEvent],
  );

  // 要素の外（ウィンドウ内）でドラッグされたときにページを移動するためのリスナーを追加
  useEffect(() => {
    document.addEventListener("mousemove", handleDrag);
    return () => {
      document.removeEventListener("mousemove", handleDrag);
    };
  }, [handleDrag]);

  // ウィンドウ内でマウスを離したときや、設定画面に切り替わったときにドラッグを解除する。
  useEffect(() => {
    const handleMouseUp = () => {
      isDragging.current = false;
    };
    document.addEventListener("mouseup", handleMouseUp);
    const unsubscribe = store.sub(appViewMode, handleMouseUp);
    return () => {
      document.removeEventListener("mouseup", handleMouseUp);
      unsubscribe();
    };
  }, [store]);

  if (!last)
    return (
      <footer className="standby">
        <span>READY</span>
        <span>
          {direction === "left" ? "右開き" : "左開き"}　 /　{" "}
          {layout === "double" ? "見開き" : "単体"}
        </span>
      </footer>
    );

  return (
    <div style={CONTAINER_STYLE} ref={elementRef} onMouseDown={handleClick}>
      <div style={barStyle}></div>
      <div style={PAGE_STRING_STYLE}>{pageStr}</div>
    </div>
  );
}
