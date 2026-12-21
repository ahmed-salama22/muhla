"use client";

// A page that throws (database down, bad data) shows this instead of a blank screen.
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card" role="alert">
      <div className="empty">
        <div className="ic">
          <i className="fa-solid fa-triangle-exclamation" />
        </div>
        <h3>Something went wrong</h3>
        <p>This page couldn’t load. Try again in a moment.</p>
        <button className="btn btn-primary" onClick={reset}>
          Try again
        </button>
      </div>
    </div>
  );
}
