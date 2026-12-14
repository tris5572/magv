import { getCurrentWindow } from "@tauri-apps/api/window";
import { atom, type PrimitiveAtom } from "jotai";
import { dirFromPath } from "../../utils/files";
import { appModeAtom } from "../app";
import {
  type ArchiveFile,
  $archiveSequenceAtom,
  $openingSourceAtom,
  $viewingArchiveFileAtom,
  $openingSourcePathAtom,
} from "./state";
import { archiveFolder } from "./selectors";
import { replaceCachePathAtom } from "./cache";
import { replaceHistoryPathAtom } from "./history";

export const $movingArchiveAtom = atom(false);
export const $sourcePathOperationsAtom = atom(0);

export const runSourcePathOperationAtom = atom(
  null,
  async (get, set, operation: () => Promise<void>) => {
    if (get($movingArchiveAtom)) return;
    set($sourcePathOperationsAtom, (count) => count + 1);
    try {
      await operation();
    } finally {
      set($sourcePathOperationsAtom, (count) => count - 1);
    }
  },
);

/**
 * 現在開いているデータソースのパスをセットする atom
 *
 * データソースを新たに開いたときと、名前を変更したときに呼び出す際の共通処理として、以下の処理を行う
 *
 * - 保持しているパス情報の更新
 * - ウィンドウタイトルの更新
 *
 * 呼び出し前に、開いているデータソースの種類をセットしておく必要がある
 */
export const updateOpeningSourcePathAtom = atom(null, async (get, set, path: string) => {
  const appMode = get(appModeAtom);

  set($openingSourcePathAtom, path);

  if (appMode === "archive") {
    // アーカイブのファイル名をウィンドウのタイトルに設定
    const archiveName = path.split("/").pop();
    if (archiveName) {
      void getCurrentWindow()
        .setTitle(archiveName)
        .catch(() => {});
    }
  } else {
    // ディレクトリ名をウィンドウのタイトルに設定
    const dirPath = await dirFromPath(path);
    const dirName = dirPath.split("/").pop();
    if (dirName) {
      void getCurrentWindow().setTitle(dirName);
    }
  }
});

/** 展開済みの画像と閲覧位置を維持し、ファイルを参照するパスだけを差し替える。 */
export const replaceArchivePathAtom = atom(
  null,
  async (
    get,
    set,
    from: string,
    to: string,
    {
      previousArchive,
      identity,
    }: { previousArchive?: PrimitiveAtom<ArchiveFile>; identity?: string },
  ) => {
    if (from === to) return;

    const currentSource = get($openingSourceAtom);
    const currentArchive = currentSource?.archiveFile;
    const original = currentArchive ? get(currentArchive) : undefined;
    const isCurrent = original?.path === from;
    const sequence = get($archiveSequenceAtom);
    for (const target of [previousArchive, currentArchive, get($viewingArchiveFileAtom)]) {
      if (!target) continue;
      const file = get(target);
      if (file.path !== from) continue;
      // 振り分け時と、元の並び順で閲覧中のリネームでは、元フォルダの割り当てを維持する。
      const folder =
        identity !== undefined || sequence?.preserveOrder ? file.folder : archiveFolder(to);
      set(target, { path: to, identity: identity ?? file.identity, folder });
    }

    if (sequence?.paths.includes(from)) {
      set($archiveSequenceAtom, {
        ...sequence,
        paths: sequence.paths.map((path) => (path === from ? to : path)),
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
    if (isCurrent) await set(updateOpeningSourcePathAtom, to);
  },
);
