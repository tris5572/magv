import { openUrl } from "../api/opener";
import { searchAtBrowser } from "./utils";

vi.mock("../api/opener", () => ({ openUrl: vi.fn() }));

test("検索先を開けなかった場合は呼び出し元に失敗を伝える", async () => {
  const error = new Error("offline");
  vi.mocked(openUrl).mockRejectedValueOnce(error);
  await expect(searchAtBrowser("a-b")).rejects.toBe(error);
  expect(openUrl).toHaveBeenCalledWith("https://duckduckgo.com/?t=h_&q=a%20b");
});
