import { Skeleton } from "@/components/ui/skeleton";

export default function PortalLoading() {
  return (
    <div aria-busy="true" aria-label="Loading portal">
      <Skeleton className="mb-2 h-8 w-48" />
      <Skeleton className="mb-6 h-4 w-80 max-w-full" />
      <div className="grid items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <Skeleton className="h-[420px] w-full rounded-[20px]" />
        <div className="space-y-5">
          <Skeleton className="h-28 w-full rounded-[20px]" />
          <Skeleton className="h-40 w-full rounded-[20px]" />
        </div>
      </div>
    </div>
  );
}
