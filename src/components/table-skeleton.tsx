import { Skeleton } from "#/components/ui/skeleton";

const ROW_KEYS = ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"] as const;

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
	return (
		<div className="grid gap-3 py-2">
			<Skeleton className="h-9 w-full rounded-md" />
			{ROW_KEYS.slice(0, rows).map((key) => (
				<Skeleton key={key} className="h-12 w-full rounded-md" />
			))}
		</div>
	);
}
