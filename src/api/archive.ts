import { invoke } from "@tauri-apps/api/core";

export function readArchiveIdentity(path: string): Promise<string | null> {
  return invoke("get_archive_identity", { path });
}

type MoveArchiveOptions = {
  source: string;
  destination: string;
  addSuffix: boolean;
  expectedIdentity: string;
};

export type MovedArchive = { path: string; identity: string };

export async function moveArchive(options: MoveArchiveOptions): Promise<MovedArchive> {
  const [path, identity] = await invoke<[string, string]>("move_archive", options);
  return { path, identity };
}
