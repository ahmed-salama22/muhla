"use client";

import type { ReactNode } from "react";
import { useShell } from "./shell/ShellContext";

// A prototype button whose feature arrives in a later task. It keeps the prototype's look and says so in a toast.
export function ToastButton({
  className,
  message,
  children,
}: {
  className: string;
  message: string;
  children: ReactNode;
}) {
  const { toast } = useShell();
  return (
    <button className={className} onClick={() => toast(message)}>
      {children}
    </button>
  );
}

export const NOT_YET = "Not available yet in this build";

export { UploadButton } from "./upload/UploadButton";
