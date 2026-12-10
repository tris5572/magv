import { invoke } from "@tauri-apps/api/core";

export function readArchiveIdentity(path: string): Promise<string | null> {
  return invoke("get_archive_identity", { path });
}
