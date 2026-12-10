import { useAtomValue } from "jotai";
import type { CSSProperties } from "react";
import { archiveSortErrorAtom } from "../atoms/archiveSorting";

const WRAPPER_STYLE: CSSProperties = {
  position: "fixed",
  top: "1.6rem",
  left: "50%",
  transform: "translateX(-50%)",
  width: "max-content",
  maxWidth: "min(48rem, calc(100% - 3.2rem))",
  zIndex: 2,
  pointerEvents: "none",
};

const MESSAGE_STYLE: CSSProperties = {
  padding: "1.2rem 1.6rem",
  borderRadius: "0.8rem",
  backgroundColor: "#b91c1c",
  color: "#fff",
  boxShadow: "0 0.4rem 1.6rem #0008",
  fontSize: "1.4rem",
  lineHeight: 1.5,
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
};

export function ArchiveSortError() {
  const message = useAtomValue(archiveSortErrorAtom);

  return (
    <div role="alert" style={WRAPPER_STYLE}>
      {message && <div style={MESSAGE_STYLE}>{message}</div>}
    </div>
  );
}
