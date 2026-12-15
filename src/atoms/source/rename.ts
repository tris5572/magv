import { rename } from "../../api/filesystem";
import { atom } from "jotai";
import { $lastArchiveMoveAtom, $openingArchiveFileAtom } from "./state";
import {
  $movingArchiveAtom,
  $renamingArchiveAtom,
  $pendingOpenAtom,
  replaceArchivePathAtom,
} from "./paths";

/** 名前入力と記号付与のどちらでも、画像の親フォルダは変更しない。 */
export const renameSourceAtom = atom(
  null,
  async (get, set, getNewPath: (path: string) => Promise<string>) => {
    if (get($movingArchiveAtom) || get($renamingArchiveAtom) || get($pendingOpenAtom)) return;
    const archiveFile = get($openingArchiveFileAtom);
    if (!archiveFile) return;

    const { path } = get(archiveFile);
    set($renamingArchiveAtom, { path, file: archiveFile });
    try {
      const newPath = await getNewPath(path);
      await rename(path, newPath);

      const lastMove = get($lastArchiveMoveAtom);
      if (lastMove?.to === path) set($lastArchiveMoveAtom, { ...lastMove, to: newPath });
      set(replaceArchivePathAtom, path, newPath, { previousArchive: archiveFile });
    } finally {
      set($renamingArchiveAtom, undefined);
    }
  },
);
