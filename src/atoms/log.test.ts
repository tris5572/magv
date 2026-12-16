import { createStore } from "jotai";
import { clearLogMessageAtom, logErrorAtom, logMessageAtom } from "./log";

test("連続する同じエラーをまとめ、直近5件を表示する", () => {
  const store = createStore();
  for (const reason of ["a", "b", "c", "d", "e", "f", new Error("f")]) {
    store.set(logErrorAtom, reason);
  }
  expect(store.get(logMessageAtom)).toBe("b\nc\nd\ne\nf\n");
  store.set(clearLogMessageAtom);
  expect(store.get(logMessageAtom)).toBe("");
  store.set(logErrorAtom, "f");
  expect(store.get(logMessageAtom)).toBe("f\n");
});
