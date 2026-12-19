import { useAtomValue, useSetAtom } from "jotai";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { handleEventAtom } from "../atoms/event";
import {
  nextSourceNameWithoutExtensionAtom,
  openingSourcePathWithoutExtension,
  prevSourceNameWithoutExtensionAtom,
} from "../atoms/source";
import { AppEvent } from "../types/event";

/** リネームボックスのスタイル */
const RENAME_BOX_STYLE: CSSProperties = {
  position: "absolute",
  top: "50%",
  left: "50%",
  transform: "translate(-50%, -50%)",
  width: "min(42rem, 90%)",
  overflowWrap: "anywhere",
  backgroundColor: "var(--panel)",
  color: "var(--muted)",
  backdropFilter: "blur(8px)",
  padding: "1.6rem",
  border: "1px solid var(--line)",
  boxShadow: "0 10px 40px #0008",
  borderRadius: "1.6rem",
};

/** ファイル名のスタイル */
const FILE_NAME_STYLE: CSSProperties = {
  paddingLeft: "0.25rem",
  fontSize: "1.3rem",
};

/** テキストボックスのスタイル */
const TEXT_BOX_STYLE: CSSProperties = {
  width: "100%",
  backgroundColor: "#090b19",
  borderRadius: "0.5rem",
  padding: "0.8rem",
  margin: "0.25rem 0",
  border: "1px solid var(--accent)",
  fontSize: "1.4rem",
};

/**
 * ファイルのリネーム情報を入力するビュー
 *
 * テキストボックスにフォーカスを当てる useEffect をビューの表示時に発火させるため、外部で表示/非表示を切り替える
 */
export function RenameBox() {
  const [isComposing, setIsComposing] = useState(false); // 変換中かどうか
  const inputRef = useRef<HTMLInputElement>(null);
  const defaultValue = useAtomValue(openingSourcePathWithoutExtension);
  const prevFileName = useAtomValue(prevSourceNameWithoutExtensionAtom);
  const nextFileName = useAtomValue(nextSourceNameWithoutExtensionAtom);
  const handleEvent = useSetAtom(handleEventAtom);

  // 表示したとき、テキストボックスにフォーカスを当てて中身を選択する
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  /** テキストフィールドのキー押下時のイベントハンドラ */
  function handleKeyDown(event: React.KeyboardEvent) {
    // キー入力がアプリのイベントとして伝わらないようにする
    event.stopPropagation();

    // 変換中以外で Enter が押されたときにリネームする
    if (event.key === "Enter" && !isComposing) {
      const value = inputRef.current?.value;
      if (!value) {
        return;
      }
      // ファイル名変更イベントを発火し、リネームビューを閉じる
      void handleEvent({ event: AppEvent.RENAME_SOURCE, payload: value });
    }
    // Esc 押下時（変換中以外）は、変更を反映せずに閉じる
    if (event.key === "Escape" && !isComposing) {
      event.preventDefault();
      void handleEvent(AppEvent.CLOSE_RENAME_VIEW);
    }
  }

  return (
    <div style={RENAME_BOX_STYLE}>
      <div>
        <div style={FILE_NAME_STYLE}>{prevFileName}</div>
        <div>
          <input
            type="text"
            aria-label="ファイル名"
            style={TEXT_BOX_STYLE}
            ref={inputRef}
            defaultValue={defaultValue}
            onKeyDown={handleKeyDown}
            onCompositionStart={() => setIsComposing(true)}
            onCompositionEnd={() => {
              // 変換確定直後にフラグがオフになり、イベントハンドラでの Enter 押下処理（変換中判定）が正しく動かないため少し遅延させる
              setTimeout(() => setIsComposing(false), 10);
            }}
          />
        </div>
        <div style={FILE_NAME_STYLE}>{nextFileName}</div>
      </div>
    </div>
  );
}
