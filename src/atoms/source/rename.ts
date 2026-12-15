import { rename } from "../../api/filesystem";
import { atom } from "jotai";
import { $lastArchiveMoveAtom, $openingSourceAtom } from "./state";
import { runSourcePathOperationAtom, replaceArchivePathAtom } from "./paths";

/** 名前入力と記号付与のどちらでも、画像の親フォルダは変更しない。 */
const renameSourcePathAtom = atom(
  null,
  async (get, set, getNewPath: (path: string) => Promise<string>) => {
    const archiveFile = get($openingSourceAtom)?.archiveFile;
    if (!archiveFile) return;

    const { path } = get(archiveFile);
    const newPath = await getNewPath(path);
    await rename(path, newPath);

    const lastMove = get($lastArchiveMoveAtom);
    if (lastMove?.to === path) set($lastArchiveMoveAtom, { ...lastMove, to: newPath });
    await set(replaceArchivePathAtom, path, newPath, { previousArchive: archiveFile });
  },
);

export const renameSourceAtom = atom(
  null,
  async (_get, set, getNewPath: (path: string) => Promise<string>) => {
    await set(runSourcePathOperationAtom, () => set(renameSourcePathAtom, getNewPath));
  },
);
