import type { ReactNode } from "react";

// Port of the prototype's ph(title, sub, right).
export function PageHeader({
  title,
  sub,
  right,
}: {
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="ph">
      <div>
        <h1>{title}</h1>
        {sub ? <div className="sub">{sub}</div> : null}
      </div>
      <div className="sp" />
      {right}
    </div>
  );
}
