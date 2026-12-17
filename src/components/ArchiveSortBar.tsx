import { handleEventAtom } from "../atoms/event";
import { ARCHIVE_SORT_ACTIONS, AppEvent } from "../types/event";
import { useAtomValue, useSetAtom } from "jotai";
import { useState, type KeyboardEvent, type MouseEvent } from "react";
import {
  DEFAULT_ARCHIVE_SORT_ROWS,
  archiveSortListVisibleAtom,
  type ArchiveSortRow,
} from "../atoms/archiveSorting";
import { appViewMode, isOpeningRenameViewAtom } from "../atoms/app";
import { AppViewMode } from "../types/app";
import {
  archiveSortUndoAtom,
  archiveSortHighlightAtom,
  currentArchiveSortRowsAtom,
} from "../atoms/source";
import { formatArchiveSortKey } from "../utils/archiveSortShortcut";
import "./ArchiveSortBar.css";

export function ArchiveSortBar() {
  const visible = useAtomValue(archiveSortListVisibleAtom);
  return visible ? <ArchiveSortDestinationList /> : null;
}

function ArchiveSortDestinationList() {
  const rows = useAtomValue(currentArchiveSortRowsAtom) ?? DEFAULT_ARCHIVE_SORT_ROWS;
  const highlight = useAtomValue(archiveSortHighlightAtom);

  const handleEvent = useSetAtom(handleEventAtom);
  const view = useAtomValue(appViewMode);
  const renaming = useAtomValue(isOpeningRenameViewAtom);

  const undo = useAtomValue(archiveSortUndoAtom);
  const disabled = renaming || view !== AppViewMode.Image;

  if (rows.length === 0 && !undo) return null;

  function buttonProps(payload: ArchiveSortRow | "0") {
    return {
      onClick: () => void handleEvent({ event: AppEvent.SORT_ARCHIVE, payload }),
      onMouseDown: (event: MouseEvent<HTMLButtonElement>) => event.preventDefault(),
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
        if (event.key === " " || event.key === "Enter") {
          event.stopPropagation();
          if (event.repeat) event.preventDefault();
        }
      },
    };
  }

  return (
    <aside
      className="archive-sort-bar"
      aria-label="振り分け先"
      onWheel={(event) => event.stopPropagation()}
    >
      <div>
        {rows.map((row, index) => {
          const isHighlighted = highlight && highlight.row === row;
          // 同じ欄への連続した移動でもアニメーションを最初から再生する。
          const rowKey = isHighlighted ? `highlight-${highlight.id}` : index;
          return (
            <button
              type="button"
              key={index}
              disabled={disabled || (!row.destination && !row.action)}
              {...buttonProps(row)}
              title={row.action ? ARCHIVE_SORT_ACTIONS[row.action] : row.destination}
            >
              <ArchiveSortDestination
                key={rowKey}
                row={row}
                expiresAt={isHighlighted ? highlight.expiresAt : undefined}
              />
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="archive-sort-undo"
        disabled={disabled || !undo?.enabled}
        aria-label="移動取消（直前の振り分けを取り消す）"
        title={undo ? `${undo.to} を ${undo.from} に戻す` : "取り消せる振り分けはありません"}
        {...buttonProps("0")}
      >
        <span>
          <kbd>0</kbd>
          <span>移動取消</span>
        </span>
      </button>
    </aside>
  );
}

function ArchiveSortDestination({ row, expiresAt }: { row: ArchiveSortRow; expiresAt?: number }) {
  const { key, destination: path } = row;
  const name = row.action
    ? ARCHIVE_SORT_ACTIONS[row.action]
    : (path?.split("/").filter(Boolean).at(-1) ?? path);
  // 再表示時には残り時間から再開し、表示中の再描画では遅延を変えない。
  const [remainingMs] = useState(() =>
    expiresAt === undefined ? undefined : Math.max(0, expiresAt - performance.now()),
  );

  return (
    <span
      style={
        remainingMs === undefined
          ? undefined
          : { "--archive-sort-highlight-duration": `${remainingMs}ms` }
      }
      className={remainingMs === undefined ? undefined : "is-highlighted"}
    >
      <kbd>{key ? formatArchiveSortKey(key) : "-"}</kbd>
      <span>{name ?? "-"}</span>
    </span>
  );
}
