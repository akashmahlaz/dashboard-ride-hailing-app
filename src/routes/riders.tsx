import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { toast } from "sonner";
import { AdminShell } from "#/components/admin-shell";
import { QueryErrorAlert } from "#/components/query-error-alert";
import { TableSkeleton } from "#/components/table-skeleton";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "#/components/ui/alert-dialog";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import { Input } from "#/components/ui/input";
import {
	Pagination,
	PaginationContent,
	PaginationItem,
	PaginationNext,
	PaginationPrevious,
} from "#/components/ui/pagination";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "#/components/ui/sheet";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "#/components/ui/table";
import { adminKeys, useAdminBookings, useAdminUsers } from "#/lib/admin-store";
import { formatNZD } from "#/lib/driver-earnings";
import { deleteRider } from "#/lib/supabase";

export const Route = createFileRoute("/riders")({
	component: RidersPage,
});

const PAGE_SIZE = 25;

function RidersPage() {
	const queryClient = useQueryClient();
	const usersQuery = useAdminUsers();
	const bookingsQuery = useAdminBookings();
	const users = usersQuery.data || [];
	const bookings = bookingsQuery.data || [];
	const isLoading = usersQuery.isLoading || bookingsQuery.isLoading;
	const [search, setSearch] = React.useState("");
	const [page, setPage] = React.useState(1);
	const [inspectRider, setInspectRider] = React.useState<Record<
		string,
		unknown
	> | null>(null);
	const [targetRider, setTargetRider] = React.useState<Record<
		string,
		unknown
	> | null>(null);
	const [reason, setReason] = React.useState("");
	const [deleting, setDeleting] = React.useState(false);

	const riders = React.useMemo(() => {
		const q = search.trim().toLowerCase();
		return users.filter((u) => {
			if (u.role && u.role !== "rider") return false;
			if (!q) return true;
			return (
				(u.name || "").toLowerCase().includes(q) ||
				(u.email || "").toLowerCase().includes(q) ||
				(u.phone || "").toLowerCase().includes(q)
			);
		});
	}, [users, search]);

	const totalPages = Math.max(1, Math.ceil(riders.length / PAGE_SIZE));
	const paged = React.useMemo(
		() => riders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
		[riders, page],
	);

	const riderTrips = React.useMemo(() => {
		if (!inspectRider) return [];
		return bookings.filter(
			(b) => b.rider_id === inspectRider.id || b.user_id === inspectRider.id,
		);
	}, [bookings, inspectRider]);

	const deleteMutation = useMutation({
		mutationFn: async (input: { id: string; reason: string }) =>
			deleteRider(input.id, input.reason || "Admin removal"),
		onSuccess: () => {
			toast.success("Rider deleted");
			setTargetRider(null);
			setReason("");
			queryClient.invalidateQueries({ queryKey: adminKeys.users() });
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Failed to delete rider",
			),
		onSettled: () => setDeleting(false),
	});

	const handleDelete = async () => {
		if (!targetRider) return;
		setDeleting(true);
		deleteMutation.mutate({
			id: targetRider.id as string,
			reason,
		});
	};

	return (
		<AdminShell title="Riders">
			<Card>
				<CardHeader>
					<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<CardTitle>Riders ({riders.length})</CardTitle>
							<CardDescription>
								Registered customer accounts, trip history, and emergency
								contacts
							</CardDescription>
						</div>
						<Input
							className="sm:w-72"
							placeholder="Search name, email, phone..."
							value={search}
							onChange={(e) => setSearch(e.target.value)}
						/>
					</div>
				</CardHeader>
				<CardContent className="grid gap-4">
					{usersQuery.isError ? (
						<QueryErrorAlert
							title="Could not load riders"
							error={usersQuery.error}
							onRetry={() => usersQuery.refetch()}
						/>
					) : isLoading ? (
						<TableSkeleton />
					) : paged.length === 0 ? (
						<div className="py-12 text-center text-sm text-muted-foreground">
							No riders match your search.
						</div>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Name</TableHead>
									<TableHead>Contact</TableHead>
									<TableHead>Home City</TableHead>
									<TableHead>Emergency Contact</TableHead>
									<TableHead>Agreement</TableHead>
									<TableHead className="text-right">Action</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{paged.map((r) => (
									<TableRow key={r.id}>
										<TableCell className="font-medium">
											{r.name || "Rider"}
										</TableCell>
										<TableCell>
											<div>{r.phone || "—"}</div>
											<div className="text-xs text-muted-foreground">
												{r.email || "—"}
											</div>
										</TableCell>
										<TableCell>{r.home_city || "—"}</TableCell>
										<TableCell className="text-xs text-muted-foreground">
											{r.emergency_contact_name
												? `${r.emergency_contact_name} (${r.emergency_contact_phone || "—"})`
												: "—"}
										</TableCell>
										<TableCell>
											<Badge
												variant={
													r.passenger_agreement_accepted
														? "outline"
														: "secondary"
												}
											>
												{r.passenger_agreement_accepted
													? "Accepted"
													: "Pending"}
											</Badge>
										</TableCell>
										<TableCell className="text-right">
											<div className="flex justify-end gap-2">
												<Button
													size="sm"
													variant="outline"
													onClick={() => setInspectRider(r)}
												>
													History
												</Button>
												<Button
													size="sm"
													variant="destructive"
													onClick={() => setTargetRider(r)}
												>
													Delete
												</Button>
											</div>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}

					{totalPages > 1 ? (
						<Pagination>
							<PaginationContent>
								<PaginationItem>
									<PaginationPrevious
										onClick={() => setPage((p) => Math.max(1, p - 1))}
										className={
											page <= 1
												? "pointer-events-none opacity-50"
												: "cursor-pointer"
										}
									/>
								</PaginationItem>
								<PaginationItem className="px-3 text-xs text-muted-foreground">
									Page {page} of {totalPages}
								</PaginationItem>
								<PaginationItem>
									<PaginationNext
										onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
										className={
											page >= totalPages
												? "pointer-events-none opacity-50"
												: "cursor-pointer"
										}
									/>
								</PaginationItem>
							</PaginationContent>
						</Pagination>
					) : null}
				</CardContent>
			</Card>

			<Sheet
				open={!!inspectRider}
				onOpenChange={(o) => !o && setInspectRider(null)}
			>
				<SheetContent className="w-full overflow-y-auto sm:max-w-lg">
					{inspectRider ? (
						<>
							<SheetHeader>
								<SheetTitle>{String(inspectRider.name || "Rider")}</SheetTitle>
								<SheetDescription>
									{String(inspectRider.email || "—")} ·{" "}
									{String(inspectRider.phone || "—")}
								</SheetDescription>
							</SheetHeader>
							<div className="mt-4 grid gap-4 px-4 pb-8">
								<Card>
									<CardHeader className="py-3">
										<CardTitle className="text-sm">
											Trip History ({riderTrips.length})
										</CardTitle>
									</CardHeader>
									<CardContent>
										{riderTrips.length === 0 ? (
											<p className="text-xs text-muted-foreground">
												No trips recorded for this rider.
											</p>
										) : (
											<Table>
												<TableHeader>
													<TableRow>
														<TableHead>Date</TableHead>
														<TableHead>Route</TableHead>
														<TableHead>Status</TableHead>
														<TableHead className="text-right">Fare</TableHead>
													</TableRow>
												</TableHeader>
												<TableBody>
													{riderTrips.slice(0, 20).map((b) => (
														<TableRow key={b.id}>
															<TableCell className="text-xs">
																{b.booked_at
																	? new Date(b.booked_at).toLocaleDateString(
																			"en-NZ",
																		)
																	: "—"}
															</TableCell>
															<TableCell className="max-w-[160px] truncate text-xs text-muted-foreground">
																{b.pickup || "Pickup"} →{" "}
																{b.destination || "Destination"}
															</TableCell>
															<TableCell>
																<Badge variant="outline">{b.status}</Badge>
															</TableCell>
															<TableCell className="text-right text-xs tabular-nums">
																{b.fare ||
																	(b.fare_cents
																		? formatNZD(b.fare_cents / 100)
																		: "$0.00")}
															</TableCell>
														</TableRow>
													))}
												</TableBody>
											</Table>
										)}
									</CardContent>
								</Card>
							</div>
						</>
					) : null}
				</SheetContent>
			</Sheet>

			<AlertDialog
				open={!!targetRider}
				onOpenChange={(o) => !o && setTargetRider(null)}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete rider account?</AlertDialogTitle>
						<AlertDialogDescription>
							This removes {String(targetRider?.name || "this rider")} (
							{String(targetRider?.phone || targetRider?.email || "")}).
						</AlertDialogDescription>
					</AlertDialogHeader>
					<Input
						placeholder="Reason (optional)"
						value={reason}
						onChange={(e) => setReason(e.target.value)}
					/>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction onClick={handleDelete} disabled={deleting}>
							{deleting ? "Deleting..." : "Delete Rider"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</AdminShell>
	);
}
