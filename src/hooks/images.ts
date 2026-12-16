import { handleEventAtom } from "../atoms/event";
import { AppEvent } from "../types/event";
import { useCallback } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { imageListAtom, openingImageIndexAtom } from "../atoms/source";

/**
 * 表示画像に関する情報を扱うカスタムフック
 */
export function useImageData() {
  const index = useAtomValue(openingImageIndexAtom);
  const list = useAtomValue(imageListAtom);
  const handleEvent = useSetAtom(handleEventAtom);
  const moveIndex = useCallback(
    (index: number) => handleEvent({ event: AppEvent.MOVE_INDEX, payload: index }),
    [handleEvent],
  );

  return { index, list, moveIndex };
}
