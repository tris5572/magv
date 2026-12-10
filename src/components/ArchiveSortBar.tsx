import { useAtomValue } from "jotai";
import { ARCHIVE_SORT_KEYS, archiveSortListVisibleAtom } from "../atoms/archiveSorting";
import { currentArchiveSortDestinationsAtom } from "../atoms/source";
import "./ArchiveSortBar.css";

export function ArchiveSortBar() {
  const visible = useAtomValue(archiveSortListVisibleAtom);
  return visible ? <ArchiveSortDestinationList /> : null;
}

function ArchiveSortDestinationList() {
  const destinations = useAtomValue(currentArchiveSortDestinationsAtom);

  return (
    <aside
      className="archive-sort-bar"
      aria-label="振り分け先"
      onWheel={(event) => event.stopPropagation()}
    >
      <dl>
        {ARCHIVE_SORT_KEYS.map((key) => {
          const path = destinations?.[key];
          const name = path?.split("/").filter(Boolean).at(-1) ?? path;
          return (
            <div key={key} title={path}>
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
