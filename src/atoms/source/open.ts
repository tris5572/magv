import { getCurrentWindow } from "@tauri-apps/api/window";
import { atom } from "jotai";
import { type LoadedArchive } from "../../utils/archiveCache";
import { dirFromPath, getFileList, getPathKind, parentDirPath } from "../../utils/files";
import { appModeAtom, isOpeningRenameViewAtom, stopSlideshowAtom } from "../app";
import { addLogMessageAtom, clearLogMessageAtom } from "../log";
import {
  type ArchiveFile,
  type ArchiveSequence,
  $archiveSequenceAtom,
  $openingSourceAtom,
  $folderNeighborsAtom,
} from "./state";
import { $sourceNeighborsAtom, archiveFolder } from "./selectors";
import { loadArchiveImagesAtom, preloadArchiveImagesAtom } from "./cache";
import { addRecentSourcePathAtom, lastOpenIndexAtom } from "./history";
import { moveIndexAtom } from "./page";
import { runSourcePathOperationAtom, updateOpeningSourcePathAtom } from "./paths";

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
    const kind = await getPathKind(path);

    if (kind === "archive") {
      let archive: LoadedArchive;
      try {
        const loaded = await set(loadArchiveImagesAtom, path);
        if (!loaded?.images.length) throw new Error("表示可能な画像がない");
        archive = loaded;
      } catch (error) {
        reportArchiveError(error);
        return;
      }

      const fileList = archiveSequence?.paths ?? (await getFileList(path, "archive"));
      const folder = archiveSequence?.folder ?? archiveFolder(path);
      const source = {
        images: archive.images,
        siblings: fileList,
        archiveFile: atom<ArchiveFile>({ path, identity: archive.identity, folder }),
      };

      set(
        $archiveSequenceAtom,
        archiveSequence ?? { folder, paths: fileList, preserveOrder: false },
      );
      set($openingSourceAtom, source); // 初期化したデータを保持
      set(appModeAtom, "archive");
    } else {
      // フォルダまたは画像を開く場合
      const fileList = await getFileList(path, "image"); // 画像ファイルの一覧を取得

      if (fileList.length === 0) {
        return; // ディレクトリ内に画像ファイルがない場合は何もしない
        // TODO: 前後のデータソースに移動後、フォルダ内に画像ファイルが存在しないときの挙動を検討
      }

      // 画像ファイル一覧を保持データへ変換
      const images = [];
      for (const name of fileList) {
        images.push({ name, source: name, orientation: undefined });
      }
      const parent = await parentDirPath(path);
      const siblings = parent != undefined ? await getFileList(parent, "directory") : [];
      const source = { images, siblings };

      set($archiveSequenceAtom, undefined);
      set($openingSourceAtom, source); // 初期化したデータを保持
      set(appModeAtom, "image");
    }

    // 保持するデータソースのパスとウィンドウのタイトルを更新
    let openingSourcePath: string;
    if (kind === "image") {
      openingSourcePath = await dirFromPath(path); // 画像を開いたときは、開いたインデックスの保存のために、そのディレクトリを保存する
    } else {
      openingSourcePath = path;
    }
    await set(updateOpeningSourcePathAtom, openingSourcePath);
    set(addRecentSourcePathAtom, openingSourcePath);
    set(stopSlideshowAtom); // スライドショーを停止する

    if (focusWindow) {
      void getCurrentWindow()
        .setFocus()
        .catch(() => {
          // フォーカスを取得できなくても、ファイルは開く。
        });
    }

    const dataSource = get($openingSourceAtom);
    if (kind === "archive") {
      const { prev, next } = get($sourceNeighborsAtom);
      set(preloadArchiveImagesAtom, [prev, next]);
    } else {
      const siblings = dataSource?.siblings ?? [];
      const index = siblings.indexOf(openingSourcePath);
      set(
        $folderNeighborsAtom,
        index === -1 ? {} : { prev: siblings[index - 1], next: siblings[index + 1] },
      );
    }

    // リネームビューを閉じる
    // リネームビューを開いている状態で、テキストフィールドからフォーカスを外してアーカイブ移動（カーソル上下）したとき、
    // テキストフィールドの内容と実際のファイルとの紐付けがゴチャゴチャになるので、一旦閉じる
    set(isOpeningRenameViewAtom, false);

    // 当該アーカイブを最後に開いていたときのインデックスを取得。初めて開く場合は 0
    let index = get(lastOpenIndexAtom);
    // 画像を直接指定して開いた場合は、そのインデックス
    if (kind === "image") {
      const paths = dataSource?.images.map((v) => v.source) ?? [];
      const idx = paths.findIndex((file) => file === path);
      if (idx !== -1) {
        index = idx;
      }
    }

    // ページを表示
    await set(moveIndexAtom, { index });
  },
);

export const openFileAtom = atom(
  null,
  async (_get, set, path: string | undefined, options: OpenFileOptions = {}) => {
    if (!path) return;
    await set(runSourcePathOperationAtom, () => {
      set(clearLogMessageAtom);
      return set(loadSourceAtom, path, options);
    });
  },
);
