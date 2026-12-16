import { atom } from "jotai";
import { type ViewImageMode } from "../../types/image";
import {
  moveLastPage,
  moveNextPage,
  moveNextSingleImage,
  movePrevPage,
  movePrevSingleImage,
} from "../../utils/pages";
import { getImageOrientation } from "../../utils/utils";
import {
  isCursorVisibleAtom,
  resetSlideshowAtom,
  singleOrDoubleAtom,
  stopSlideshowAtom,
} from "../app";
import {
  $openingSourceAtom,
  $viewingPageAtom,
  $openingImageIndexAtom,
  $openingSourcePathAtom,
  viewingImageAtom,
} from "./state";
import { lastOpenIndexAtom } from "./history";

// インデックスが同じでも表示モードや強制単ページ指定が異なる場合がある。
const $pageRequestAtom = atom<symbol | undefined>();
const beginPageRequestAtom = atom(null, (get, set) => {
  const source = get($openingSourceAtom);
  const request = Symbol();
  set($pageRequestAtom, request);
  return () => get($pageRequestAtom) === request && get($openingSourceAtom) === source;
});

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

    if (!dataSource || index === undefined || !Number.isInteger(index) || index < 0) {
      return;
    }

    const index1 = index < dataSource.images.length ? index : undefined;
    const index2 = index < dataSource.images.length - 1 ? index + 1 : undefined;

    if (index1 === undefined) {
      return; // 指定されたインデックスのファイルが存在しないときは何もしない
    }

    const isCurrent = set(beginPageRequestAtom);
    const showPage = (image: ViewImageMode) => {
      if (hideCursor) {
        set(isCursorVisibleAtom, false);
      }
      set($viewingPageAtom, {
        image,
        archiveFile: dataSource.kind === "archive" ? dataSource.archiveFile : undefined,
      });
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
      await set(updateImageDataAtom, [index1], isCurrent);
      if (!isCurrent()) return;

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

    await set(updateImageDataAtom, [index1, index2], isCurrent);
    if (!isCurrent()) return;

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
export const moveNextPageAtom = atom(null, async (get, set) => {
  const index = get($openingImageIndexAtom);
  const imageProperty = get(viewingImageAtom);

  const result = moveNextPage({ index, imageProperty });

  await set(moveIndexAtom, { index: result });
});

/**
 * 前のページを表示する atom
 */
export const movePrevPageAtom = atom(null, async (get, set) => {
  const index = get($openingImageIndexAtom);
  const dataSource = get($openingSourceAtom);
  if (!dataSource || index === 0) return;
  const isCurrent = set(beginPageRequestAtom);
  const updateData = (indexes: (number | undefined)[]) =>
    set(updateImageDataAtom, indexes, isCurrent);

  const result = await movePrevPage({ index, dataSource, updateData });
  if (!isCurrent()) return;

  await set(moveIndexAtom, {
    index: result?.index,
    forceSingle: result?.forceSingle,
  });
});

/**
 * 1枚だけ次の画像に移動する atom
 */
export const moveNextSingleImageAtom = atom(null, async (get, set) => {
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
export const movePrevSingleImageAtom = atom(null, async (get, set) => {
  const index = get($openingImageIndexAtom);
  const dataSource = get($openingSourceAtom);

  const result = movePrevSingleImage({ index, dataSource });

  // 1枚分だけ前に戻り、見開き判定は表示処理側で実施
  await set(moveIndexAtom, { index: result });
});

/**
 * 最初のページを表示する atom
 */
export const moveFirstPageAtom = atom(null, async (_, set) => {
  await set(moveIndexAtom, { index: 0 });
});

/**
 * 最後のページを表示する atom
 *
 * 最後の2枚が両方とも縦画像の場合、見開き表示する
 */
export const moveLastPageAtom = atom(null, async (get, set) => {
  const dataSource = get($openingSourceAtom);
  const singleOrDouble = get(singleOrDoubleAtom);
  if (!dataSource || dataSource.images.length < 2) return;
  const isCurrent = set(beginPageRequestAtom);
  const updateData = (indexes: number[]) => set(updateImageDataAtom, indexes, isCurrent);

  const result = await moveLastPage({ dataSource, singleOrDouble, updateData });
  if (!isCurrent()) return;

  await set(moveIndexAtom, { index: result });
});

/**
 * 現在のページの表示を更新する atom
 *
 * 表示モードを切り替えたときなどに呼び出す
 */
export const updatePageAtom = atom(null, async (get, set) => {
  const index = get($openingImageIndexAtom);
  await set(moveIndexAtom, { index, hideCursor: false });
});

/**
 * 画像を表示する前に、画像のデータを更新する atom
 */
const updateImageDataAtom = atom(
  null,
  async (get, _set, targets: (number | undefined)[], isCurrent: () => boolean) => {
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
      const image = source.images[n];
      try {
        const orientation = await getImageOrientation(image.source);
        if (!isCurrent()) return;
        image.orientation = orientation;
      } catch (error) {
        if (isCurrent()) throw error;
        return;
      }
    }
  },
);
