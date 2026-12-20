"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { DemoUser, Role } from "@/lib/roles";
import { useAssistant } from "../assistant/useAssistant";
import { AssistantPanel } from "./AssistantPanel";
import { MainNav } from "./MainNav";
import { ShellContext, type ShellApi } from "./ShellContext";
import { UserMenu } from "./UserMenu";

interface Overlay {
  content: ReactNode;
  wide: boolean;
}

interface Props {
  user: DemoUser;
  role: Role;
  orgName: string;
  children: ReactNode;
}

// App frame: port of the prototype's #frame (nav, content, assistant, scrim, drawer, modal, menu, toast).
export function Shell({ user, role, orgName, children }: Props) {
  const [navOpen, setNavOpen] = useState(true);
  const asst = useAssistant();
  const { toggle: toggleAsst, ask, openBrief } = asst;
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawer, setDrawer] = useState<Overlay | null>(null);
  const [modal, setModal] = useState<Overlay | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const closeAll = useCallback(() => {
    setDrawer(null);
    setModal(null);
    setMenuOpen(false);
  }, []);

  const api = useMemo<ShellApi>(
    () => ({
      openDrawer: (content, opts) => {
        setModal(null);
        setMenuOpen(false);
        setDrawer({ content, wide: !!opts?.wide });
      },
      openModal: (content, opts) => {
        setDrawer(null);
        setMenuOpen(false);
        setModal({ content, wide: !!opts?.wide });
      },
      closeAll,
      // Same timing as the prototype's toast(): 2.6 s.
      toast: (text) => {
        setToastText(text);
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToastText(null), 2600);
      },
      toggleAssistant: toggleAsst,
      ask,
      openBrief: (contractId, vendor) => openBrief({ contractId, vendor }),
    }),
    [closeAll, toggleAsst, ask, openBrief],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAll();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [closeAll]);

  // Close the user menu on any click outside it (the prototype's document click handler).
  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t?.closest(".menu.user, [data-testid='user-block']")) setMenuOpen(false);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [menuOpen]);

  const overlayOn = !!drawer || !!modal;

  return (
    <ShellContext.Provider value={api}>
      <div className="frame app" id="frame">
        <MainNav
          open={navOpen}
          onToggle={() => setNavOpen((v) => !v)}
          assistantOpen={asst.open}
          onAssistant={api.toggleAssistant}
          user={user}
          orgName={orgName}
          menuOpen={menuOpen}
          onUserMenu={() => setMenuOpen((v) => !v)}
        />
        <div className="main">
          <main className="content" id="content">
            {children}
          </main>
          <AssistantPanel state={asst} role={role} />
        </div>
        <div className={`scrim ${overlayOn ? "on" : ""}`} onClick={closeAll} />
        <div
          className={`drawer ${drawer ? "on" : ""} ${drawer?.wide ? "wide" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-hidden={!drawer}
        >
          {drawer?.content}
        </div>
        <div
          className={`modal ${modal ? "on" : ""} ${modal?.wide ? "wide" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-hidden={!modal}
        >
          {modal?.content}
        </div>
        {menuOpen && <UserMenu role={role} onClose={() => setMenuOpen(false)} />}
        <div className={`toast ${toastText ? "on" : ""}`} role="status">
          <i className="fa-solid fa-circle-check" />
          <span>{toastText}</span>
        </div>
      </div>
    </ShellContext.Provider>
  );
}
