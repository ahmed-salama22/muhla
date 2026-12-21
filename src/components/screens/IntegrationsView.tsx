"use client";

import { PageHeader } from "@/components/PageHeader";
import { useShell } from "@/components/shell/ShellContext";
import { SIMULATED } from "@/lib/simulated";
import type { IntegrationCard } from "@/lib/screens/org-screens";

// Integrations (01 §4.13, Simulated; prototype pIntegrations). Connect and Disconnect show the Simulated toast.
export function IntegrationsView({ items }: { items: IntegrationCard[] }) {
  const { toast } = useShell();
  return (
    <>
      <PageHeader
        title="Integrations"
        sub="Where contracts come from and where agents send their work"
      />
      <div className="igrid">
        {items.map((it) => (
          <div className="icard" key={it.provider} data-testid="integration-card">
            <div
              style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}
            >
              <div className="ilogo">
                <i className={it.icon} />
              </div>
              {it.connected ? (
                <span className="badge b-ok">Connected</span>
              ) : (
                <span className="badge b-gray">Not connected</span>
              )}
            </div>
            <b>{it.name}</b>
            <p className="muted" style={{ fontSize: 13 }}>
              {it.desc}
            </p>
            <div>
              <button
                className={`btn btn-sm ${it.connected ? "btn-outline" : "btn-primary"}`}
                onClick={() => toast(SIMULATED)}
              >
                {it.connected ? "Disconnect" : "Connect"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
