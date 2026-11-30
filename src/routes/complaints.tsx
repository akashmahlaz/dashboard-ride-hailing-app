import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { toast } from "sonner";
import { AdminShell } from "#/components/admin-shell";
import { QueryErrorAlert } from "#/components/query-error-alert";
import { TableSkeleton } from "#/components/table-skeleton";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Skeleton } from "#/components/ui/skeleton";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "#/components/ui/table";
import { Textarea } from "#/components/ui/textarea";
import {
	adminKeys,
	useAdminComplaints,
	useAdminDrivers,
} from "#/lib/admin-store";
import { supabase } from "#/lib/supabase";

export const Route = createFileRoute("/complaints")({
	component: ComplaintsPage,
});

function ComplaintsPage() {
	const queryClient = useQueryClient();
	const complaintsQuery = useAdminComplaints();
	const driversQuery = useAdminDrivers();
	const complaints = complaintsQuery.data || [];
	const drivers = driversQuery.data || [];
	const isLoading = complaintsQuery.isLoading || driversQuery.isLoading;
	const [selected, setSelected] = React.useState<Record<
		string,
		unknown
	> | null>(null);
	const [actions, setActions] = React.useState<Record<string, unknown>[]>([]);
	const [actionsLoading, setActionsLoading] = React.useState(false);
	const [note, setNote] = React.useState("");

	const driverById = React.useMemo(
		() => Object.fromEntries(drivers.map((d) => [d.id, d])),
		[drivers],
	);

	const openComplaint = async (c: Record<string, unknown>) => {
		setSelected(c);
		setNote("");
		setActionsLoading(true);
		setActions([]);
		const { data } = await supabase
			.from("driver_complaint_actions")
			.select("*")
			.eq("complaint_id", c.id as string)
			.order("created_at", { ascending: false });
		setActions(data || []);
		setActionsLoading(false);
	};

	const updateStatusMutation = useMutation({
		mutationFn: async (status: string) => {
			if (!selected) throw new Error("No complaint selected");
			const { error } = await supabase
				.from("driver_complaints")
				.update({
					status,
					resolved_at: status === "resolved" ? new Date().toISOString() : null,
				})
				.eq("id", selected.id as string);
			if (error) throw error;
			if (note.trim()) {
				const { error: e } = await supabase
					.from("driver_complaint_actions")
					.insert({
						complaint_id: selected.id,
						action_type: status,
						notes: note.trim(),
					});
				if (e) throw e;
			}
			return status;
		},
		onSuccess: (status) => {
			toast.success(`Complaint marked ${status}`);
			setSelected(null);
			queryClient.invalidateQueries({ queryKey: adminKeys.complaints() });
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Failed to update complaint",
			),
	});
	const updateStatus = (status: string) => updateStatusMutation.mutate(status);

	return (
		<AdminShell title="Complaints (NZTA)">
			<Card>
				<CardHeader>
					<CardTitle>Driver & Rider Complaints ({complaints.length})</CardTitle>
					<CardDescription>
						Track NZTA complaint handling and operator actions
					</CardDescription>
				</CardHeader>
				<CardContent>
					{complaintsQuery.isError ? (
						<QueryErrorAlert
							title="Could not load complaints"
							error={complaintsQuery.error}
							onRetry={() => complaintsQuery.refetch()}
						/>
					) : isLoading ? (
						<TableSkeleton />
					) : complaints.length === 0 ? (
						<div className="py-12 text-center text-sm text-muted-foreground">
							No complaints on record.
						</div>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Driver</TableHead>
									<TableHead>Category / Summary</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Filed</TableHead>
									<TableHead className="text-right">Action</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{complaints.map((c) => (
									<TableRow key={c.id}>
										<TableCell className="font-medium">
											{driverById[c.driver_id]?.full_name || c.driver_id || "—"}
										</TableCell>
										<TableCell className="max-w-md truncate">
											{c.category ? `${c.category}: ` : ""}
											{c.description || c.reason || "—"}
										</TableCell>
										<TableCell>
											<Badge
												variant={
													c.status === "open" ? "destructive" : "outline"
												}
											>
												{c.status}
											</Badge>
										</TableCell>
										<TableCell className="text-xs text-muted-foreground">
											{c.created_at
												? new Date(c.created_at).toLocaleDateString("en-NZ")
												: "—"}
										</TableCell>
										<TableCell className="text-right">
											<Button
												size="sm"
												variant="outline"
												onClick={() => openComplaint(c)}
											>
												Review
											</Button>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}
				</CardContent>
			</Card>

			<Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>Complaint Details</DialogTitle>
						<DialogDescription>
							{String(selected?.category || "General")} · Status:{" "}
							{String(selected?.status)}
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-3 py-2 text-sm">
						<p>{String(selected?.description || selected?.reason || "")}</p>
						<Textarea
							placeholder="Add resolution note..."
							value={note}
							onChange={(e) => setNote(e.target.value)}
						/>
						{actionsLoading ? (
							<div className="grid gap-1 border-t pt-2">
								<Skeleton className="h-3 w-20" />
								<Skeleton className="h-3 w-full" />
								<Skeleton className="h-3 w-2/3" />
							</div>
						) : actions.length > 0 ? (
							<div className="grid gap-1 border-t pt-2 text-xs text-muted-foreground">
								<div className="font-medium text-foreground">Action Log</div>
								{actions.map((a, idx) => (
									<div key={String(a.id ?? idx)}>
										[{String(a.action_type)}] {String(a.notes)}
									</div>
								))}
							</div>
						) : null}
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => updateStatus("investigating")}
						>
							Investigating
						</Button>
						<Button onClick={() => updateStatus("resolved")}>Resolve</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</AdminShell>
	);
}
