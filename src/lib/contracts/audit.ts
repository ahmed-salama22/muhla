// How an audit_log entry reads in the viewer's History and the event drawer.
import { formatDate } from "../format";

export interface AuditEntry {
  action: string;
  at: string;
  note: string | null;
  user: string | null;
}

const ACTION: Record<string, string> = {
  "field.verify": "Value verified",
  "field.edit": "Value changed",
  "conflict.resolve": "Conflict resolved",
};

export function auditLine(e: AuditEntry): { when: string; who: string; what: string } {
  return {
    when: formatDate(e.at.slice(0, 10)),
    who: e.user ?? "Mohla",
    what: e.note ?? ACTION[e.action] ?? e.action,
  };
}
