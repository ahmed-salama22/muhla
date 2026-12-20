import type { ReactNode } from "react";

// Port of the prototype's empty(ic, h, p, btn): a card with an icon, heading, text and an optional action.
export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: string;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="card">
      <div className="empty">
        <div className="ic">
          <i className={icon} />
        </div>
        <h3>{title}</h3>
        <p>{text}</p>
        {action}
      </div>
    </div>
  );
}
