import { useAtom } from "jotai";
import type { KeyboardEvent } from "react";
import {
  canReverse,
  DEFAULT_KEYBOARD_CONFIG,
  hasConflict,
  keyboardConfigAtom,
} from "../atoms/config";
import type { KeyboardConfig } from "../types/config";
import { AppEvent, ARCHIVE_SORT_ACTIONS, type SimpleAppEvent } from "../types/event";
import { formatShortcut, isReserved, shortcutFromEvent } from "../utils/keyboard";
import "./KeyboardSettings.css";

const labels: Partial<Record<SimpleAppEvent, string>> = {
  ...ARCHIVE_SORT_ACTIONS,
  [AppEvent.MOVE_NEXT_PAGE]: "次のページ",
  [AppEvent.MOVE_PREV_PAGE]: "前のページ",
  [AppEvent.MOVE_NEXT_SINGLE_IMAGE]: "次の画像（1枚）",
  [AppEvent.MOVE_PREV_SINGLE_IMAGE]: "前の画像（1枚）",
  [AppEvent.MOVE_FIRST_PAGE]: "最初の画像",
  [AppEvent.MOVE_LAST_PAGE]: "最後の画像",
};

export function KeyboardSettings({ setError }: { setError: (text: string) => void }) {
  const [rows, save] = useAtom(keyboardConfigAtom);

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
      setError("設定を保存できなかった。");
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
      <p className="archive-sort-key-help" id="keyboard-help">
        キー欄を選んで使いたいキーを押す。修飾キーも組み合わせられる。
        <br />
        振り分け機能とキーが重なる場合は、振り分けが優先される。
      </p>
      <table>
        <thead>
          <tr>
            <th>操作（右開き）</th>
            <th>キー</th>
            <th>左開き反転</th>
            <th>初期値に戻す</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const original = DEFAULT_KEYBOARD_CONFIG[index];
            const label = labels[row.event] + "（初期値 " + formatShortcut(original) + "）";
            return (
              <tr key={index}>
                <th scope="row">{labels[row.event]}</th>
                <td>
                  <div className="archive-sort-key">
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
                    title="キーと反転を初期値に戻す"
                    onClick={() =>
                      update(index, {
                        ...original,
                        isHorizontalSwitch: Boolean(original.isHorizontalSwitch),
                      })
                    }
                  >
                    {formatShortcut(original)}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
