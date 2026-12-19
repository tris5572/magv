import { createStore } from "jotai";
import { DEFAULT_KEYBOARD_CONFIG, hasConflict, keyboardConfigAtom } from "./config";
import { isReserved, shortcutFromEvent } from "../utils/keyboard";

afterEach(() => vi.unstubAllGlobals());

test("破損した設定を無視し、保存に失敗したら元の割り当てを保つ", () => {
  vi.stubGlobal("window", {
    localStorage: {
      getItem: () =>
        JSON.stringify(DEFAULT_KEYBOARD_CONFIG.map((row) => ({ ...row, event: "OPEN_FILE" }))),
      setItem: () => {
        throw new Error("quota");
      },
    },
  });
  const store = createStore();
  expect(store.get(keyboardConfigAtom)).toEqual(DEFAULT_KEYBOARD_CONFIG);
  expect(() => store.set(keyboardConfigAtom, [])).toThrow("quota");
  expect(store.get(keyboardConfigAtom)).toEqual(DEFAULT_KEYBOARD_CONFIG);
});

test("重複は修飾キーも含めて判定し、解除したキーは再利用できる", () => {
  const [first, second] = DEFAULT_KEYBOARD_CONFIG;
  expect(hasConflict([first, second], 1, first)).toBe(true);
  expect(hasConflict([first, second], 1, { ...first, alt: true })).toBe(false);
  expect(hasConflict([{ ...first, key: "" }, second], 1, first)).toBe(false);
});

test("取り消し・メニューのキーは予約し、修飾キーだけでは記録しない", () => {
  const input = {
    key: "0",
    code: "Digit0",
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
  };
  expect(isReserved(input)).toBe(true);
  expect(isReserved({ ...input, shiftKey: true, key: "!" })).toBe(false);
  expect(isReserved({ ...input, key: "w", metaKey: true })).toBe(true);
  expect(shortcutFromEvent({ ...input, key: "Shift", shiftKey: true })).toBeUndefined();
});
