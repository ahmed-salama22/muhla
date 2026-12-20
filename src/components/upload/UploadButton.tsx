"use client";

import { useShell } from "../shell/ShellContext";
import { UploadModal } from "./UploadModal";

// The prototype's uploadBtn: opens the upload modal (01 §4.4).
export function UploadButton() {
  const { openModal } = useShell();
  return (
    <button className="btn btn-primary" onClick={() => openModal(<UploadModal />)}>
      <i className="fa-solid fa-arrow-up-from-bracket" />
      Upload contracts
    </button>
  );
}
