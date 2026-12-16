import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { moveArchive, readArchiveIdentity } from "./archive";
import { selectFolder } from "./dialog";
import { listenFileDrop, syncNativeCursor } from "./window";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));

afterEach(() => vi.resetAllMocks());

const moveOptions = {
  source: "/in/book.zip",
  destination: "/out/book.zip",
  addSuffix: true,
  expectedIdentity: "original",
};

test("書庫の識別子が取得できない場合は null を返す", async () => {
  vi.mocked(invoke).mockResolvedValueOnce(null);
  await expect(readArchiveIdentity(moveOptions.source)).resolves.toBeNull();
  expect(invoke).toHaveBeenCalledExactlyOnceWith("get_archive_identity", {
    path: moveOptions.source,
  });
});

test("移動結果は Rust が返した実際のパスと識別子に変換する", async () => {
  vi.mocked(invoke).mockResolvedValueOnce(["/out/book_.zip", "moved"]);
  await expect(moveArchive(moveOptions)).resolves.toEqual({
    path: "/out/book_.zip",
    identity: "moved",
  });
  expect(invoke).toHaveBeenCalledExactlyOnceWith("move_archive", moveOptions);
});

test("移動失敗の理由を呼び出し元に伝える", async () => {
  vi.mocked(invoke).mockRejectedValueOnce("移動元が変更された");
  await expect(moveArchive(moveOptions)).rejects.toBe("移動元が変更された");
});

test.each([null, "/out"])("フォルダ選択結果 %s をそのまま返す", async (result) => {
  vi.mocked(invoke).mockResolvedValueOnce(result);
  await expect(selectFolder("移動先を選択")).resolves.toBe(result);
  expect(invoke).toHaveBeenCalledExactlyOnceWith("select_folder", { message: "移動先を選択" });
});

test("ドロップしたパスを順番通りに通知し、購読解除関数を返す", async () => {
  const onDrop = vi.fn();
  const unlisten = vi.fn();
  vi.mocked(listen).mockResolvedValueOnce(unlisten);
  expect(await listenFileDrop(onDrop)).toBe(unlisten);
  const [event, handler] = vi.mocked(listen).mock.calls[0];
  expect(event).toBe("tauri://drag-drop");
  handler({ event, id: 1, payload: { paths: ["/b.zip", "/a.zip"] } });
  expect(onDrop).toHaveBeenCalledExactlyOnceWith(["/b.zip", "/a.zip"]);
});

test("カーソルの非表示直後に再表示を要求した場合、最新の状態だけを反映する", async () => {
  vi.mocked(isTauri).mockReturnValue(true);
  syncNativeCursor(true);
  syncNativeCursor(false);
  await vi.waitFor(() =>
    expect(invoke).toHaveBeenCalledExactlyOnceWith("set_native_cursor_hidden", { hidden: false }),
  );
});
