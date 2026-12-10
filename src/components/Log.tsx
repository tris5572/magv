import { useAtomValue } from "jotai";
import { logMessageAtom } from "../atoms/log";

const WRAPPER_STYLE: React.CSSProperties = {
  position: "absolute",
  bottom: 0,
  left: 0,
  maxWidth: "min(30rem, 100%)",
  overflowWrap: "anywhere",
  backgroundColor: "rgba(128, 128, 128, 0.5)",
  color: "white",
};

/**
 * ログのメッセージを表示するコンポーネント
 */
export function Log() {
  const message = useAtomValue(logMessageAtom);

  // メッセージの改行コードを br タグに変換する
  // const outputMessage = message.replace(/\n/g, "<br />");

  return (
    <div role="status" style={WRAPPER_STYLE}>
      {message.split("\n").map((line, index) => (
        <div key={index}>{line}</div>
      ))}
    </div>
  );
}
