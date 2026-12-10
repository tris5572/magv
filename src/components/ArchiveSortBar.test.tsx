import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import {
  archiveSortListVisibleAtom,
  type ArchiveSortDestinations,
  type ArchiveSortKey,
} from "../atoms/archiveSorting";
import { ArchiveSortBar } from "./ArchiveSortBar";

const { destinationsAtom, highlightAtom } = await vi.hoisted(async () => {
  const { atom } = await import("jotai");
  return {
    destinationsAtom: atom<ArchiveSortDestinations | undefined>(),
    highlightAtom: atom<{ key: ArchiveSortKey; id: number } | undefined>(),
  };
});

vi.mock("../atoms/source", () => ({
  archiveSortHighlightAtom: highlightAtom,
  currentArchiveSortDestinationsAtom: destinationsAtom,
}));

beforeEach(() => {
  vi.stubGlobal("window", {
    localStorage: { getItem: () => null, setItem: () => {} },
  });
});

afterEach(() => vi.unstubAllGlobals());

function renderBar(destinations?: ArchiveSortDestinations, highlightedKey?: ArchiveSortKey) {
  const store = createStore();
  store.set(archiveSortListVisibleAtom, true);
  store.set(destinationsAtom, destinations);
  store.set(highlightAtom, highlightedKey ? { key: highlightedKey, id: 1 } : undefined);
  return renderToStaticMarkup(
    <Provider store={store}>
      <ArchiveSortBar />
    </Provider>,
  );
}

test("1〜9を番号順に表示し、未登録のキーをハイフンで表示する", () => {
  const markup = renderBar({ "2": "/sorted/読む  本", "9": "/" });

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
  ]);
  expect(markup).toContain('<div title="/sorted/読む  本"><dt><kbd>2</kbd></dt><dd>読む  本</dd>');
  expect(markup).toContain('<div title="/"><dt><kbd>9</kbd></dt><dd>/</dd>');
  expect(markup.match(/<dd>-<\/dd>/g)).toHaveLength(7);
  expect(renderBar().match(/<dd>-<\/dd>/g)).toHaveLength(9);
});

test("同じフォルダが複数のキーに割り当てられても、使ったキーの欄だけを強調する", () => {
  const markup = renderBar({ "2": "/sorted/books", "9": "/sorted/books" }, "9");

  expect(markup.match(/class="is-highlighted"/g)).toHaveLength(1);
  expect(markup).toContain('class="is-highlighted"><dt><kbd>9</kbd></dt><dd>books</dd>');
});
