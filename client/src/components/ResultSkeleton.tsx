export function ResultSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-label="Loading agent output">
      <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#E3EBEF] bg-white/70 p-4">
        <div className="space-y-2">
          <div className="h-4 w-36 rounded-lg bg-[#E3EBEF]" />
          <div className="h-3 w-64 rounded-lg bg-[#EEF6F5]" />
        </div>
        <div className="h-9 w-24 rounded-full bg-[#E3EBEF]" />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[1, 2, 3].map((k) => (
          <div key={k} className="rounded-2xl border border-[#E3EBEF] bg-white/70 p-4">
            <div className="h-3 w-20 rounded bg-[#EEF6F5]" />
            <div className="mt-3 h-7 w-16 rounded bg-[#E3EBEF]" />
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[#E3EBEF] bg-white/70 p-4 space-y-3">
        <div className="h-4 w-44 rounded bg-[#E3EBEF]" />
        <div className="h-3 w-full rounded bg-[#EEF6F5]" />
        <div className="h-3 w-5/6 rounded bg-[#EEF6F5]" />
        <div className="h-3 w-4/6 rounded bg-[#EEF6F5]" />
      </div>
    </div>
  );
}
