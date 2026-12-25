"use client";

import { CircleAlert, RotateCcw } from "lucide-react";

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="app-error" role="alert">
      <span className="app-error-icon" aria-hidden="true">
        <CircleAlert size={24} />
      </span>
      <h1>We couldn&apos;t load your dashboard</h1>
      <p>
        Something went wrong while reading your runs and workflows. Your data is safe.
        {error.digest ? ` Reference: ${error.digest}` : ""}
      </p>
      <div className="app-error-actions">
        <button type="button" className="btn btn-primary" onClick={reset}>
          <RotateCcw size={15} aria-hidden="true" />
          Try again
        </button>
        <a href="/home" className="btn">Back to Home</a>
      </div>
    </div>
  );
}
