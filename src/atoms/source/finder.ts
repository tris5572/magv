import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { atom } from "jotai";
import { addLogMessageAtom } from "../log";
import { $viewingArchiveFileAtom, viewingImageAtom } from "./state";

const finderPathsAtom = atom((get) => {
  const image = get(viewingImageAtom);
  if (!image) return [];

  const sources = image.type === "single" ? [image.source] : [image.source1, image.source2];
  const paths = sources.filter((source) => typeof source === "string");
  if (paths.length > 0) return paths;

  // アーカイブ内の画像には実ファイルのパスがないため、元のアーカイブを選択する。
  const archiveFile = get($viewingArchiveFileAtom);
  return archiveFile ? [get(archiveFile).path] : [];
});

export const canRevealInFinderAtom = atom((get) => get(finderPathsAtom).length > 0);

export const revealInFinderAtom = atom(null, async (get, set) => {
  const paths = get(finderPathsAtom);
  if (paths.length === 0) return;

  try {
    await revealItemInDir(paths);
  } catch (error) {
    set(
      addLogMessageAtom,
      `Finderで開けなかった: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
});
