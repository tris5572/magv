import { exists } from "../../api/filesystem";
import { atom } from "jotai";
import { $archiveSequenceAtom, $openingSourceAtom, $openingSourcePathAtom } from "./state";
import { $sourceNeighborsAtom } from "./selectors";
import { openFileAtom } from "./open";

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

  // ランダムなファイル選択を規定回数行う
  // ループしているのは、選んだファイルが移動・削除されている可能性があるため
  // 回数を制限しているのは、全ファイルが削除されているような場合に無限ループになるのを防ぐため
  let count = 0;
  while (count < 100) {
    count++;
    const index = Math.floor(Math.random() * list.length);
    const path = list[index];
    if (path !== currentPath && (await exists(path))) {
      await set(openSiblingSourceAtom, path);
      return;
    }
  }
  // TODO: 開けなかった場合にメッセージを表示する
});
