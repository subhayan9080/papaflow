export default function DashboardLoading() {
  return (
    <div className="db-skeleton" aria-busy="true" aria-label="Loading dashboard">
      <div className="skeleton db-skel-title" />
      <div className="skeleton mt-3 h-4 w-72 max-w-full rounded-md" />
      <div className="db-skel-stats">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="db-skel-stat">
            <div className="skeleton h-3 w-24 rounded-md" />
            <div className="skeleton mt-3 h-7 w-16 rounded-md" />
            <div className="skeleton mt-3 h-3 w-28 max-w-full rounded-md" />
          </div>
        ))}
      </div>
      <div className="db-skel-grid">
        {[0, 1].map((col) => (
          <div key={col} className="db-skel-card">
            <div className="skeleton h-4 w-28 rounded-md" />
            <div className="mt-4 space-y-3">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center gap-3">
                  <div className="skeleton h-8 w-8 rounded-lg" />
                  <div className="flex-1 space-y-1.5">
                    <div className="skeleton h-3.5 w-2/3 rounded-md" />
                    <div className="skeleton h-3 w-1/3 rounded-md" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
