export const AppEvent = {
  OPEN_FILE: "OPEN_FILE",
  MOVE_INDEX: "MOVE_INDEX",
  SORT_ARCHIVE: "SORT_ARCHIVE",
  REVEAL_IN_FINDER: "REVEAL_IN_FINDER",
  TOGGLE_MAGNIFIER: "TOGGLE_MAGNIFIER",
  /** 次のページへ移動する */
  MOVE_NEXT_PAGE: "MOVE_NEXT_PAGE",
  /** 前のページへ移動する */
  MOVE_PREV_PAGE: "MOVE_PREV_PAGE",
  /** 1枚だけ次の画像へ移動する */
  MOVE_NEXT_SINGLE_IMAGE: "MOVE_NEXT_SINGLE_IMAGE",
  /** 1枚だけ前の画像へ移動する */
  MOVE_PREV_SINGLE_IMAGE: "MOVE_PREV_SINGLE_IMAGE",
  /** 最初の画像へ移動する */
  MOVE_FIRST_PAGE: "MOVE_FIRST_PAGE",
  /** 最後の画像へ移動する */
  MOVE_LAST_PAGE: "MOVE_LAST_PAGE",
  /** 次のデータソースへ切り替える */
  SWITCH_NEXT_SOURCE: "SWITCH_NEXT_SOURCE",
  /** 前のデータソースへ切り替える */
  SWITCH_PREV_SOURCE: "SWITCH_PREV_SOURCE",
  /** ランダムなデータソースへ切り替える */
  SWITCH_RANDOM_SOURCE: "SWITCH_RANDOM_SOURCE",
  /** ファイル名の先頭にビックリマークを付与する */
  ADD_EXCLAMATION_MARK: "ADD_EXCLAMATION_MARK",
  /** リネーム入力ビューを表示する */
  OPEN_RENAME_VIEW: "OPEN_RENAME_VIEW",
  /** リネーム入力ビューを閉じる */
  CLOSE_RENAME_VIEW: "CLOSE_RENAME_VIEW",
  /** データソースをリネームする */
  RENAME_SOURCE: "RENAME_SOURCE",
  /** ファイル名で検索する */
  SEARCH_FILE_NAME: "SEARCH_FILE_NAME",
  /** 現在のページの表示を更新する（ページを切り替えない） */
  UPDATE_PAGE: "UPDATE_PAGE",
} as const;

/**
 * アプリケーションで発生するイベント
 */
export type AppEvent = (typeof AppEvent)[keyof typeof AppEvent];

type CommandWithPayload =
  | { event: typeof AppEvent.OPEN_FILE; payload: string }
  | { event: typeof AppEvent.MOVE_INDEX; payload: number }
  | { event: typeof AppEvent.SORT_ARCHIVE; payload: "0" | ArchiveSortRow }
  | { event: typeof AppEvent.RENAME_SOURCE; payload: string };

/** キー設定などから引数なしで実行できる操作。 */
export type SimpleAppEvent = Exclude<AppEvent, CommandWithPayload["event"]>;

export const ARCHIVE_SORT_ACTIONS = {
  [AppEvent.ADD_EXCLAMATION_MARK]: "! を追加",
  [AppEvent.OPEN_RENAME_VIEW]: "名前を変更",
  [AppEvent.SEARCH_FILE_NAME]: "名前で検索",
  [AppEvent.REVEAL_IN_FINDER]: "Finderで表示",
  [AppEvent.SWITCH_PREV_SOURCE]: "前のアーカイブ",
  [AppEvent.SWITCH_NEXT_SOURCE]: "次のアーカイブ",
  [AppEvent.SWITCH_RANDOM_SOURCE]: "ランダムに開く",
} as const satisfies Partial<Record<SimpleAppEvent, string>>;

export type ArchiveSortAction = keyof typeof ARCHIVE_SORT_ACTIONS;
export type ArchiveSortRow = Readonly<{
  key?: string;
  destination?: string;
  action?: ArchiveSortAction;
}>;

export function isArchiveSortAction(value: unknown): value is ArchiveSortAction {
  return typeof value === "string" && Object.hasOwn(ARCHIVE_SORT_ACTIONS, value);
}

export type AppCommand = SimpleAppEvent | CommandWithPayload;
