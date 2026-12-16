import { atom } from "jotai";
import { errorMessage } from "../utils/error";

const MAX_MESSAGES = 5;
const messagesAtom = atom<readonly string[]>([]);

export const logMessageAtom = atom((get) =>
  get(messagesAtom)
    .map((message) => message + "\n")
    .join(""),
);

export const addLogMessageAtom = atom(null, (get, set, message: string) => {
  const messages = get(messagesAtom);
  if (messages.at(-1) === message) return;
  set(messagesAtom, [...messages, message].slice(-MAX_MESSAGES));
});

export const clearLogMessageAtom = atom(null, (_, set) => {
  set(messagesAtom, []);
});

export const logErrorAtom = atom(null, (_get, set, error: unknown, context?: string) => {
  const reason = errorMessage(error);
  set(addLogMessageAtom, context ? `${context}: ${reason}` : reason);
});
