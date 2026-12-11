import { useAtomValue } from "jotai";
import {
  ARCHIVE_SORT_HIGHLIGHT_DURATION_MS,
  DEFAULT_ARCHIVE_SORT_ROWS,
  archiveSortListVisibleAtom,
} from "../atoms/archiveSorting";
import { archiveSortHighlightAtom, currentArchiveSortRowsAtom } from "../atoms/source";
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
      style={{ "--archive-sort-highlight-duration": `${ARCHIVE_SORT_HIGHLIGHT_DURATION_MS}ms` }}
      onWheel={(event) => event.stopPropagation()}
    >
      <dl>
        {rows.map(({ key, destination: path }, index) => {
          const name = path?.split("/").filter(Boolean).at(-1) ?? path;
          const isHighlighted = highlight && highlight.key === key;
          // 同じ欄への連続した移動でもアニメーションを最初から再生する。
          const rowKey = isHighlighted ? `${index}-${highlight.id}` : index;
          return (
            <div key={rowKey} title={path} className={isHighlighted ? "is-highlighted" : undefined}>
              <dt>
                <kbd>{key ?? "-"}</kbd>
              </dt>
              <dd>{name ?? "-"}</dd>
            </div>
          );
        })}
      </dl>
    </aside>
  );
}
