export default function HomeLoading() {
  return (
    <div className="hm-wrap" aria-busy="true" aria-label="Loading your workspace">
      <div className="hm-hero">
        <div className="skeleton mx-auto h-6 w-40 rounded-full" />
        <div className="skeleton mx-auto mt-4 h-10 w-[min(520px,88%)] rounded-lg" />
        <div className="skeleton mx-auto mt-3 h-4 w-[min(440px,80%)] rounded-md" />
        <div className="hm-prompt-card">
          <div className="space-y-3 px-5 pb-4 pt-5">
            <div className="skeleton h-4 w-[72%] rounded-md" />
            <div className="skeleton h-4 w-[48%] rounded-md" />
          </div>
          <div className="flex items-center justify-between px-4 pb-4 pt-1">
            <div className="skeleton h-4 w-28 rounded-md" />
            <div className="skeleton h-[42px] w-24 rounded-[11px]" />
          </div>
        </div>
        <div className="hm-examples">
          <div className="skeleton h-[38px] w-44 rounded-full" />
          <div className="skeleton h-[38px] w-52 rounded-full" />
          <div className="skeleton h-[38px] w-48 rounded-full" />
        </div>
      </div>
      <div className="hm-cards mt-10">
        <div className="skeleton h-[86px] rounded-2xl" />
        <div className="skeleton h-[86px] rounded-2xl" />
      </div>
    </div>
  );
}
