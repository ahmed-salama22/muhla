"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { INTEGRATIONS_NAV, NAV, activeNavKey, type NavItem } from "@/lib/nav";
import type { DemoUser } from "@/lib/roles";

interface Props {
  open: boolean;
  onToggle: () => void;
  assistantOpen: boolean;
  onAssistant: () => void;
  user: DemoUser;
  orgName: string;
  menuOpen: boolean;
  onUserMenu: () => void;
}

function Item({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      className={`mn-item ${active ? "active" : ""}`}
      href={item.href}
      title={item.label}
      aria-label={item.label}
      aria-current={active ? "page" : undefined}
    >
      <span className="mnt">
        <i className={item.icon} />
      </span>
      <span className="mnl">{item.label}</span>
    </Link>
  );
}

// Port of the prototype's .mainnav markup and renderNav().
export function MainNav({
  open,
  onToggle,
  assistantOpen,
  onAssistant,
  user,
  orgName,
  menuOpen,
  onUserMenu,
}: Props) {
  const active = activeNavKey(usePathname());
  return (
    <nav className={`mainnav ${open ? "" : "mini"}`} aria-label="Main">
      <div>
        <button
          className="brand"
          onClick={onToggle}
          title={open ? "Collapse menu" : "Expand menu"}
          aria-label={open ? "Collapse menu" : "Expand menu"}
          aria-expanded={open}
        >
          <div className="bm">
            <i className="fa-solid fa-file-signature" />
          </div>
          <div className="btx">
            <b>Mohla</b>
            <span>Contract intelligence</span>
          </div>
          <i className="fa-solid fa-angles-left chev" />
        </button>
        <div className="mn-group">
          {NAV.map((item) => (
            <Item key={item.key} item={item} active={active === item.key} />
          ))}
        </div>
      </div>
      <div>
        <div className="mn-group">
          <button
            className={`mn-item ${assistantOpen ? "active" : ""}`}
            onClick={onAssistant}
            title="Assistant"
            aria-label="Assistant"
          >
            <span className="mnt">
              <i className="fa-solid fa-wand-magic-sparkles" />
            </span>
            <span className="mnl">Assistant</span>
          </button>
          <Item item={INTEGRATIONS_NAV} active={active === INTEGRATIONS_NAV.key} />
        </div>
        <button
          className="mn-user"
          onClick={onUserMenu}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="View as, Reset demo data"
          data-testid="user-block"
        >
          <div className="av">{user.initials}</div>
          <div className="utx" style={{ minWidth: 0 }}>
            <div className="nm">{user.name}</div>
            <div className="co">
              {user.title} · {orgName}
            </div>
          </div>
        </button>
      </div>
    </nav>
  );
}
