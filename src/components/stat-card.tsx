import { cn } from "@/lib/utils";

/**
 * One cell of a KPI/stat strip. Used inside a shared strip container
 * (grid with gap-px + ring) so figures share edges and bottoms.
 */
export function StatCard({
  label,
  value,
  caption,
  lead = false,
  valueClassName,
}: {
  label: string;
  value: string;
  caption?: string;
  lead?: boolean;
  valueClassName?: string;
}) {
  return (
    <div className="bg-card p-5">
      <p className="text-label text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 font-semibold whitespace-nowrap tabular-nums",
          lead
            ? "text-[clamp(1.1rem,1.9vw,1.65rem)] leading-tight"
            : "text-2xl leading-tight",
          valueClassName,
        )}
      >
        {value}
      </p>
      {caption ? (
        <p className="mt-1 text-caption text-muted-foreground">{caption}</p>
      ) : null}
    </div>
  );
}
