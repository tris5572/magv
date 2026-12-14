import { atom } from "jotai";
import { type LastIndex } from "../../types/data";
import { $openingSourcePathAtom } from "./state";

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
 * 最近使ったデータソースの履歴を更新する atom
 */
export const addRecentSourcePathAtom = atom(null, (get, set, path: string) => {
  const list = get($recentSourcePathListAtom);
  const nextList = [path, ...list.filter((v) => v !== path)].slice(0, 20);
  set($recentSourcePathListAtom, nextList);
});

/**
 * 最近使ったデータソースのパス一覧を取得する atom
 */
export const recentSourcePathListAtom = atom((get) => {
  return get($recentSourcePathListAtom);
});

export const lastOpenIndexAtom = atom(
  (get) => {
    const path = get($openingSourcePathAtom);
    return get($lastIndexArrayAtom).find((entry) => entry.path === path)?.index ?? 0;
  },
  (get, set, path: string, index: number) => {
    const remaining = get($lastIndexArrayAtom).filter((entry) => entry.path !== path);
    set($lastIndexArrayAtom, [...remaining, { path, index }]);
  },
);

export const replaceHistoryPathAtom = atom(null, (get, set, from: string, to: string) => {
  const recent = get($recentSourcePathListAtom);
  if (recent.includes(from)) {
    set($recentSourcePathListAtom, [...new Set(recent.map((path) => (path === from ? to : path)))]);
  }
  const history = get($lastIndexArrayAtom);
  const page = history.find(({ path }) => path === from);
  const remainingHistory = history.filter(({ path }) => path !== from && path !== to);
  set(
    $lastIndexArrayAtom,
    page ? [...remainingHistory, { path: to, index: page.index }] : remainingHistory,
  );
});
