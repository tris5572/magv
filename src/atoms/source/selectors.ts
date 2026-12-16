import { atom } from "jotai";
import { getFileNameRemovedExtension } from "../../utils/files";
import {
  $openingArchiveFileAtom,
  $openingSourceAtom,
  $openingImageIndexAtom,
  $openingSourcePathAtom,
  viewingImageAtom,
} from "./state";

// 未選択時の操作モードは従来どおり archive とする。
export const appModeAtom = atom((get) =>
  get($openingSourceAtom)?.kind === "directory" ? "image" : "archive",
);

export const $sourceNeighborsAtom = atom((get) => {
  const source = get($openingSourceAtom);
  if (!source) return {};
  if (source.kind === "directory") {
    const { siblings, path } = source;
    const index = siblings.indexOf(path);
    return index === -1 ? {} : { prev: siblings[index - 1], next: siblings[index + 1] };
  }
  const { path: current, sequence } = get(source.archiveFile);
  const { paths, folder, preserveOrder } = sequence;
  const index = current ? paths.indexOf(current) : -1;
  if (index === -1) return {};

  // 移動済みの項目は現在位置や取り消しのために残し、前後を探すときだけ飛ばす。
  function neighbor(step: -1 | 1) {
    for (let i = index + step; i >= 0 && i < paths.length; i += step) {
      const path = paths[i];
      if (!preserveOrder || archiveFolder(path) === folder) return path;
    }
  }
  return { prev: neighbor(-1), next: neighbor(1) };
});

export function archiveFolder(path: string) {
  return path.slice(0, path.lastIndexOf("/")).replace(/\/+$/, "") || "/";
}

/** 振り分けの基準となるフォルダ、または画像を閲覧中のフォルダ。 */
export const openingFolderPathAtom = atom((get) => {
  const archiveFile = get($openingArchiveFileAtom);
  if (archiveFile) return get(archiveFile).sequence.folder;

  const path = get($openingSourcePathAtom);
  return path ? path.replace(/\/+$/, "") || "/" : undefined;
});

/**
 * データソースを開いているかどうかを取得する atom
 */
export const isOpenSourceAtom = atom((get) => {
  return get($openingSourceAtom) !== undefined;
});

/**
 * データソース内の画像ファイルの一覧を取得する atom
 */
export const imageListAtom = atom((get) => {
  const dataSource = get($openingSourceAtom);
  if (!dataSource) {
    return [];
  }
  const files = dataSource.images.map((v) => v.name);
  return files;
});

/**
 * 最初のページを表示しているかどうかを取得する atom
 *
 * データソースを開いていないときは false を返す
 */
export const isFirstPageAtom = atom((get) => {
  if (!get(isOpenSourceAtom)) {
    return false;
  }
  const index = get($openingImageIndexAtom);
  return index === 0;
});

/**
 * 最後のページを表示しているかどうかを取得する atom
 *
 * データソースを開いていないときは false を返す
 */
export const isLastPageAtom = atom((get) => {
  if (!get(isOpenSourceAtom)) {
    return false;
  }
  const imageList = get(imageListAtom);
  const index = get($openingImageIndexAtom);
  // 最後の画像を1枚のみ表示している場合は true
  if (index === imageList.length - 1) {
    return true;
  }
  // 最後の2枚より前を表示している場合は false
  if (index < imageList.length - 2) {
    return false;
  }
  // 最後から2枚目をインデックスが示しているとき、見開き表示かどうかを加味して判定
  const imageProperty = get(viewingImageAtom);
  // 一応、画像情報がないときは false を返しておく
  if (!imageProperty) {
    return false;
  }
  return imageProperty.type === "double";
});

export const canMovePrevAtom = atom((get) => get(isOpenSourceAtom) && !get(isFirstPageAtom));
export const canMoveNextAtom = atom((get) => get(isOpenSourceAtom) && !get(isLastPageAtom));

/**
 * データソース内で開いている画像のインデックスを取得する atom
 */
export const openingImageIndexAtom = atom((get) => {
  return get($openingImageIndexAtom);
});

/**
 * 開いているデータソースのパスから、拡張子を取り除いた名前を取得する atom
 */
export const openingSourcePathWithoutExtension = atom((get) => {
  const path = get($openingSourcePathAtom);
  if (!path) {
    return "";
  }
  return getFileNameRemovedExtension(path);
});

/**
 * 前のアーカイブファイル名（拡張子なし）を取得する atom
 */
export const prevSourceNameWithoutExtensionAtom = atom((get) => {
  const path = get($sourceNeighborsAtom).prev;
  if (!path) {
    return "";
  }
  return getFileNameRemovedExtension(path);
});

/**
 * 次のアーカイブファイル名（拡張子なし）を取得する atom
 */
export const nextSourceNameWithoutExtensionAtom = atom((get) => {
  const path = get($sourceNeighborsAtom).next;
  if (!path) {
    return "";
  }
  return getFileNameRemovedExtension(path);
});
