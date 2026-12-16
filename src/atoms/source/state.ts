import { atom, type PrimitiveAtom } from "jotai";
import type { DataSource } from "../../types/data";
import type { ViewImageMode } from "../../types/image";

/** 振り分け後も元のフォルダでの並び順を保ち、各ファイルの実パスだけを更新する。 */
export type ArchiveSequence = { folder: string; paths: string[]; preserveOrder: boolean };
export type ArchiveFile = { path: string; identity: string | null; sequence: ArchiveSequence };

// リネーム中に別のソースを開いても、表示中のページから元の書庫を参照できるようにする。
export type OpenSource = DataSource &
  (
    | { kind: "archive"; archiveFile: PrimitiveAtom<ArchiveFile> }
    | { kind: "directory"; path: string; siblings: string[] }
  );

type LastArchiveMove = { from: string; to: string; identity: string };
export const $lastArchiveMoveAtom = atom<LastArchiveMove | undefined>();
export const $openingSourceAtom = atom<OpenSource | undefined>();

export const $openingArchiveFileAtom = atom((get) => {
  const source = get($openingSourceAtom);
  return source?.kind === "archive" ? source.archiveFile : undefined;
});

export const $archiveSequenceAtom = atom((get) => {
  const file = get($openingArchiveFileAtom);
  return file && get(file).sequence;
});

export const $openingSourcePathAtom = atom((get) => {
  const source = get($openingSourceAtom);
  return source?.kind === "archive" ? get(source.archiveFile).path : source?.path;
});

/** 見開きでは先頭の画像を指す。 */
export const $openingImageIndexAtom = atom(0);

// 次の画像の準備が終わるまでは、Finder と振り分けの対象も表示中のページに合わせる。
type ViewingPage = { image: ViewImageMode; archiveFile: PrimitiveAtom<ArchiveFile> | undefined };
export const $viewingPageAtom = atom<ViewingPage | undefined>();
export const viewingImageAtom = atom((get) => get($viewingPageAtom)?.image);
export const $viewingArchiveFileAtom = atom((get) => get($viewingPageAtom)?.archiveFile);
