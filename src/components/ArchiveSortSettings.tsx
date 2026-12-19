import { SettingsIcon } from "./SettingsIcon";
import { errorMessage } from "../utils/error";
import { selectFolder } from "../api/dialog";
import { useAtomValue, useSetAtom } from "jotai";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  DEFAULT_ARCHIVE_SORT_ROWS,
  archiveSortConfigAtom,
  setArchiveSortRowsAtom,
  type ArchiveSortRow,
} from "../atoms/archiveSorting";
import { openingFolderPathAtom } from "../atoms/source";
import { ARCHIVE_SORT_ACTIONS, isArchiveSortAction } from "../types/event";
import {
  archiveSortKeyFromEvent,
  formatArchiveSortKey,
  normalizeArchiveSortKey,
} from "../utils/archiveSortShortcut";
import "./ArchiveSortSettings.css";

type ArchiveSortSettingsProps = {
  setError: (message: string) => void;
  setBusy: (busy: boolean) => void;
};

export function ArchiveSortSettings({ setError, setBusy }: ArchiveSortSettingsProps) {
  const rowsRef = useRef<HTMLOListElement>(null);
  const focusNewRow = useRef(false);
  const currentFolder = useAtomValue(openingFolderPathAtom);
  const config = useAtomValue(archiveSortConfigAtom);
  const setRows = useSetAtom(setArchiveSortRowsAtom);
  const [selectedFolder, setFolder] = useState(() => currentFolder ?? Object.keys(config)[0]);
  const folder = selectedFolder ?? currentFolder ?? "";

  const folders = [...new Set([currentFolder ?? "", folder, ...Object.keys(config)])].filter(
    Boolean,
  );
  const rows = config[folder] ?? DEFAULT_ARCHIVE_SORT_ROWS;

  useLayoutEffect(() => {
    if (focusNewRow.current) {
      focusNewRow.current = false;
      rowsRef.current?.lastElementChild?.querySelector("input")?.focus();
    }
  }, [rows]);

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

  function recordKey(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key === "Tab" || event.key === "Escape") return;
    event.preventDefault();
    if (event.repeat || event.nativeEvent.isComposing) return;

    const key = archiveSortKeyFromEvent(event);
    if (!key) return;
    if (!normalizeArchiveSortKey(key)) {
      setError("このキーの組み合わせはアプリの操作に使われている。");
      return;
    }
    if (rows.some((row, rowIndex) => rowIndex !== index && row.key === key)) {
      setError("このキーの組み合わせは別の行に設定済み。");
      return;
    }
    updateRow(index, { key });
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
    const focusTarget = sameDirection?.disabled ? row?.querySelector("input") : sameDirection;
    focusTarget?.focus();
  }

  async function pickFolder(index?: number) {
    setError("");
    setBusy(true);
    try {
      const message =
        index === undefined
          ? "振り分け元のフォルダを選択"
          : `${index + 1} 行目の移動先フォルダを選択`;
      const path = await selectFolder(message);
      if (path === null) return;

      const selected = path.replace(/\/+$/, "") || "/";
      if (index === undefined) setFolder(selected);
      else updateRow(index, { destination: selected, action: undefined });
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (!folder) {
    return (
      <section className="archive-intro">
        <img src="/folder.svg" alt="" />
        <h2>振り分け元フォルダを選択</h2>
        <p>フォルダごとに、キーを押したときの移動先や操作を設定できる。</p>
        <button type="button" className="primary" onClick={() => void pickFolder()}>
          <SettingsIcon name="folder" />
          フォルダを選択…
        </button>
      </section>
    );
  }

  return (
    <>
      <div className="archive-sort-source">
        <label htmlFor="archive-sort-source">振り分け元フォルダ</label>
        <select
          id="archive-sort-source"
          value={folder}
          title={folder}
          onChange={(event) => {
            setFolder(event.currentTarget.value);
            setError("");
          }}
        >
          {folders.map((path) => (
            <option key={path} value={path}>
              {path === currentFolder ? `${path}（閲覧中）` : path}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => void pickFolder()}>
          <SettingsIcon name="folder" />
          フォルダを選択…
        </button>
      </div>

      <section aria-labelledby="archive-sort-destination-title">
        <div className="archive-heading">
          <h2 id="archive-sort-destination-title">振り分け先と操作</h2>
          <button
            type="button"
            className="primary"
            onClick={() => {
              focusNewRow.current = saveRows([...rows, {}]);
            }}
          >
            <SettingsIcon name="add" />
            行を追加
          </button>
        </div>
        <p id="archive-sort-key-help" className="settings-key-help">
          キー欄を選んで英数字を押す。⇧ ⌃ ⌥ ⌘ も組み合わせられる。
        </p>
        {!rows.length && (
          <p className="settings-key-help">「行を追加」で最初のキーを設定できる。</p>
        )}
        <ol ref={rowsRef} className="archive-sort-destinations">
          {rows.map(({ key, destination, action }, index) => {
            const label = `${index + 1} 行目`;
            return (
              <li key={index}>
                <div className="settings-key">
                  <input
                    aria-label={`${label}のキー`}
                    aria-describedby="archive-sort-key-help"
                    value={key ? formatArchiveSortKey(key) : ""}
                    placeholder="未設定"
                    readOnly
                    onKeyDown={(event) => recordKey(event, index)}
                  />
                  <button
                    type="button"
                    aria-label={`${label}のキーを解除`}
                    title="キーを解除"
                    disabled={!key}
                    onClick={() => updateRow(index, { key: undefined })}
                  >
                    ×
                  </button>
                </div>
                <select
                  aria-label={`${label}の移動先または操作`}
                  title={destination}
                  value={action ?? ""}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    if (value === "folder") void pickFolder(index);
                    else if (isArchiveSortAction(value))
                      updateRow(index, { action: value, destination: undefined });
                  }}
                >
                  {!action && (
                    <option value="" disabled>
                      {destination ?? "未設定"}
                    </option>
                  )}
                  <option value="folder">移動先フォルダを選択…</option>
                  {Object.entries(ARCHIVE_SORT_ACTIONS).map(([value, name]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label={`${label}の移動先または操作を解除`}
                  disabled={!destination && !action}
                  onClick={() => updateRow(index, { destination: undefined, action: undefined })}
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
                <button
                  type="button"
                  className="delete-row"
                  title="行を削除"
                  aria-label={`${label}を削除`}
                  onClick={() => saveRows(rows.filter((_, rowIndex) => rowIndex !== index))}
                >
                  <SettingsIcon name="delete" />
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
