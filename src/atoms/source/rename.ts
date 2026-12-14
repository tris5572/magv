import { rename } from "@tauri-apps/plugin-fs";
import { atom } from "jotai";
import { $lastArchiveMoveAtom, $openingSourceAtom, $openingSourcePathAtom } from "./state";
import {
  runSourcePathOperationAtom,
  updateOpeningSourcePathAtom,
  replaceArchivePathAtom,
} from "./paths";

/**
 * 開いているデータソースをリネームする atom
 *
 * TODO: フォルダを開いているときにリネーム可能とする。現状、リネーム後の名前生成処理で拡張子がない場合が不正となるため、event.ts でリネーム不可としている。
 */
const renameSourcePathAtom = atom(
  null,
  async (get, set, getNewPath: (path: string) => Promise<string>) => {
    const source = get($openingSourceAtom);
    const archiveFile = source?.archiveFile;
    const path = archiveFile ? get(archiveFile).path : get($openingSourcePathAtom);
    if (!path) return;

    const newPath = await getNewPath(path);
    await rename(path, newPath);

    if (archiveFile) {
      const lastMove = get($lastArchiveMoveAtom);
      if (lastMove?.to === path) set($lastArchiveMoveAtom, { ...lastMove, to: newPath });
      await set(replaceArchivePathAtom, path, newPath, { previousArchive: archiveFile });
    } else if (source === get($openingSourceAtom)) {
      await set(updateOpeningSourcePathAtom, newPath);
    }
  },
);

export const renameSourceAtom = atom(
  null,
  async (_get, set, getNewPath: (path: string) => Promise<string>) => {
    await set(runSourcePathOperationAtom, () => set(renameSourcePathAtom, getNewPath));
  },
);
