// Shown inside the shell while a page's server data loads.
export default function Loading() {
  return (
    <div className="card" role="status" aria-live="polite" data-testid="page-loading">
      <div className="empty">
        <div className="ic">
          <i className="fa-solid fa-spinner fa-spin" />
        </div>
        <p>Loading…</p>
      </div>
    </div>
  );
}
