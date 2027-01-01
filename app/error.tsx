"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="auth">
      <section>
        <h1>Ledger unavailable</h1>
        <p>
          Check your connection and try again. If a save was interrupted, check
          your entries before resubmitting.
        </p>
        <button className="primary" onClick={reset}>
          Retry
        </button>{" "}
        <a href="/">Return home</a>
      </section>
    </main>
  );
}
