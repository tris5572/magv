import { exists } from "../../api/filesystem";
import { atom } from "jotai";
import { $archiveSequenceAtom, $openingSourceAtom, $openingSourcePathAtom } from "./state";
import { $sourceNeighborsAtom } from "./selectors";
import { openFileAtom, requestOpenAtom } from "./open";

const openSiblingSourceAtom = atom(null, async (get, set, path: string | undefined) => {
  const sequence = get($archiveSequenceAtom);
  await set(openFileAtom, path, {
    focusWindow: false,
    archiveSequence: sequence?.preserveOrder ? sequence : undefined,
  });
});

/**
 * 次のデータソースを開く
 */
export const openNextSourceAtom = atom(null, async (get, set) => {
  await set(openSiblingSourceAtom, get($sourceNeighborsAtom).next);
});

/**
 * 前のデータソースを開く
 */
export const openPrevSourceAtom = atom(null, async (get, set) => {
  await set(openSiblingSourceAtom, get($sourceNeighborsAtom).prev);
});

/**
 * 開いているデータソースがあるフォルダ内にある、別のランダムなデータソースを開く
 *
 * - 現在開いているデータソースと同じものは開かない
 * - データソースの数が少なくて極端に運が悪い場合、ごく稀に失敗することがある
 */
export const openRandomSourceAtom = atom(null, async (get, set) => {
  const dataSource = get($openingSourceAtom);
  const currentPath = get($openingSourcePathAtom);
  if (!dataSource || !currentPath) {
    return;
  }
  const sourceList =
    dataSource.kind === "archive"
      ? get(dataSource.archiveFile).sequence.paths
      : dataSource.siblings;

  // アーカイブファイルのリストから、現在開いているファイルを取り除く
  const list = sourceList.filter((path) => path !== currentPath);
  if (list.length === 0) {
    return; // ディレクトリ内が現在のアーカイブのみだった場合は何もしない
  }

  const sequence = get($archiveSequenceAtom);
  await set(
    requestOpenAtom,
    async (isCurrent) => {
      // 削除済みの候補しか残っていない場合も有限回で打ち切る。
      for (let count = 0; count < 100 && isCurrent(); count++) {
        const path = list[Math.floor(Math.random() * list.length)];
        if (await exists(path)) return path;
      }
    },
    { focusWindow: false, archiveSequence: sequence?.preserveOrder ? sequence : undefined },
  );
});
