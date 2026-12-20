import { PageHeader } from "@/components/PageHeader";
import { NOT_YET, ToastButton } from "@/components/ToastButton";

// Agents. The prototype has no empty state here; T1 shows its header and notice. Agent cards arrive in T15.
export default function AgentsPage() {
  return (
    <>
      <PageHeader
        title="Agents"
        sub="Work that runs on its own and reaches you in Slack, Teams or email"
        right={
          <ToastButton className="btn btn-primary" message={NOT_YET}>
            <i className="fa-solid fa-plus" />
            New agent
          </ToastButton>
        }
      />
      <div className="alert a-info">
        <i className="fa-solid fa-shield-halved" />
        <span>
          Agents message your own team. Anything addressed to a vendor is saved as a draft for a
          person to send.
        </span>
      </div>
    </>
  );
}
