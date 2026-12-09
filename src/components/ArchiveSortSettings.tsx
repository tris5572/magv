import { invoke } from "@tauri-apps/api/core";
import { useAtomValue, useSetAtom } from "jotai";
import { useLayoutEffect, useRef, useState } from "react";
import { appViewMode } from "../atoms/app";
import {
  ARCHIVE_SORT_KEYS,
  archiveSortConfigAtom,
  setArchiveSortDestinationAtom,
  type ArchiveSortKey,
} from "../atoms/archiveSorting";
import { openingFolderPathAtom } from "../atoms/source";
import { AppViewMode } from "../types/app";
import "./ArchiveSortSettings.css";

export function ArchiveSortSettings() {
  const viewMode = useAtomValue(appViewMode);
  return viewMode === AppViewMode.Setting ? <SettingsDialog /> : null;
}

function SettingsDialog() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const currentFolder = useAtomValue(openingFolderPathAtom);
  const config = useAtomValue(archiveSortConfigAtom);
  const setDestination = useSetAtom(setArchiveSortDestinationAtom);
  const setViewMode = useSetAtom(appViewMode);
  const [folder, setFolder] = useState(() => currentFolder ?? Object.keys(config)[0] ?? "");
  const [isPicking, setIsPicking] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const folders = [...new Set([currentFolder ?? "", folder, ...Object.keys(config)])].filter(
    Boolean,
  );
  const destinations = config[folder];

  function close() {
    if (!isPicking) setViewMode(AppViewMode.Image);
  }

  function saveDestination(key: ArchiveSortKey, destination: string | undefined) {
    setError("");
    try {
      setDestination(folder, key, destination);
    } catch {
      setError("設定を保存できなかった。");
    }
  }

  async function pickFolder(key?: ArchiveSortKey) {
    setError("");
    setIsPicking(true);
    try {
      const message = key ? `${key} キーの移動先フォルダを選択` : "振り分け元のフォルダを選択";
      const path = await invoke<string | null>("select_folder", { message });
      if (path === null) return;

      const selected = path.replace(/\/+$/, "") || "/";
      if (key) saveDestination(key, selected);
      else setFolder(selected);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsPicking(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="archive-sort-settings"
      aria-labelledby="archive-sort-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header className="archive-sort-header">
        <h1 id="archive-sort-title">アーカイブの振り分け</h1>
        <button type="button" disabled={isPicking} onClick={close}>
          閉じる
        </button>
      </header>

      <fieldset className="archive-sort-content" disabled={isPicking}>
        <div className="archive-sort-source">
          <label htmlFor="archive-sort-source">振り分け元フォルダ</label>
          <select
            id="archive-sort-source"
            value={folder}
            title={folder}
            disabled={folders.length === 0}
            onChange={(event) => {
              setFolder(event.currentTarget.value);
              setError("");
            }}
          >
            {folder === "" && <option value="">フォルダを選択してください</option>}
            {folders.map((path) => (
              <option key={path} value={path}>
                {path === currentFolder ? `${path}（閲覧中）` : path}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => void pickFolder()}>
            フォルダを選択…
          </button>
        </div>

        {folder && (
          <section aria-labelledby="archive-sort-destination-title">
            <h2 id="archive-sort-destination-title">キーごとの移動先</h2>
            <ul className="archive-sort-destinations">
              {ARCHIVE_SORT_KEYS.map((key) => {
                const destination = destinations?.[key];
                return (
                  <li key={key}>
                    <kbd>{key}</kbd>
                    <span title={destination} className={destination ? "" : "archive-sort-muted"}>
                      {destination ?? "未設定"}
                    </span>
                    <button
                      type="button"
                      aria-label={`${key} キーの移動先を選択`}
                      onClick={() => void pickFolder(key)}
                    >
                      選択…
                    </button>
                    <button
                      type="button"
                      aria-label={`${key} キーの移動先を解除`}
                      disabled={!destination}
                      onClick={() => saveDestination(key, undefined)}
                    >
                      解除
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </fieldset>

      <footer className="archive-sort-footer">
        {error ? <p role="alert">{error}</p> : <p>変更は自動で保存される</p>}
      </footer>
    </dialog>
  );
}
