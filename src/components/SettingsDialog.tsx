import { SettingsIcon } from "./SettingsIcon";
import { useAtomValue, useSetAtom } from "jotai";
import { useLayoutEffect, useRef, useState } from "react";
import { appViewMode } from "../atoms/app";
import { AppViewMode } from "../types/app";
import { ArchiveSortSettings } from "./ArchiveSortSettings";
import { KeyboardSettings } from "./KeyboardSettings";
import "./SettingsDialog.css";

const sections = [
  { id: "archive", label: "アーカイブの振り分け" },
  { id: "keyboard", label: "操作キー" },
] as const;

type Section = (typeof sections)[number]["id"];

export function SettingsDialog() {
  const viewMode = useAtomValue(appViewMode);
  return viewMode === AppViewMode.Setting ? <SettingsModal /> : null;
}

function SettingsModal() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const setViewMode = useSetAtom(appViewMode);
  const [section, setSection] = useState<Section>("archive");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function close() {
    if (!busy) setViewMode(AppViewMode.Image);
  }

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog"
      aria-labelledby="settings-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header className="settings-header">
        <h1 id="settings-title">
          <SettingsIcon name="settings" />
          設定
        </h1>
        <nav aria-label="設定の種類">
          {sections.map(({ id, label }) => (
            <button
              type="button"
              key={id}
              disabled={busy}
              aria-pressed={section === id}
              onClick={() => {
                setSection(id);
                setError("");
              }}
            >
              <SettingsIcon name={id === "archive" ? "folder" : "keyboard"} />
              {label}
            </button>
          ))}
        </nav>
        <button
          type="button"
          disabled={busy}
          onClick={close}
          aria-label="閉じる"
          title="閉じる（Esc）"
        >
          <SettingsIcon name="close" />
        </button>
      </header>

      {/* 設定を切り替えても選択中の振り分け元を保持する。 */}
      <fieldset hidden={section !== "archive"} className="settings-content" disabled={busy}>
        <ArchiveSortSettings setError={setError} setBusy={setBusy} />
      </fieldset>
      {section === "keyboard" && (
        <div className="settings-content">
          <KeyboardSettings setError={setError} />
        </div>
      )}

      <footer className="settings-footer">
        {error ? <p role="alert">{error}</p> : <p className="autosave">変更は自動保存</p>}
        <span>
          <kbd>Esc</kbd> 閉じる
        </span>
      </footer>
    </dialog>
  );
}
