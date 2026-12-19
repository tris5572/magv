import { SettingsIcon } from "./SettingsIcon";
import { useAtom } from "jotai";
import { useState, type Dispatch, type SetStateAction, type KeyboardEvent } from "react";
import {
  canReverse,
  DEFAULT_KEYBOARD_CONFIG,
  hasConflict,
  keyboardConfigAtom,
} from "../atoms/config";
import type { KeyboardConfig } from "../types/config";
import { AppEvent, ARCHIVE_SORT_ACTIONS, type SimpleAppEvent } from "../types/event";
import { formatShortcut, isReserved, shortcutFromEvent, sameShortcut } from "../utils/keyboard";
import "./KeyboardSettings.css";

const saveFailure = "設定を保存できなかった。";

const labels: Partial<Record<SimpleAppEvent, string>> = {
  ...ARCHIVE_SORT_ACTIONS,
  [AppEvent.MOVE_NEXT_PAGE]: "次のページ",
  [AppEvent.MOVE_PREV_PAGE]: "前のページ",
  [AppEvent.MOVE_NEXT_SINGLE_IMAGE]: "次の画像（1枚）",
  [AppEvent.MOVE_PREV_SINGLE_IMAGE]: "前の画像（1枚）",
  [AppEvent.MOVE_FIRST_PAGE]: "最初の画像",
  [AppEvent.MOVE_LAST_PAGE]: "最後の画像",
};

export function KeyboardSettings({ setError }: { setError: Dispatch<SetStateAction<string>> }) {
  const [rows, save] = useAtom(keyboardConfigAtom);

  const [query, setQuery] = useState("");
  const visibleRows = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => labels[row.event]?.toLowerCase().includes(query.trim().toLowerCase()));

  function update(index: number, changes: Partial<KeyboardConfig>) {
    const next = { ...rows[index], ...changes };
    if (hasConflict(rows, index, next)) {
      setError("このキーは別の行に設定済み。先にその行のキーを解除してください。");
      return;
    }
    try {
      save(rows.map((row, i) => (i === index ? next : row)));
      setError("");
    } catch {
      setError(saveFailure);
    }
  }

  function record(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key === "Tab" || event.key === "Escape") return;
    event.preventDefault();
    if (event.repeat || event.nativeEvent.isComposing) return;
    const shortcut = shortcutFromEvent(event);
    if (!shortcut) return;
    if (isReserved(event)) {
      setError("このキーはアプリの操作に使われている。");
      return;
    }
    update(index, shortcut);
  }

  return (
    <section className="keyboard-settings">
      <div className="keyboard-tools">
        <label>
          <SettingsIcon name="search" />
          <input
            type="search"
            placeholder="操作名で検索"
            aria-label="操作名で検索"
            value={query}
            onChange={(event) => {
              setQuery(event.currentTarget.value);
              setError((message) => (message === saveFailure ? message : ""));
            }}
          />
        </label>
        <p className="settings-key-help" id="keyboard-help">
          キー欄を選んで新しいキーを押す。
          <br />
          振り分けと重なる場合は振り分けを優先。
        </p>
      </div>
      <table>
        <thead>
          <tr>
            <th>操作（右開き）</th>
            <th>キー</th>
            <th>
              左開き<span>反転</span>
            </th>
            <th>
              初期値<span>に戻す</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {visibleRows.map(({ row, index }) => {
            const original = DEFAULT_KEYBOARD_CONFIG[index];
            const changed =
              !sameShortcut(row, original) ||
              Boolean(row.isHorizontalSwitch) !== Boolean(original.isHorizontalSwitch);
            const label = labels[row.event] + "（初期値 " + formatShortcut(original) + "）";
            return (
              <tr key={index} className={changed ? "changed" : undefined}>
                <th scope="row">{labels[row.event]}</th>
                <td>
                  <div className="settings-key">
                    <input
                      readOnly
                      value={formatShortcut(row)}
                      placeholder="未設定"
                      aria-label={label + "のキー"}
                      aria-describedby="keyboard-help"
                      onKeyDown={(event) => record(event, index)}
                    />
                    <button
                      type="button"
                      disabled={!row.key}
                      aria-label={label + "のキーを解除"}
                      onClick={() => update(index, { key: "" })}
                    >
                      ×
                    </button>
                  </div>
                </td>
                <td>
                  {canReverse(row) && (
                    <input
                      type="checkbox"
                      aria-label={label + "を左開きで反転"}
                      checked={Boolean(row.isHorizontalSwitch)}
                      onChange={(event) =>
                        update(index, { isHorizontalSwitch: event.currentTarget.checked })
                      }
                    />
                  )}
                </td>
                <td>
                  <button
                    type="button"
                    aria-label={label + "に戻す"}
                    disabled={!changed}
                    title="キーと反転を初期値に戻す"
                    onClick={() =>
                      update(index, {
                        ...original,
                        isHorizontalSwitch: Boolean(original.isHorizontalSwitch),
                      })
                    }
                  >
                    {changed && <SettingsIcon name="reset" />}
                    {formatShortcut(original)}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!visibleRows.length && (
        <p role="status">該当する操作がない。別の操作名で検索してください。</p>
      )}
    </section>
  );
}
