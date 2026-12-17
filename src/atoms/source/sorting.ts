import { errorMessage } from "../../utils/error";
import { moveArchive } from "../../api/archive";
import { atom, type Getter } from "jotai";
import {
  ARCHIVE_SORT_HIGHLIGHT_DURATION_MS,
  DEFAULT_ARCHIVE_SORT_ROWS,
  archiveSortConfigAtom,
  type ArchiveSortRow,
  setArchiveSortErrorAtom,
} from "../archiveSorting";
import { clearLogMessageAtom } from "../log";
import {
  $archiveSequenceAtom,
  $lastArchiveMoveAtom,
  $openingArchiveFileAtom,
  $viewingArchiveFileAtom,
} from "./state";
import { $sourceNeighborsAtom } from "./selectors";
import { loadSourceAtom } from "./open";
import {
  $movingArchiveAtom,
  $pendingOpenAtom,
  $renamingArchiveAtom,
  replaceArchivePathAtom,
} from "./paths";

type ArchiveSortHighlight = { folder: string; row: ArchiveSortRow };

const $archiveSortHighlightAtom = atom<{
  id: number;
  active?: ArchiveSortHighlight & { expiresAt: number; timeout: ReturnType<typeof setTimeout> };
}>({ id: 0 });

/** 閲覧中のアーカイブに適用する割り当て。アーカイブを開いていないときは undefined。 */
export const currentArchiveSortRowsAtom = atom((get) => {
  const archiveFile = get($viewingArchiveFileAtom);
  if (!archiveFile) return undefined;
  const { folder } = get(archiveFile).sequence;
  return get(archiveSortConfigAtom)[folder] ?? DEFAULT_ARCHIVE_SORT_ROWS;
});

export const archiveSortHighlightAtom = atom((get) => {
  const { active: highlight, id } = get($archiveSortHighlightAtom);
  const archiveFile = get($viewingArchiveFileAtom);
  if (!highlight || !archiveFile || get(archiveFile).sequence.folder !== highlight.folder)
    return undefined;

  const row = get(currentArchiveSortRowsAtom)?.find((item) =>
    highlight.row.key ? item.key === highlight.row.key : item === highlight.row,
  );
  if (!row || row.destination !== highlight.row.destination) return undefined;
  return { row, id, expiresAt: highlight.expiresAt };
});

type SortTarget = string | ArchiveSortRow;

export function canRunArchiveSort(get: Getter, undo = false) {
  return (
    !get($movingArchiveAtom) &&
    !get($pendingOpenAtom) &&
    !get($renamingArchiveAtom) &&
    (undo || get($openingArchiveFileAtom) === get($viewingArchiveFileAtom))
  );
}

export const archiveSortUndoAtom = atom((get) => {
  const move = get($lastArchiveMoveAtom);
  return move && { from: move.from, to: move.to, enabled: canRunArchiveSort(get, true) };
});

export const archiveSortShortcutAtom = atom(null, async (get, set, target: SortTarget) => {
  const archiveFile = get($openingArchiveFileAtom);
  const undo = target === "0";
  if (!canRunArchiveSort(get, undo)) return;

  const currentFile = archiveFile && get(archiveFile);
  const lastMove = get($lastArchiveMoveAtom);
  let from: string;
  let destination: string;
  let highlight: ArchiveSortHighlight | undefined;
  if (undo) {
    if (!lastMove) return;
    from = lastMove.to;
    destination = lastMove.from;
  } else {
    const rows = get(currentArchiveSortRowsAtom);
    const row = rows?.find((item) =>
      typeof target === "string" ? item.key === target : item === target,
    );
    if (!row) return;
    const targetFolder = row.destination;
    if (!currentFile || !targetFolder) return;

    from = currentFile.path;
    destination = targetFolder.replace(/\/+$/, "") + from.slice(from.lastIndexOf("/"));
    highlight = { folder: currentFile.sequence.folder, row };
  }
  if (!from) return;

  set($movingArchiveAtom, true);
  set(clearLogMessageAtom);
  set(setArchiveSortErrorAtom, undefined);
  try {
    const expectedIdentity = undo ? lastMove?.identity : currentFile?.identity;
    if (!expectedIdentity) throw new Error("閲覧時のアーカイブを確認できない。");
    const { path: to, identity } = await moveArchive({
      source: from,
      destination,
      addSuffix: !undo,
      expectedIdentity,
    });
    set($lastArchiveMoveAtom, undo ? undefined : { from, to, identity });
    set(replaceArchivePathAtom, from, to, { identity });

    const previousHighlight = get($archiveSortHighlightAtom);
    clearTimeout(previousHighlight.active?.timeout);
    if (highlight) {
      const id = previousHighlight.id + 1;
      const expiresAt = performance.now() + ARCHIVE_SORT_HIGHLIGHT_DURATION_MS;
      const timeout = setTimeout(
        () => set($archiveSortHighlightAtom, { id }),
        ARCHIVE_SORT_HIGHLIGHT_DURATION_MS,
      );
      set($archiveSortHighlightAtom, { id, active: { ...highlight, expiresAt, timeout } });
    } else {
      set($archiveSortHighlightAtom, { id: previousHighlight.id });
    }

    const nextPath = undo ? to : get($sourceNeighborsAtom).next;
    if (!nextPath) return;

    const reportOpenError = (error: unknown) => {
      const reason = errorMessage(error);
      const targetName = undo ? "元に戻したアーカイブ" : "次のアーカイブ";
      set(setArchiveSortErrorAtom, `${targetName}を開けなかった。\n${reason}`);
    };
    await set(
      loadSourceAtom,
      nextPath,
      // 取り消し時は元フォルダを再読込し、最新の並びで前後移動する。
      { focusWindow: false, archiveSequence: undo ? undefined : get($archiveSequenceAtom) },
      reportOpenError,
    ).catch(reportOpenError);
  } catch (error) {
    const reason = errorMessage(error);
    set(
      setArchiveSortErrorAtom,
      undo ? `移動を取り消せなかった。\n${reason}` : `移動できなかった。\n${reason}`,
    );
  } finally {
    set($movingArchiveAtom, false);
  }
});
