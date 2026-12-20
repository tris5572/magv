import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useState } from "react";
import {
  appViewMode,
  isCursorVisibleAtom,
  isSlideshowRunningAtom,
  pageDirectionAtom,
  singleOrDoubleAtom,
  slideshowIntervalAtom,
} from "../atoms/app";
import { handleEventAtom } from "../atoms/event";
import { viewingImageAtom } from "../atoms/source";
import { useSlideshow } from "../hooks/useSlideshow";
import "./TopMenu.css";
import { AppViewMode } from "../types/app";
import { AppEvent } from "../types/event";

/**
 * 画面上部に表示する挙動切替メニューのコンポーネント
 *
 * 上部端にマウスを当てることで表示される
 */
export function TopMenu() {
  const [isVisible, setIsVisible] = useState(false);

  const empty = !useAtomValue(viewingImageAtom);
  const setView = useSetAtom(appViewMode);
  const showCursor = useSetAtom(isCursorVisibleAtom);

  return (
    <div
      className={empty ? "toolbar home" : "toolbar reader"}
      onMouseEnter={() => setIsVisible(true)}
      onMouseLeave={() => setIsVisible(false)}
    >
      {empty && (
        <div className="brand">
          <img src="/magv.svg" alt="" />
          magv
        </div>
      )}
      {(empty || isVisible) && (
        <div className="controls">
          <SingleDoubleSwitcher />
          <PageDirectionSwitcher />
          <SlideshowController />
          <button
            type="button"
            title="設定"
            aria-label="設定"
            onClick={() => {
              showCursor(true);
              setView(AppViewMode.Setting);
            }}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M10 2h4l.7 2.5 2 .95 2.6-.6 2 3.5-1.8 2v3.3l1.8 2-2 3.5-2.6-.6-2 .95L14 22h-4l-.7-2.5-2-.95-2.6.6-2-3.5 1.8-2v-3.3l-1.8-2 2-3.5 2.6.6 2-.95Z" />
              <circle cx="12" cy="12" r="3.5" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * 見開き表示を切り替えるコンポーネント
 */
function SingleDoubleSwitcher() {
  const [singleOrDouble, setSingleOrDouble] = useAtom(singleOrDoubleAtom);
  const handleEvent = useSetAtom(handleEventAtom);

  return (
    <div className="switcher">
      <IconButton
        src="/page-view-1.svg"
        label="単体"
        onClick={() => {
          setSingleOrDouble("single");
          void handleEvent(AppEvent.UPDATE_PAGE);
        }}
        variant={singleOrDouble === "single" ? "selected" : "unselected"}
      />
      <IconButton
        src="/page-view-2.svg"
        label="見開き"
        onClick={() => {
          setSingleOrDouble("double");
          void handleEvent(AppEvent.UPDATE_PAGE);
        }}
        variant={singleOrDouble === "double" ? "selected" : "unselected"}
      />
    </div>
  );
}

/**
 * ページの方向を切り替えるコンポーネント
 */
function PageDirectionSwitcher() {
  const [pageDirection, setPageDirection] = useAtom(pageDirectionAtom);
  const handleEvent = useSetAtom(handleEventAtom);

  return (
    <div className="switcher">
      <IconButton
        src="/page-direction-left.svg"
        label="右開き"
        onClick={() => {
          setPageDirection("left");
          void handleEvent(AppEvent.UPDATE_PAGE);
        }}
        variant={pageDirection === "left" ? "selected" : "unselected"}
      />
      <IconButton
        src="/page-direction-right.svg"
        label="左開き"
        onClick={() => {
          setPageDirection("right");
          void handleEvent(AppEvent.UPDATE_PAGE);
        }}
        variant={pageDirection === "right" ? "selected" : "unselected"}
      />
    </div>
  );
}

/**
 * スライドショーのコントローラーのコンポーネント
 */
function SlideshowController() {
  const { start, stop } = useSlideshow();
  const isSlideshowRunning = useAtomValue(isSlideshowRunningAtom);
  const isImageViewing = !!useAtomValue(viewingImageAtom);
  const [interval, setInterval] = useAtom(slideshowIntervalAtom);

  return (
    <div className="switcher playback">
      <IconButton
        src={isSlideshowRunning ? "/player-stop.svg" : "/player-play.svg"}
        label={isSlideshowRunning ? "再生停止" : "自動再生"}
        onClick={() => (isSlideshowRunning ? stop() : start())}
        variant={isImageViewing ? "normal" : "disabled"}
      />
      <label title="自動再生の間隔">
        <input
          type="number"
          value={interval / 1000}
          onChange={(e) => setInterval(Number(e.currentTarget.value) * 1000)}
          min={0.1}
          step={0.1}
          max={100000}
          aria-label="自動再生の間隔（秒）"
        />{" "}
        秒
      </label>
    </div>
  );
}

function IconButton({
  src,
  label,
  variant,
  onClick,
}: {
  src: string;
  label: string;
  variant: "normal" | "disabled" | "selected" | "unselected";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={variant === "selected" ? true : variant === "unselected" ? false : undefined}
      disabled={variant === "disabled"}
      onClick={onClick}
    >
      <img src={src} alt="" />
      <span>{label}</span>
    </button>
  );
}
