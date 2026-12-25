/** Shown the instant a tab is tapped, while the page arrives. */
export default function PageLoading() {
  return (
    <div className="animate-pulse p-4 sm:p-6" role="status" aria-label="Loading">
      <div className="h-9 w-40 rounded-xl bg-line" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-36 rounded-3xl bg-white" />)}</div>
    </div>
  );
}
