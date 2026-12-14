import { atom } from "jotai";
import { extractArchiveImages } from "../../utils/archive";
import { ArchiveImageCache, type LoadedArchive } from "../../utils/archiveCache";
import { readArchiveIdentity } from "../../utils/archiveMove";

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
 * 指定したアーカイブの画像一覧をキャッシュ付きで読み込む atom
 */
export const loadArchiveImagesAtom = atom(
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
export const preloadArchiveImagesAtom = atom(null, (get, set, paths: (string | undefined)[]) => {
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

export const replaceCachePathAtom = atom(
  null,
  (get, set, from: string, to: string, identity: string | undefined, current?: LoadedArchive) => {
    const cache = get($archiveImageCacheAtom);
    const cached = current ?? cache.get(from);
    cache.delete(from);
    cache.delete(to);
    if (cached) cache.set(to, { ...cached, identity: identity ?? cached.identity });
    const { [from]: _old, [to]: _new, ...pending } = get($archiveImageLoadingAtom);
    set($archiveImageLoadingAtom, pending);
  },
);
