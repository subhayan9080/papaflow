"use client";

import { CircleAlert, RotateCcw } from "lucide-react";

export default function HomeError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="app-error" role="alert">
      <span className="app-error-icon" aria-hidden="true">
        <CircleAlert size={24} />
      </span>
      <h1>We couldn&apos;t load your home screen</h1>
      <p>
        Something went wrong while loading your workspace. Your workflows and runs are safe.
        {error.digest ? ` Reference: ${error.digest}` : ""}
      </p>
      <div className="app-error-actions">
        <button type="button" className="btn btn-primary" onClick={reset}>
          <RotateCcw size={15} aria-hidden="true" />
          Try again
        </button>
        <a href="/dashboard" className="btn">Open dashboard</a>
      </div>
    </div>
  );
}
