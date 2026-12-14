import { getFileList } from "../../utils/files";
import { DEFAULT_ARCHIVE_SORT_ROWS } from "../archiveSorting";

export const first = "/inbox/1.zip";
export const second = "/inbox/2.zip";
export const third = "/inbox/3.zip";
export const moved = "/sorted/2_.zip";
export const inboxRows = [
  { key: "1", destination: "/sorted" },
  ...DEFAULT_ARCHIVE_SORT_ROWS.slice(1),
];

beforeEach(() => {
  vi.stubGlobal("window", {
    localStorage: { getItem: () => null, setItem: () => {} },
  });
  vi.mocked(getFileList).mockResolvedValue([first, second, third]);
});
afterEach(() => vi.unstubAllGlobals());
