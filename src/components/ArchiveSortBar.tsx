import { useAtomValue } from "jotai";
import {
  ARCHIVE_SORT_HIGHLIGHT_DURATION_MS,
  ARCHIVE_SORT_KEYS,
  archiveSortListVisibleAtom,
} from "../atoms/archiveSorting";
import { archiveSortHighlightAtom, currentArchiveSortDestinationsAtom } from "../atoms/source";
import "./ArchiveSortBar.css";

export function ArchiveSortBar() {
  const visible = useAtomValue(archiveSortListVisibleAtom);
  return visible ? <ArchiveSortDestinationList /> : null;
}

function ArchiveSortDestinationList() {
  const destinations = useAtomValue(currentArchiveSortDestinationsAtom);
  const highlight = useAtomValue(archiveSortHighlightAtom);

  return (
    <aside
      className="archive-sort-bar"
      aria-label="振り分け先"
      style={{ "--archive-sort-highlight-duration": `${ARCHIVE_SORT_HIGHLIGHT_DURATION_MS}ms` }}
      onWheel={(event) => event.stopPropagation()}
    >
      <dl>
        {ARCHIVE_SORT_KEYS.map((key) => {
          const path = destinations?.[key];
          const name = path?.split("/").filter(Boolean).at(-1) ?? path;
          const isHighlighted = highlight?.key === key;
          // 同じ欄への連続した移動でもアニメーションを最初から再生する。
          const rowKey = isHighlighted ? `${key}-${highlight.id}` : key;
          return (
            <div key={rowKey} title={path} className={isHighlighted ? "is-highlighted" : undefined}>
              <dt>
                <kbd>{key}</kbd>
              </dt>
              <dd>{name ?? "-"}</dd>
            </div>
          );
        })}
      </dl>
    </aside>
  );
}
