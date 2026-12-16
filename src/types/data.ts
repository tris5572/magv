import type { ImageOrientation } from "./image";

/**
 * 1つの画像のデータ
 */
export type ImageData = {
  /**
   * 画像ファイル名
   */
  name: string;
  /**
   * 表示する画像のソース
   *
   * - 画像を Blob に変換したデータ
   * - 画像のパス
   *
   * 表示処理の中で自動判定するため、まとめて保持可能
   */
  source: Blob | string;
  /**
   * 画像の向き
   *
   * 向きを未取得の状態、または取得できなかった場合は `undefined`
   *
   * （画像サイズ取得のためには非同期関数を実行する必要があるため、初期状態では未確定）
   */
  orientation: ImageOrientation | undefined;
};

/** ページ計算に必要な、すべての閲覧元に共通する情報。 */
export type DataSource = { images: ImageData[] };

/**
 * 各データソース（パス）に対して保持する、最後に開いたインデックス
 */
export type LastIndex = {
  path: string;
  index: number;
};

export type ArchiveSortRow = Readonly<{ key?: string; destination?: string }>;
