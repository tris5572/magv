import { AppEvent } from "../types/event";
import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DEFAULT_ARCHIVE_SORT_ROWS,
  archiveSortListVisibleAtom,
  type ArchiveSortRow,
} from "../atoms/archiveSorting";
import { ArchiveSortBar } from "./ArchiveSortBar";

const { undoAtom, rowsAtom, highlightAtom, sortAtom } = await vi.hoisted(async () => {
  const { atom } = await import("jotai");
  return {
    undoAtom: atom<{ from: string; to: string; enabled: boolean } | undefined>(),
    sortAtom: atom(null, () => {}),
    rowsAtom: atom<readonly ArchiveSortRow[] | undefined>(),
    highlightAtom: atom<{ row: ArchiveSortRow; id: number; expiresAt: number } | undefined>(),
  };
});

vi.mock("../atoms/event", () => ({ handleEventAtom: sortAtom }));
vi.mock("../atoms/source", () => ({
  archiveSortUndoAtom: undoAtom,
  archiveSortHighlightAtom: highlightAtom,
  currentArchiveSortRowsAtom: rowsAtom,
}));

beforeEach(() => {
  vi.stubGlobal("window", {
    localStorage: { getItem: () => null, setItem: () => {} },
  });
});

afterEach(() => vi.unstubAllGlobals());

function renderBar(
  rows?: readonly ArchiveSortRow[],
  highlightedIndex?: number,
  undoEnabled?: boolean,
) {
  const store = createStore();
  store.set(archiveSortListVisibleAtom, true);
  store.set(rowsAtom, rows);
  if (undoEnabled !== undefined)
    store.set(undoAtom, { from: "/in/a.zip", to: "/out/a.zip", enabled: undoEnabled });
  store.set(
    highlightAtom,
    rows && highlightedIndex !== undefined
      ? { row: rows[highlightedIndex]!, id: 1, expiresAt: 3_000 }
      : undefined,
  );
  return renderToStaticMarkup(
    <Provider store={store}>
      <ArchiveSortBar />
    </Provider>,
  );
}

test("振り分けの2.5秒後に一覧を開くと、残り0.5秒から強調を再開する", () => {
  vi.useFakeTimers();
  try {
    vi.advanceTimersByTime(2_500);
    const markup = renderBar([{ key: "a", destination: "/sorted/books" }], 0);
    expect(markup).toContain("--archive-sort-highlight-duration:500ms");
  } finally {
    vi.useRealTimers();
  }
});

test("履歴があるときは0行でも取り消せ、履歴なしと処理中は無効になる", () => {
  const markup = renderBar([], undefined, true);
  expect(markup).toContain("<kbd>0</kbd><span>移動取消</span>");
  expect(markup).toContain('title="/out/a.zip を /in/a.zip に戻す"');
  expect(markup).not.toContain("disabled");
  for (const bar of [renderBar(), renderBar([], undefined, false)])
    expect(bar).toContain('class="archive-sort-undo" disabled=""');
});

test("0行なら一覧を隠し、10行目以降も移動先を表示する", () => {
  expect(renderBar([])).toBe("");
  const markup = renderBar([...DEFAULT_ARCHIVE_SORT_ROWS, { destination: "/sorted/追加" }]);
  expect(markup.match(/<button/g)).toHaveLength(11);
  expect(markup).toContain('title="/sorted/追加"');
});

test("1〜9と取り消しの0を順に表示し、未登録のキーをハイフンで表示する", () => {
  const rows = [...DEFAULT_ARCHIVE_SORT_ROWS];
  rows[1] = { key: "2", destination: "/sorted/読む  本" };
  rows[8] = { key: "9", destination: "/" };
  const markup = renderBar(rows);

  expect(Array.from(markup.matchAll(/<kbd>(\d)<\/kbd>/g), (match) => match[1])).toEqual([
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    "0",
  ]);
  expect(markup).toContain(
    '<button type="button" title="/sorted/読む  本"><span><kbd>2</kbd><span>読む  本</span>',
  );
  expect(markup).toContain('<button type="button" title="/"><span><kbd>9</kbd><span>/</span>');
  expect(markup.match(/<span>-<\/span>/g)).toHaveLength(7);
  expect(renderBar().match(/<span>-<\/span>/g)).toHaveLength(9);
});

test("修飾キーを含む割り当てと空欄を設定順に表示し、使ったキーの欄だけを強調する", () => {
  const markup = renderBar(
    [
      { key: "ctrl+shift+a", destination: "/sorted/books" },
      {},
      { key: "2", destination: "/sorted/books" },
      ...DEFAULT_ARCHIVE_SORT_ROWS.slice(3),
    ],
    0,
  );

  expect(
    Array.from(markup.matchAll(/<kbd>([^<]+)<\/kbd>/g), (match) => match[1]).slice(0, 3),
  ).toEqual(["⌃⇧A", "-", "2"]);
  expect(markup).toContain("<kbd>-</kbd><span>-</span>");
  expect(markup.match(/class="is-highlighted"/g)).toHaveLength(1);
  expect(markup).toContain('class="is-highlighted"><kbd>⌃⇧A</kbd><span>books</span>');
});

test("キーがない操作でも一覧のボタンを有効にする", () => {
  const markup = renderBar([{ action: AppEvent.ADD_EXCLAMATION_MARK }]);
  expect(markup).toContain(
    '<button type="button" title="! を追加"><span><kbd>-</kbd><span>! を追加</span>',
  );
});

test("キーがなくても移動先のあるボタンだけを有効にする", () => {
  const markup = renderBar([{ destination: "/books" }, { key: "2" }, {}], 0);
  expect(markup).toContain('<button type="button" title="/books"');
  expect(markup.match(/disabled=""/g)).toHaveLength(3);
  expect(markup.match(/is-highlighted/g)).toHaveLength(1);
});
