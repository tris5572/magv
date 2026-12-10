import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { archiveSortListVisibleAtom, type ArchiveSortDestinations } from "../atoms/archiveSorting";
import { ArchiveSortBar } from "./ArchiveSortBar";

const destinationsAtom = await vi.hoisted(async () => {
  const { atom } = await import("jotai");
  return atom<ArchiveSortDestinations | undefined>();
});

vi.mock("../atoms/source", () => ({ currentArchiveSortDestinationsAtom: destinationsAtom }));

beforeEach(() => {
  vi.stubGlobal("window", {
    localStorage: { getItem: () => null, setItem: () => {} },
  });
});

afterEach(() => vi.unstubAllGlobals());

function renderBar(destinations?: ArchiveSortDestinations) {
  const store = createStore();
  store.set(archiveSortListVisibleAtom, true);
  store.set(destinationsAtom, destinations);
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
