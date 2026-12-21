import Link from "next/link";

// 404 for any unknown URL: a plain card with a way back (kept outside the app shell so it never needs the database).
export default function NotFound() {
  return (
    <main style={{ maxWidth: 520, margin: "12vh auto", padding: "0 16px" }}>
      <div className="card">
        <div className="empty">
          <div className="ic">
            <i className="fa-regular fa-file-circle-question" />
          </div>
          <h3>Page not found</h3>
          <p>This page doesn’t exist, or the contract it pointed to was deleted.</p>
          <Link className="btn btn-primary" href="/contracts">
            Back to Contracts
          </Link>
        </div>
      </div>
    </main>
  );
}
