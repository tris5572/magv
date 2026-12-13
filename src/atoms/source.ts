import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { exists, rename } from "@tauri-apps/plugin-fs";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { atom, type PrimitiveAtom } from "jotai";
import type { DataSource, LastIndex } from "../types/data";
import { AppEvent } from "../types/event";
import type { ViewImageMode } from "../types/image";
import { extractArchiveImages } from "../utils/archive";
import { ArchiveImageCache, type LoadedArchive } from "../utils/archiveCache";
import { readArchiveIdentity } from "../utils/archiveMove";
import {
  createExclamationAddedPath,
  createRenamedPathToExcludeExtensionName,
  dirFromPath,
  getFileList,
  getFileNameRemovedExtension,
  getPathKind,
  parentDirPath,
} from "../utils/files";
import {
  moveLastPage,
  moveNextPage,
  moveNextSingleImage,
  movePrevPage,
  movePrevSingleImage,
} from "../utils/pages";
import { shouldHideCursorOnAppEvent } from "../utils/event";
import { getImageOrientation, searchAtBrowser } from "../utils/utils";
import {
  appModeAtom,
  isCursorVisibleAtom,
  isOpeningRenameViewAtom,
  resetSlideshowAtom,
  singleOrDoubleAtom,
  stopSlideshowAtom,
  viewingImageAtom,
} from "./app";
import {
  ARCHIVE_SORT_HIGHLIGHT_DURATION_MS,
  DEFAULT_ARCHIVE_SORT_ROWS,
  archiveSortConfigAtom,
  type ArchiveSortRow,
  setArchiveSortErrorAtom,
} from "./archiveSorting";
import { addLogMessageAtom, clearLogMessageAtom } from "./log";

// = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =
// #region 内部データ保持 atom
// = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =

type ArchiveFile = { path: string; identity: string | null; folder: string };
type OpenSource = DataSource & { archiveFile?: PrimitiveAtom<ArchiveFile> };
type ArchiveSequence = { folder: string; paths: string[]; preserveOrder: boolean };
type OpenFileOptions = { focusWindow?: boolean; archiveSequence?: ArchiveSequence };
type LastArchiveMove = { from: string; to: string; identity: string };
type ArchiveSortHighlight = { folder: string; row: ArchiveSortRow };

/** 振り分け後は、移動元での位置を保ったまま各ファイルの実パスを更新する。 */
const $archiveSequenceAtom = atom<ArchiveSequence | undefined>();
const $lastArchiveMoveAtom = atom<LastArchiveMove | undefined>();
const $archiveSortHighlightAtom = atom<{
  id: number;
  active?: ArchiveSortHighlight & { expiresAt: number; timeout: ReturnType<typeof setTimeout> };
}>({ id: 0 });
const $movingArchiveAtom = atom(false);
const $sourcePathOperationsAtom = atom(0);

/** 開いているデータソースを保持する atom */
const $openingSourceAtom = atom<OpenSource | undefined>(undefined);

/** 表示中の画像が属するアーカイブのパスをリネーム後も参照できるようにする。 */
const $viewingArchiveFileAtom = atom<PrimitiveAtom<ArchiveFile> | undefined>();

/**
 * 表示している画像ファイルのインデックスを保持する atom
 *
 * 見開き(2枚)表示時は、若い方のインデックス
 */
const $openingImageIndexAtom = atom<number>(0);

/**
 * 現在開いているデータソースのパスを保持する atom
 *
 * 何も開いていない初期状態では `undefined`
 */
const $openingSourcePathAtom = atom<string | undefined>();

const $folderNeighborsAtom = atom<{ prev?: string; next?: string }>({});

const $sourceNeighborsAtom = atom((get) => {
  const sequence = get($archiveSequenceAtom);
  if (!sequence) return get($folderNeighborsAtom);

  const { paths, folder, preserveOrder } = sequence;
  const current = get($openingSourcePathAtom);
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

function archiveFolder(path: string) {
  return path.slice(0, path.lastIndexOf("/")).replace(/\/+$/, "") || "/";
}

/** 振り分けの基準となるフォルダ、または画像を閲覧中のフォルダ。 */
export const openingFolderPathAtom = atom((get) => {
  const archiveFile = get($openingSourceAtom)?.archiveFile;
  if (archiveFile) return get(archiveFile).folder;

  const path = get($openingSourcePathAtom);
  return path ? path.replace(/\/+$/, "") || "/" : undefined;
});

/** 閲覧中のアーカイブに適用する割り当て。アーカイブを開いていないときは undefined。 */
export const currentArchiveSortRowsAtom = atom((get) => {
  const archiveFile = get($viewingArchiveFileAtom);
  if (!archiveFile) return undefined;
  const { folder } = get(archiveFile);
  return get(archiveSortConfigAtom)[folder] ?? DEFAULT_ARCHIVE_SORT_ROWS;
});

export const archiveSortHighlightAtom = atom((get) => {
  const { active: highlight, id } = get($archiveSortHighlightAtom);
  const archiveFile = get($viewingArchiveFileAtom);
  if (!highlight || !archiveFile || get(archiveFile).folder !== highlight.folder) return undefined;

  const row = get(currentArchiveSortRowsAtom)?.find((item) =>
    highlight.row.key ? item.key === highlight.row.key : item === highlight.row,
  );
  if (!row || row.destination !== highlight.row.destination) return undefined;
  return { row, id, expiresAt: highlight.expiresAt };
});

/**
 * 最近使ったデータソースのパス一覧を保持する atom
 *
 * 先頭が最新で、重複は持たない
 */
const $recentSourcePathListAtom = atom<string[]>([]);

/**
 * 各データソースで最後に開いた画像のインデックスを保持する atom
 */
const $lastIndexArrayAtom = atom<LastIndex[]>([]);

/**
 * アーカイブから展開した画像一覧をパス単位で保持する atom
 *
 * 前後のアーカイブ切替時に再展開を避け、表示のちらつきを抑える。
 */
// derived atom によりストアごとに独立したキャッシュを作る。
const $archiveImageCacheAtom = atom(() => new ArchiveImageCache());

/**
 * アーカイブ画像の展開中 Promise をパス単位で保持する atom
 *
 * 先読みと通常表示で同じ展開処理を共有し、二重展開を防ぐ。
 */
const $archiveImageLoadingAtom = atom<
  Partial<Record<string, { promise: Promise<LoadedArchive | undefined>; preload: boolean }>>
>({});

/**
 * 最近使ったデータソースの履歴を更新する atom
 */
const addRecentSourcePathAtom = atom(null, (get, set, path: string) => {
  const list = get($recentSourcePathListAtom);
  const nextList = [path, ...list.filter((v) => v !== path)].slice(0, 20);
  set($recentSourcePathListAtom, nextList);
});

/**
 * 指定したアーカイブの画像一覧をキャッシュ付きで読み込む atom
 */
const loadArchiveImagesAtom = atom(
  null,
  async (get, set, path: string, preload: boolean = false) => {
    const cache = get($archiveImageCacheAtom);
    const cached = cache.get(path);
    if (cached && (await readArchiveIdentity(path)) === cached.identity) {
      return cached;
    }

    const loadingMap = get($archiveImageLoadingAtom);
    const loading = loadingMap[path];
    if (loading) {
      // 先読みが対象外だった場合、通常表示では制限を切り替えて読み直す。
      try {
        const loaded = await loading.promise;
        if (loaded || preload || !loading.preload) return loaded;
      } catch (error) {
        if (preload || !loading.preload) throw error;
      }
      const retry = get($archiveImageLoadingAtom)[path];
      if (retry && retry !== loading) return await retry.promise;
    }

    const nextPromise = (async () => {
      const identity = await readArchiveIdentity(path);
      const images = await extractArchiveImages(path, { preload });
      if (!images) return undefined;
      if (identity !== null && (await readArchiveIdentity(path)) !== identity) {
        throw new Error("読み込み中にアーカイブが変更された。");
      }
      return { images, identity };
    })();
    set($archiveImageLoadingAtom, {
      ...get($archiveImageLoadingAtom),
      [path]: { promise: nextPromise, preload },
    });

    try {
      const loaded = await nextPromise;
      if (loaded && get($archiveImageLoadingAtom)[path]?.promise === nextPromise) {
        cache.set(path, loaded);
      }
      return loaded;
    } finally {
      const currentLoadingMap = get($archiveImageLoadingAtom);
      if (currentLoadingMap[path]?.promise === nextPromise) {
        const { [path]: _, ...rest } = currentLoadingMap;
        set($archiveImageLoadingAtom, rest);
      }
    }
  },
);

/**
 * 前後アーカイブをバックグラウンドで先読みする atom
 */
const preloadArchiveImagesAtom = atom(null, (get, set, paths: (string | undefined)[]) => {
  const cache = get($archiveImageCacheAtom);
  const loadingMap = get($archiveImageLoadingAtom);

  for (const path of paths) {
    if (!path || cache.has(path) || loadingMap[path]) {
      continue;
    }
    void set(loadArchiveImagesAtom, path, true).catch(() => {
      // 壊れたファイルなどのエラーは、実際にそのファイルを開いたときに表示する。
    });
  }
});

// = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =
// #region 外部公開 atom
// = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =

const finderPathsAtom = atom((get) => {
  const image = get(viewingImageAtom);
  if (!image) return [];

  const sources = image.type === "single" ? [image.source] : [image.source1, image.source2];
  const paths = sources.filter((source) => typeof source === "string");
  if (paths.length > 0) return paths;

  // アーカイブ内の画像には実ファイルのパスがないため、元のアーカイブを選択する。
  const archiveFile = get($viewingArchiveFileAtom);
  return archiveFile ? [get(archiveFile).path] : [];
});

export const canRevealInFinderAtom = atom((get) => get(finderPathsAtom).length > 0);

export const revealInFinderAtom = atom(null, async (get, set) => {
  const paths = get(finderPathsAtom);
  if (paths.length === 0) return;

  try {
    await revealItemInDir(paths);
  } catch (error) {
    set(
      addLogMessageAtom,
      `Finderで開けなかった: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
});

/**
 * アーカイブファイル(zip / rar) またはフォルダを開く atom
 *
 * - アーカイブファイルの場合、渡されたパス(ローカル)のファイルを解凍し、画像ファイルのデータ (Blob) を取得する
 * - フォルダ/画像の場合、当該フォルダをそのまま開く
 *
 * 過去に開いた履歴があれば最後に開いていたページを、そうでなければ最初のページを表示する
 */
const loadSourceAtom = atom(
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
      const siblings =
        parent != undefined ? await getFileList(parent, "directory") : [];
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
      void getCurrentWindow().setFocus().catch(() => {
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

const runSourcePathOperationAtom = atom(null, async (get, set, operation: () => Promise<void>) => {
  if (get($movingArchiveAtom)) return;
  set($sourcePathOperationsAtom, (count) => count + 1);
  try {
    await operation();
  } finally {
    set($sourcePathOperationsAtom, (count) => count - 1);
  }
});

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

/**
 * 操作イベントを処理する atom
 */
export const handleAppEvent = atom(
  null,
  async (
    get,
    set,
    event: AppEvent | { event: AppEvent; payload: number | string },
  ) => {
    const singleOrDouble = get(singleOrDoubleAtom);

    if (typeof event === "object") {
      if (event.event === AppEvent.RENAME_SOURCE) {
        const name = String(event.payload);
        await set(renameSourceAtom, (path) => createRenamedPathToExcludeExtensionName(path, name));
      }
      return;
    }

    // 一部イベントではカーソルを非表示にする
    if (shouldHideCursorOnAppEvent(event)) {
      set(isCursorVisibleAtom, false);
    }

    switch (event) {
      case AppEvent.MOVE_NEXT_PAGE: {
        if (singleOrDouble === "single") {
          await set(moveNextSingleImageAtom);
          break;
        }
        await set(moveNextPageAtom);
        break;
      }
      case AppEvent.MOVE_PREV_PAGE: {
        if (singleOrDouble === "single") {
          await set(movePrevSingleImageAtom);
          break;
        }
        await set(movePrevPageAtom);
        break;
      }
      case AppEvent.MOVE_NEXT_SINGLE_IMAGE: {
        await set(moveNextSingleImageAtom);
        break;
      }
      case AppEvent.MOVE_PREV_SINGLE_IMAGE: {
        await set(movePrevSingleImageAtom);
        break;
      }
      case AppEvent.MOVE_FIRST_PAGE: {
        await set(moveFirstPageAtom);
        break;
      }
      case AppEvent.MOVE_LAST_PAGE: {
        await set(moveLastPageAtom);
        break;
      }
      case AppEvent.SWITCH_NEXT_SOURCE: {
        await set(openNextSourceAtom);
        break;
      }
      case AppEvent.SWITCH_PREV_SOURCE: {
        await set(openPrevSourceAtom);
        break;
      }
      case AppEvent.SWITCH_RANDOM_SOURCE: {
        await set(openRandomSourceAtom);
        break;
      }
      case AppEvent.ADD_EXCLAMATION_MARK: {
        await set(renameSourceAtom, createExclamationAddedPath);
        break;
      }
      case AppEvent.SEARCH_FILE_NAME: {
        searchAtBrowser(get(openingSourcePathWithoutExtension));
        break;
      }
      case AppEvent.UPDATE_PAGE: {
        await set(updatePageAtom);
        break;
      }
    }
  },
);

// = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =
// #region ページ移動系
// = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =

/**
 * 指定したインデックスのページへ移動する atom
 */
export const moveIndexAtom = atom(
  null,
  async (
    get,
    set,
    {
      index,
      forceSingle = false,
      hideCursor = true,
    }: {
      /** 開くインデックス */
      index: number | undefined;
      /** 強制的に1枚表示にするかどうかのフラグ */
      forceSingle?: boolean;
      /** ページを移動せずに表示設定だけを更新する場合は false */
      hideCursor?: boolean;
    },
  ) => {
    const dataSource = get($openingSourceAtom);
    const singleOrDouble = get(singleOrDoubleAtom);

    if (!dataSource || index === undefined) {
      return;
    }

    const index1 = index < dataSource.images.length ? index : undefined;
    const index2 = index < dataSource.images.length - 1 ? index + 1 : undefined;

    if (index1 === undefined) {
      return; // 指定されたインデックスのファイルが存在しないときは何もしない
    }

    const showPage = (image: ViewImageMode) => {
      if (hideCursor) {
        set(isCursorVisibleAtom, false);
      }
      set($viewingArchiveFileAtom, dataSource.archiveFile);
      set(viewingImageAtom, image);
    };

    set(resetSlideshowAtom); // ページ移動したため、スライドショーの経過時間をリセット。手動と自動(スライドショー)の区別なくリセットしても問題ない
    set($openingImageIndexAtom, index1); // 最後に開いたページを保持

    // このアーカイブで最後に開いたインデックスを記録
    const archivePath = get($openingSourcePathAtom);
    if (archivePath) {
      set(lastOpenIndexAtom, archivePath, index1);
    }

    // 強制的に1枚のみを表示する場合
    if (forceSingle || singleOrDouble === "single" || index2 === undefined) {
      await set(updateImageDataAtom, [index1]);
      if (get($openingSourceAtom) !== dataSource) return;

      const blob = dataSource.images.at(index1)?.source;
      if (blob) {
        showPage({
          type: "single",
          source: dataSource.images[index1].source,
        });
      }
      // 最終ページに到達したときはスライドショーを停止
      if (get($openingImageIndexAtom) === dataSource.images.length - 1) {
        set(stopSlideshowAtom);
      }
      return;
    }

    // 1枚目が横長のときは、1枚目のみを表示する
    if (dataSource.images[index1].orientation === "landscape") {
      showPage({
        type: "single",
        source: dataSource.images[index1].source,
      });
      return;
    }

    await set(updateImageDataAtom, [index1, index2]);
    if (get($openingSourceAtom) !== dataSource) return;

    // 1枚目と2枚目が両方とも縦長のときは、2枚とも表示する
    if (
      dataSource.images[index1].orientation === "portrait" &&
      dataSource.images[index2].orientation === "portrait"
    ) {
      showPage({
        type: "double",
        source1: dataSource.images[index1].source,
        source2: dataSource.images[index2].source,
      });
      // 最終ページに到達したときはスライドショーを停止
      if (dataSource.images.length - 2 <= get($openingImageIndexAtom)) {
        set(stopSlideshowAtom);
      }
      return;
    }

    // 1枚目が縦長で2枚目が横長のときは、1枚目のみを表示する
    showPage({
      type: "single",
      source: dataSource.images[index1].source,
    });
  },
);

/**
 * 次のページを表示する atom
 */
const moveNextPageAtom = atom(null, async (get, set) => {
  const index = get($openingImageIndexAtom);
  const imageProperty = get(viewingImageAtom);

  const result = moveNextPage({ index, imageProperty });

  await set(moveIndexAtom, { index: result });
});

/**
 * 前のページを表示する atom
 */
const movePrevPageAtom = atom(null, async (get, set) => {
  const index = get($openingImageIndexAtom);
  const dataSource = get($openingSourceAtom);
  const updateData = (indexes: (number | undefined)[]) =>
    set(updateImageDataAtom, indexes);

  const result = await movePrevPage({ index, dataSource, updateData });

  await set(moveIndexAtom, {
    index: result?.index,
    forceSingle: result?.forceSingle,
  });
});

/**
 * 1枚だけ次の画像に移動する atom
 */
const moveNextSingleImageAtom = atom(null, async (get, set) => {
  const index = get($openingImageIndexAtom);
  const dataSource = get($openingSourceAtom);
  const imageProperty = get(viewingImageAtom);

  const result = moveNextSingleImage({ index, dataSource, imageProperty });

  await set(moveIndexAtom, { index: result });
});

/**
 * 1枚だけ前の画像へ移動する atom
 *
 * 見開き状態等に関係なく、インデックスを1つだけ前に移動する
 */
const movePrevSingleImageAtom = atom(null, async (get, set) => {
  const index = get($openingImageIndexAtom);
  const dataSource = get($openingSourceAtom);

  const result = movePrevSingleImage({ index, dataSource });

  // 1枚分だけ前に戻り、見開き判定は表示処理側で実施
  await set(moveIndexAtom, { index: result });
});

/**
 * 最初のページを表示する atom
 */
const moveFirstPageAtom = atom(null, async (_, set) => {
  await set(moveIndexAtom, { index: 0 });
});

/**
 * 最後のページを表示する atom
 *
 * 最後の2枚が両方とも縦画像の場合、見開き表示する
 */
const moveLastPageAtom = atom(null, async (get, set) => {
  const dataSource = get($openingSourceAtom);
  const singleOrDouble = get(singleOrDoubleAtom);
  const updateData = (indexes: number[]) => set(updateImageDataAtom, indexes);

  const result = await moveLastPage({ dataSource, singleOrDouble, updateData });

  await set(moveIndexAtom, { index: result });
});

/**
 * 現在のページの表示を更新する atom
 *
 * 表示モードを切り替えたときなどに呼び出す
 */
const updatePageAtom = atom(null, async (get, set) => {
  const index = get($openingImageIndexAtom);
  await set(moveIndexAtom, { index, hideCursor: false });
});

// = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =
// #region データソース操作系
// = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =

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
const openNextSourceAtom = atom(null, async (get, set) => {
  await set(openSiblingSourceAtom, get($sourceNeighborsAtom).next);
});

/**
 * 前のデータソースを開く
 */
const openPrevSourceAtom = atom(null, async (get, set) => {
  await set(openSiblingSourceAtom, get($sourceNeighborsAtom).prev);
});

/**
 * 開いているデータソースがあるフォルダ内にある、別のランダムなデータソースを開く
 *
 * - 現在開いているデータソースと同じものは開かない
 * - データソースの数が少なくて極端に運が悪い場合、ごく稀に失敗することがある
 */
const openRandomSourceAtom = atom(null, async (get, set) => {
  const dataSource = get($openingSourceAtom);
  const currentPath = get($openingSourcePathAtom);
  if (!dataSource || !currentPath) {
    return;
  }
  const sourceList = get($archiveSequenceAtom)?.paths ?? dataSource.siblings;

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
const updateOpeningSourcePathAtom = atom(
  null,
  async (get, set, path: string) => {
    const appMode = get(appModeAtom);

    set($openingSourcePathAtom, path);

    if (appMode === "archive") {
      // アーカイブのファイル名をウィンドウのタイトルに設定
      const archiveName = path.split("/").pop();
      if (archiveName) {
        void getCurrentWindow().setTitle(archiveName).catch(() => {});
      }
    } else {
      // ディレクトリ名をウィンドウのタイトルに設定
      const dirPath = await dirFromPath(path);
      const dirName = dirPath.split("/").pop();
      if (dirName) {
        void getCurrentWindow().setTitle(dirName);
      }
    }
  },
);

/**
 * データソースを開いているかどうかを取得する atom
 */
export const isOpenSourceAtom = atom((get) => {
  return get($openingSourceAtom) !== undefined;
});

/**
 * 最近使ったデータソースのパス一覧を取得する atom
 */
export const recentSourcePathListAtom = atom((get) => {
  return get($recentSourcePathListAtom);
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

const renameSourceAtom = atom(
  null,
  async (_get, set, getNewPath: (path: string) => Promise<string>) => {
    await set(runSourcePathOperationAtom, () => set(renameSourcePathAtom, getNewPath));
  },
);

/** 展開済みの画像と閲覧位置を維持し、ファイルを参照するパスだけを差し替える。 */
const replaceArchivePathAtom = atom(
  null,
  async (
    get,
    set,
    from: string,
    to: string,
    { previousArchive, identity }: { previousArchive?: PrimitiveAtom<ArchiveFile>; identity?: string },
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
    const recent = get($recentSourcePathListAtom);
    if (recent.includes(from)) {
      set($recentSourcePathListAtom, [
        ...new Set(recent.map((path) => (path === from ? to : path))),
      ]);
    }
    const history = get($lastIndexArrayAtom);
    const page = history.find(({ path }) => path === from);
    const remainingHistory = history.filter(({ path }) => path !== from && path !== to);
    set(
      $lastIndexArrayAtom,
      page ? [...remainingHistory, { path: to, index: page.index }] : remainingHistory,
    );

    const cache = get($archiveImageCacheAtom);
    const cached =
      currentSource && isCurrent
        ? { images: currentSource.images, identity: original.identity }
        : cache.get(from);
    cache.delete(from);
    cache.delete(to);
    if (cached) cache.set(to, { ...cached, identity: identity ?? cached.identity });
    const { [from]: _old, [to]: _new, ...pending } = get($archiveImageLoadingAtom);
    set($archiveImageLoadingAtom, pending);

    if (isCurrent) await set(updateOpeningSourcePathAtom, to);
  },
);

type SortTarget = string | ArchiveSortRow;

export const archiveSortShortcutAtom = atom(null, async (get, set, target: SortTarget) => {
  if (get($movingArchiveAtom) || get($sourcePathOperationsAtom) > 0) return;

  const source = get($openingSourceAtom);
  const undo = target === "0";
  if (!undo && source?.archiveFile !== get($viewingArchiveFileAtom)) return;

  const currentFile = source?.archiveFile && get(source.archiveFile);
  const lastMove = get($lastArchiveMoveAtom);
  let from: string;
  let destination: string;
  let highlight: ArchiveSortHighlight | undefined;
  if (undo) {
    if (!lastMove) return;
    from = lastMove.to;
    destination = lastMove.from;
  } else {
    const rows = get(currentArchiveSortRowsAtom);
    const row = rows?.find((item) =>
      typeof target === "string" ? item.key === target : item === target,
    );
    if (!row) return;
    const targetFolder = row.destination;
    if (!currentFile || !targetFolder) return;

    from = currentFile.path;
    destination = targetFolder.replace(/\/+$/, "") + from.slice(from.lastIndexOf("/"));
    highlight = { folder: currentFile.folder, row };
  }
  if (!from) return;

  set($movingArchiveAtom, true);
  set(clearLogMessageAtom);
  set(setArchiveSortErrorAtom, undefined);
  try {
    const expectedIdentity = undo ? lastMove?.identity : currentFile?.identity;
    if (!expectedIdentity) throw new Error("閲覧時のアーカイブを確認できない。");
    const [to, identity] = await invoke<[path: string, identity: string]>("move_archive", {
      source: from,
      destination,
      addSuffix: !undo,
      expectedIdentity,
    });
    set($lastArchiveMoveAtom, undo ? undefined : { from, to, identity });
    const sequence = get($archiveSequenceAtom);
    if (from === currentFile?.path && sequence && !sequence.preserveOrder) {
      set($archiveSequenceAtom, { ...sequence, preserveOrder: true });
    }
    await set(replaceArchivePathAtom, from, to, { identity });

    const previousHighlight = get($archiveSortHighlightAtom);
    clearTimeout(previousHighlight.active?.timeout);
    if (highlight) {
      const id = previousHighlight.id + 1;
      const expiresAt = performance.now() + ARCHIVE_SORT_HIGHLIGHT_DURATION_MS;
      const timeout = setTimeout(
        () => set($archiveSortHighlightAtom, { id }),
        ARCHIVE_SORT_HIGHLIGHT_DURATION_MS,
      );
      set($archiveSortHighlightAtom, { id, active: { ...highlight, expiresAt, timeout } });
    } else {
      set($archiveSortHighlightAtom, { id: previousHighlight.id });
    }

    const nextPath = undo ? to : get($sourceNeighborsAtom).next;
    if (!nextPath) return;

    const reportOpenError = (error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      const targetName = undo ? "元に戻したアーカイブ" : "次のアーカイブ";
      set(setArchiveSortErrorAtom, `${targetName}を開けなかった。\n${reason}`);
    };
    await set(
      loadSourceAtom,
      nextPath,
      // 取り消し時は元フォルダを再読込し、最新の並びで前後移動する。
      { focusWindow: false, archiveSequence: undo ? undefined : get($archiveSequenceAtom) },
      reportOpenError,
    ).catch(reportOpenError);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    set(
      setArchiveSortErrorAtom,
      undo ? `移動を取り消せなかった。\n${reason}` : `移動できなかった。\n${reason}`,
    );
  } finally {
    set($movingArchiveAtom, false);
  }
});

// = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =
// #region データ更新系
// = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = = =

/**
 * 各データソースで、最後に開いた画像のインデックスを取得・更新する atom
 *
 * `get` では、現在開いているデータソースで、最後に記録されているインデックスを返す。
 * 過去の履歴がない場合は `0` を返す。
 * 呼び出すのはデータソースを開いて `$openingSourcePathAtom` をセットした後のみを想定した作り。
 *
 * `set` では、現在開いているデータソースで、保持している履歴がある場合はインデックスを更新し、ない場合は新たに追加する。
 * ページを切り替えたときに呼び出す想定。
 */
const lastOpenIndexAtom = atom(
  (get) => {
    const array = get($lastIndexArrayAtom);
    const path = get($openingSourcePathAtom);
    if (!path) {
      return 0;
    }
    for (const v of array) {
      if (v.path === path) {
        // 過去に開いていた場合はそのインデックスを返す
        return v.index;
      }
    }
    // 初めて開く場合は最初のページを表示するために `0` を返す
    return 0;
  },
  (get, set, path: string, index: number) => {
    const array = get($lastIndexArrayAtom);
    for (const v of array) {
      if (v.path === path) {
        // 当該パスの過去の履歴がある場合はインデックスを更新してセットする
        v.index = index;
        set($lastIndexArrayAtom, array);
        return;
      }
    }
    // 当該パスの過去の履歴がない場合は新たに追加する
    array.push({ path, index });
    set($lastIndexArrayAtom, array);
  },
);

/**
 * 画像を表示する前に、画像のデータを更新する atom
 */
const updateImageDataAtom = atom(
  null,
  async (get, _set, targets: (number | undefined)[]) => {
    const source = get($openingSourceAtom);
    if (!source) {
      return;
    }

    // 当該インデックスのデータを更新する
    for (const n of targets) {
      if (n === undefined) {
        continue;
      }
      if (source.images[n].orientation !== undefined) {
        continue; // すでに取得済みの場合はスキップ
      }
      source.images[n].orientation = await getImageOrientation(
        source.images[n].source,
      );
    }
  },
);
