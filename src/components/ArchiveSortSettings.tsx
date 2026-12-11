import { invoke } from "@tauri-apps/api/core";
import { useAtomValue, useSetAtom } from "jotai";
import { useLayoutEffect, useRef, useState } from "react";
import { appViewMode } from "../atoms/app";
import {
  ARCHIVE_SORT_KEYS,
  DEFAULT_ARCHIVE_SORT_ROWS,
  archiveSortConfigAtom,
  setArchiveSortRowsAtom,
  type ArchiveSortRow,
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
  const rowsRef = useRef<HTMLOListElement>(null);
  const currentFolder = useAtomValue(openingFolderPathAtom);
  const config = useAtomValue(archiveSortConfigAtom);
  const setRows = useSetAtom(setArchiveSortRowsAtom);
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
  const rows = config[folder] ?? DEFAULT_ARCHIVE_SORT_ROWS;
  const assignedKeys = new Set(rows.map((row) => row.key));

  function close() {
    if (!isPicking) setViewMode(AppViewMode.Image);
  }

  function saveRows(nextRows: readonly ArchiveSortRow[]) {
    setError("");
    try {
      setRows(folder, nextRows);
      return true;
    } catch {
      setError("設定を保存できなかった。");
      return false;
    }
  }

  function updateRow(index: number, changes: ArchiveSortRow) {
    saveRows(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...changes } : row)));
  }

  function moveRow(index: number, offset: -1 | 1) {
    const nextRows = [...rows];
    const target = index + offset;
    nextRows[index] = rows[target];
    nextRows[target] = rows[index];
    if (!saveRows(nextRows)) return;

    const row = rowsRef.current?.children[target];
    const buttons = row?.querySelectorAll<HTMLButtonElement>(".archive-sort-reorder button");
    const sameDirection = buttons?.[offset === -1 ? 0 : 1];
    const focusTarget = sameDirection?.disabled ? row?.querySelector("select") : sameDirection;
    focusTarget?.focus();
  }

  async function pickFolder(index?: number) {
    setError("");
    setIsPicking(true);
    try {
      const message =
        index === undefined
          ? "振り分け元のフォルダを選択"
          : `${index + 1} 行目の移動先フォルダを選択`;
      const path = await invoke<string | null>("select_folder", { message });
      if (path === null) return;

      const selected = path.replace(/\/+$/, "") || "/";
      if (index === undefined) setFolder(selected);
      else updateRow(index, { destination: selected });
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
            <ol ref={rowsRef} className="archive-sort-destinations">
              {rows.map(({ key, destination }, index) => {
                const label = `${index + 1} 行目`;
                return (
                  <li key={index}>
                    <select
                      aria-label={`${label}のキー`}
                      value={key ?? ""}
                      onChange={(event) =>
                        updateRow(index, { key: event.currentTarget.value || undefined })
                      }
                    >
                      <option value="">未設定</option>
                      {ARCHIVE_SORT_KEYS.map((option) => (
                        <option
                          key={option}
                          value={option}
                          disabled={option !== key && assignedKeys.has(option)}
                        >
                          {option}
                        </option>
                      ))}
                    </select>
                    <span title={destination} className={destination ? "" : "archive-sort-muted"}>
                      {destination ?? "未設定"}
                    </span>
                    <button
                      type="button"
                      aria-label={`${label}の移動先を選択`}
                      onClick={() => void pickFolder(index)}
                    >
                      選択…
                    </button>
                    <button
                      type="button"
                      aria-label={`${label}の移動先を解除`}
                      disabled={!destination}
                      onClick={() => updateRow(index, { destination: undefined })}
                    >
                      解除
                    </button>
                    <div className="archive-sort-reorder">
                      <button
                        type="button"
                        aria-label={`${label}を上へ移動`}
                        title="上へ移動"
                        disabled={index === 0}
                        onClick={() => moveRow(index, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`${label}を下へ移動`}
                        title="下へ移動"
                        disabled={index === rows.length - 1}
                        onClick={() => moveRow(index, 1)}
                      >
                        ↓
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
      </fieldset>

      <footer className="archive-sort-footer">
        {error ? <p role="alert">{error}</p> : <p>変更は自動で保存される</p>}
      </footer>
    </dialog>
  );
}
