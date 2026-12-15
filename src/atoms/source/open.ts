import { nativeWindow } from "../../api/window";
import { atom } from "jotai";
import { type LoadedArchive } from "../../utils/archiveCache";
import { dirFromPath, getFileList, getPathKind, parentDirPath } from "../../utils/files";
import { isOpeningRenameViewAtom, stopSlideshowAtom } from "../app";
import { addLogMessageAtom, clearLogMessageAtom } from "../log";
import {
  type ArchiveFile,
  type ArchiveSequence,
  type OpenSource,
  $openingSourceAtom,
} from "./state";
import { $sourceNeighborsAtom, archiveFolder } from "./selectors";
import { loadArchiveImagesAtom, preloadArchiveImagesAtom } from "./cache";
import { addRecentSourcePathAtom, lastOpenIndexAtom } from "./history";
import { moveIndexAtom } from "./page";
import {
  $renamingArchiveAtom,
  $pendingOpenAtom,
  $movingArchiveAtom,
  updateWindowTitle,
} from "./paths";

type OpenFileOptions = { focusWindow?: boolean; archiveSequence?: ArchiveSequence };

/**
 * アーカイブファイル(zip / rar) またはフォルダを開く atom
 *
 * - アーカイブファイルの場合、渡されたパス(ローカル)のファイルを解凍し、画像ファイルのデータ (Blob) を取得する
 * - フォルダ/画像の場合、当該フォルダをそのまま開く
 *
 * 過去に開いた履歴があれば最後に開いていたページを、そうでなければ最初のページを表示する
 */
export const loadSourceAtom = atom(
  null,
  async (
    get,
    set,
    path: string,
    { focusWindow = true, archiveSequence }: OpenFileOptions,
    reportArchiveError: (error: unknown) => void = (error) => {
      set(addLogMessageAtom, error instanceof Error ? error.message : String(error));
    },
  ) => {
    // 振り分け後の読み込みは移動中の排他制御下で実行される。
    const request = get($pendingOpenAtom);
    const renaming = request?.renaming;
    const isCurrent = () =>
      get($pendingOpenAtom) === request &&
      (renaming?.path !== path || get(renaming.file).path === path);
    const kind = await getPathKind(path);
    if (!isCurrent()) return;

    let source: OpenSource;
    let openingSourcePath = path;
    if (kind === "archive") {
      let archive: LoadedArchive;
      try {
        const loaded = await set(loadArchiveImagesAtom, path);
        if (!loaded?.images.length) throw new Error("表示可能な画像がない");
        archive = loaded;
      } catch (error) {
        if (isCurrent()) reportArchiveError(error);
        return;
      }

      if (!isCurrent()) return;
      let sequence = archiveSequence ?? {
        folder: archiveFolder(path),
        paths: await getFileList(path, "archive"),
        preserveOrder: false,
      };
      if (!isCurrent()) return;
      // 一覧取得中にリネームが完了したら、古い名前で履歴や前後の移動先を上書きしない。
      if (renaming) {
        const renamedPath = get(renaming.file).path;
        if (renamedPath !== renaming.path) {
          sequence = {
            ...sequence,
            paths: sequence.paths.map((item) => (item === renaming.path ? renamedPath : item)),
          };
        }
      }
      source = {
        kind: "archive",
        images: archive.images,
        archiveFile: atom<ArchiveFile>({ path, identity: archive.identity, sequence }),
      };
    } else {
      const files = await getFileList(path, "image");
      if (!isCurrent() || files.length === 0) return;

      const parent = await parentDirPath(path);
      const siblings = parent != undefined ? await getFileList(parent, "directory") : [];
      // 画像を直接開いたときも、履歴はフォルダ単位で保持する。
      if (kind === "image") openingSourcePath = await dirFromPath(path);
      source = {
        kind: "directory",
        path: openingSourcePath,
        siblings,
        images: files.map((name) => ({ name, source: name, orientation: undefined })),
      };
    }

    // 未対応のファイルを開いた場合は従来どおり、履歴に元のパスを残しタイトルに親フォルダを使う。
    const titlePath = kind === undefined ? await dirFromPath(path) : openingSourcePath;
    if (!isCurrent()) return;
    set($openingSourceAtom, source);
    updateWindowTitle(titlePath);
    set(addRecentSourcePathAtom, openingSourcePath);
    set(stopSlideshowAtom); // スライドショーを停止する

    if (focusWindow) {
      void nativeWindow.setFocus().catch(() => {
        // フォーカスを取得できなくても、ファイルは開く。
      });
    }

    if (source.kind === "archive") {
      const { prev, next } = get($sourceNeighborsAtom);
      set(preloadArchiveImagesAtom, [prev, next]);
    }

    // リネームビューを閉じる
    // リネームビューを開いている状態で、テキストフィールドからフォーカスを外してアーカイブ移動（カーソル上下）したとき、
    // テキストフィールドの内容と実際のファイルとの紐付けがゴチャゴチャになるので、一旦閉じる
    set(isOpeningRenameViewAtom, false);

    // 当該アーカイブを最後に開いていたときのインデックスを取得。初めて開く場合は 0
    let index = get(lastOpenIndexAtom);
    // 画像を直接指定して開いた場合は、そのインデックス
    if (kind === "image") {
      const idx = source.images.findIndex((image) => image.source === path);
      if (idx !== -1) {
        index = idx;
      }
    }

    // ページを表示
    await set(moveIndexAtom, { index });
  },
);

// ランダム移動は候補の存在確認を始めた時点で要求順を確定する。
type ResolvePath = (isCurrent: () => boolean) => Promise<string | undefined>;

export const requestOpenAtom = atom(
  null,
  async (get, set, target: string | ResolvePath, options: OpenFileOptions) => {
    if (get($movingArchiveAtom)) return;
    const request = { renaming: get($renamingArchiveAtom) };
    set($pendingOpenAtom, request);
    const isCurrent = () => get($pendingOpenAtom) === request;
    let path: string | undefined;
    try {
      path = typeof target === "string" ? target : await target(isCurrent);
      if (!path || !isCurrent()) return;
      set(clearLogMessageAtom);
      await set(loadSourceAtom, path, options);
    } catch (error) {
      const { renaming } = request;
      if (renaming && renaming.path === path && get(renaming.file).path !== path) return;
      if (isCurrent()) throw error;
    } finally {
      if (isCurrent()) set($pendingOpenAtom, undefined);
    }
  },
);

export const openFileAtom = atom(
  null,
  async (_get, set, path: string | undefined, options: OpenFileOptions = {}) => {
    if (path) await set(requestOpenAtom, path, options);
  },
);
