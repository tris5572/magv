import { type ImageData } from "../../types/data";
import { extractArchiveImages } from "../../utils/archive";
import { readArchiveIdentity } from "../../utils/archiveMove";
import { getFileList, getPathKind } from "../../utils/files";

// 各テストの先頭でこのモジュールを読み込み、閲覧機能の初期化前にモックを登録する。
export const nativeWindow = {
  setTitle: vi.fn(async () => {}),
  setFocus: vi.fn(async () => {}),
};
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => nativeWindow }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-fs", () => ({ exists: vi.fn(async () => true), rename: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ revealItemInDir: vi.fn() }));
vi.mock("../../utils/archive", () => ({ extractArchiveImages: vi.fn() }));
vi.mock("../../utils/archiveMove", () => ({ readArchiveIdentity: vi.fn() }));
vi.mock("../../utils/files", () => ({
  createExclamationAddedPath: vi.fn(),
  createRenamedPathToExcludeExtensionName: vi.fn(),
  dirFromPath: vi.fn(),
  parentDirPath: vi.fn(),
  getFileList: vi.fn(),
  getPathKind: vi.fn(),
  getFileNameRemovedExtension: vi.fn(),
}));
vi.mock("../../utils/utils", () => ({
  getImageOrientation: vi.fn(async () => "portrait"),
  searchAtBrowser: vi.fn(),
}));

export function makeImages(
  names = ["vol1.zip/001.png", "vol1.zip/002.png", "vol2.rar/001.png"],
): ImageData[] {
  return names.map((name) => ({ name, source: new Blob([name]), orientation: undefined }));
}

beforeEach(() => {
  vi.mocked(getPathKind).mockResolvedValue("archive");
  vi.mocked(getFileList).mockImplementation(async (path) => [path]);
  vi.mocked(extractArchiveImages).mockImplementation(async () => makeImages());
  vi.mocked(readArchiveIdentity).mockImplementation(async (path) => `identity:${path}`);
});

afterEach(() => vi.resetAllMocks());
