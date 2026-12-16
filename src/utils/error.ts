/** Tauri の文字列エラーと JavaScript の例外を同じ形式で表示する。 */
export function errorMessage(error: unknown): string {
  if (typeof error === "string" && error.trim()) return error;
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string" &&
    error.message.trim()
  )
    return error.message;
  return "不明なエラー";
}
