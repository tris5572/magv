import { useAtomValue } from "jotai";
import { ARCHIVE_SORT_KEYS, archiveSortSidebarVisibleAtom } from "../atoms/archiveSorting";
import { currentArchiveSortDestinationsAtom } from "../atoms/source";
import "./ArchiveSortSidebar.css";

const SCROLL_KEYS = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "];

export function ArchiveSortSidebar() {
  const visible = useAtomValue(archiveSortSidebarVisibleAtom);
  return visible ? <ArchiveSortDestinationList /> : null;
}

function ArchiveSortDestinationList() {
  const destinations = useAtomValue(currentArchiveSortDestinationsAtom);
  const registeredKeys = ARCHIVE_SORT_KEYS.filter((key) => destinations?.[key]);

  return (
    <aside
      className="archive-sort-sidebar"
      aria-labelledby="archive-sort-sidebar-title"
      tabIndex={registeredKeys.length > 0 ? 0 : undefined}
      onKeyDown={(event) => {
        const { scrollHeight, clientHeight } = event.currentTarget;
        if (scrollHeight > clientHeight && SCROLL_KEYS.includes(event.key)) {
          event.stopPropagation();
        }
      }}
      onWheel={(event) => event.stopPropagation()}
    >
      <h2 id="archive-sort-sidebar-title">振り分け先</h2>
      {registeredKeys.length === 0 ? (
        <p>{destinations ? "移動先が設定されていない" : "アーカイブを開くと表示される"}</p>
      ) : (
        <dl>
          {registeredKeys.map((key) => (
            <div key={key}>
              <dt>
                <kbd>{key}</kbd>
              </dt>
              <dd>{destinations?.[key]}</dd>
            </div>
          ))}
        </dl>
      )}
    </aside>
  );
}
