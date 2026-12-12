import { useAtomValue } from "jotai";
import { useState } from "react";
import {
  DEFAULT_ARCHIVE_SORT_ROWS,
  archiveSortListVisibleAtom,
  type ArchiveSortRow,
} from "../atoms/archiveSorting";
import { archiveSortHighlightAtom, currentArchiveSortRowsAtom } from "../atoms/source";
import { formatArchiveSortKey } from "../utils/archiveSortShortcut";
import "./ArchiveSortBar.css";

export function ArchiveSortBar() {
  const visible = useAtomValue(archiveSortListVisibleAtom);
  return visible ? <ArchiveSortDestinationList /> : null;
}

function ArchiveSortDestinationList() {
  const rows = useAtomValue(currentArchiveSortRowsAtom) ?? DEFAULT_ARCHIVE_SORT_ROWS;
  const highlight = useAtomValue(archiveSortHighlightAtom);

  return (
    <aside
      className="archive-sort-bar"
      aria-label="振り分け先"
      onWheel={(event) => event.stopPropagation()}
    >
      <dl>
        {rows.map((row, index) => {
          const isHighlighted = highlight && highlight.key === row.key;
          // 同じ欄への連続した移動でもアニメーションを最初から再生する。
          const rowKey = isHighlighted ? `highlight-${highlight.id}` : index;
          return (
            <ArchiveSortDestination
              key={rowKey}
              row={row}
              expiresAt={isHighlighted ? highlight.expiresAt : undefined}
            />
          );
        })}
      </dl>
    </aside>
  );
}

function ArchiveSortDestination({ row, expiresAt }: { row: ArchiveSortRow; expiresAt?: number }) {
  const { key, destination: path } = row;
  const name = path?.split("/").filter(Boolean).at(-1) ?? path;
  // 再表示時には残り時間から再開し、表示中の再描画では遅延を変えない。
  const [remainingMs] = useState(() =>
    expiresAt === undefined ? undefined : Math.max(0, expiresAt - performance.now()),
  );

  return (
    <div
      title={path}
      style={
        remainingMs === undefined
          ? undefined
          : { "--archive-sort-highlight-duration": `${remainingMs}ms` }
      }
      className={remainingMs === undefined ? undefined : "is-highlighted"}
    >
      <dt>
        <kbd>{key ? formatArchiveSortKey(key) : "-"}</kbd>
      </dt>
      <dd>{name ?? "-"}</dd>
    </div>
  );
}
