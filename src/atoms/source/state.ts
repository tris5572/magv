import { atom, type PrimitiveAtom } from "jotai";
import { type DataSource } from "../../types/data";
import { type ViewImageMode } from "../../types/image";

export type ArchiveFile = { path: string; identity: string | null; folder: string };
type OpenSource = DataSource & { archiveFile?: PrimitiveAtom<ArchiveFile> };
export type ArchiveSequence = { folder: string; paths: string[]; preserveOrder: boolean };

type LastArchiveMove = { from: string; to: string; identity: string };

/** 振り分け後は、移動元での位置を保ったまま各ファイルの実パスを更新する。 */
export const $archiveSequenceAtom = atom<ArchiveSequence | undefined>();
export const $lastArchiveMoveAtom = atom<LastArchiveMove | undefined>();

/** 開いているデータソースを保持する atom */
export const $openingSourceAtom = atom<OpenSource | undefined>(undefined);

/**
 * 表示している画像ファイルのインデックスを保持する atom
 *
 * 見開き(2枚)表示時は、若い方のインデックス
 */
export const $openingImageIndexAtom = atom<number>(0);

/**
 * 現在開いているデータソースのパスを保持する atom
 *
 * 何も開いていない初期状態では `undefined`
 */
export const $openingSourcePathAtom = atom<string | undefined>();

export const $folderNeighborsAtom = atom<{ prev?: string; next?: string }>({});

// 次の画像の準備が終わるまでは、Finder と振り分けの対象も表示中のページに合わせる。
type ViewingPage = { image: ViewImageMode; archiveFile: PrimitiveAtom<ArchiveFile> | undefined };
export const $viewingPageAtom = atom<ViewingPage | undefined>();
export const viewingImageAtom = atom((get) => get($viewingPageAtom)?.image);
export const $viewingArchiveFileAtom = atom((get) => get($viewingPageAtom)?.archiveFile);
