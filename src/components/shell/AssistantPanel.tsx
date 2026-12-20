"use client";

// Assistant panel host (T1: empty). Header and footer ported from the prototype's renderAsst();
// answers, suggestions and contexts arrive in T12.
export function AssistantPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <aside className={`asst ${open ? "on" : ""}`} aria-label="Assistant" aria-hidden={!open}>
      <div className="ah">
        <div className="aic">
          <i className="fa-solid fa-wand-magic-sparkles" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>Assistant</b>
          <div className="ctx">Asking across all contracts</div>
        </div>
        <button className="ibtn" onClick={onClose} aria-label="Close">
          <i className="fa-solid fa-xmark" />
        </button>
      </div>
      <div className="ab">
        <p className="muted">
          Answers come from your contracts only, and every fact links to the clause it came from.
        </p>
      </div>
      <form className="af" onSubmit={(e) => e.preventDefault()}>
        <div className="abox">
          <textarea
            placeholder="Ask about your contracts"
            aria-label="Ask about your contracts"
            disabled
          />
          <button className="btn btn-primary btn-sm" type="submit" aria-label="Send" disabled>
            <i className="fa-solid fa-arrow-up" />
          </button>
        </div>
      </form>
    </aside>
  );
}
