import { invoke } from "@tauri-apps/api/core";

/** キャンセル時は null を返す。 */
export function selectFolder(message: string): Promise<string | null> {
  return invoke("select_folder", { message });
}
