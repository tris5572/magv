import { nativeWindow } from "../../api/window";
import { atom, type PrimitiveAtom } from "jotai";
import {
  type ArchiveFile,
  $openingArchiveFileAtom,
  $openingSourceAtom,
  $viewingArchiveFileAtom,
} from "./state";
import { archiveFolder } from "./selectors";
import { replaceCachePathAtom } from "./cache";
import { replaceHistoryPathAtom } from "./history";

export const $movingArchiveAtom = atom(false);
type PendingRename = { path: string; file: PrimitiveAtom<ArchiveFile> };
export const $renamingArchiveAtom = atom<PendingRename | undefined>();

// 要求オブジェクトの同一性で最新の操作を判別する。候補の確認中に完了する改名も追跡する。
export const $pendingOpenAtom = atom<{ renaming: PendingRename | undefined } | undefined>();

/** 閲覧元のパスは画像を直接開いた場合でもフォルダを指す。 */
export function updateWindowTitle(path: string) {
  const name = path.replace(/\/+$/, "").split("/").pop();
  if (name) void nativeWindow.setTitle(name).catch(() => {});
}

/** 展開済みの画像と閲覧位置を維持し、ファイルを参照するパスだけを差し替える。 */
export const replaceArchivePathAtom = atom(
  null,
  (
    get,
    set,
    from: string,
    to: string,
    {
      previousArchive,
      identity,
    }:
      | { previousArchive: PrimitiveAtom<ArchiveFile>; identity?: never }
      | { previousArchive?: never; identity: string },
  ) => {
    if (from === to) return;

    const currentSource = get($openingSourceAtom);
    const currentArchive = get($openingArchiveFileAtom);
    const original = currentArchive ? get(currentArchive) : undefined;
    const isCurrent = original?.path === from;
    // 取り消しでは、現在の書庫とは別の書庫のパスだけが変わる場合もある。
    const targets = new Set([previousArchive, currentArchive, get($viewingArchiveFileAtom)]);
    for (const target of targets) {
      if (!target) continue;
      const file = get(target);
      const { sequence } = file;
      const renamed = file.path === from;
      if (!renamed && !sequence.paths.includes(from)) continue;

      const preserveOrder = sequence.preserveOrder || (renamed && identity !== undefined);
      const folder = renamed && !preserveOrder ? archiveFolder(to) : sequence.folder;
      set(target, {
        path: renamed ? to : file.path,
        identity: renamed ? (identity ?? file.identity) : file.identity,
        sequence: {
          folder,
          preserveOrder,
          paths: sequence.paths.map((path) => (path === from ? to : path)),
        },
      });
    }
    set(replaceHistoryPathAtom, from, to);
    set(
      replaceCachePathAtom,
      from,
      to,
      identity,
      currentSource && isCurrent
        ? { images: currentSource.images, identity: original.identity }
        : undefined,
    );
    if (isCurrent) updateWindowTitle(to);
  },
);
