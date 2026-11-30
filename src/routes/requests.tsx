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
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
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
	useAdminBookings,
	useAdminDriverRequests,
	useAdminDrivers,
	useAdminPayouts,
	useAdminUsers,
} from "#/lib/admin-store";
import {
	driverShareOf,
	formatNZD,
	isEarningBooking,
} from "#/lib/driver-earnings";
import {
	cancelAccountDeletion,
	decideDriverRequest,
	restoreClosedAccount,
	scheduleAccountDeletion,
} from "#/lib/supabase";

export const Route = createFileRoute("/requests")({
	component: RequestsPage,
});

const TYPE_LABEL: Record<string, string> = {
	vehicle_change: "Vehicle change",
	details_change: "Personal details change",
	agreement_declined: "Did not accept agreement",
	account_deletion: "Account deletion",
};

function RequestsPage() {
	const queryClient = useQueryClient();
	const driverRequestsQuery = useAdminDriverRequests();
	const driversQuery = useAdminDrivers();
	const usersQuery = useAdminUsers();
	const bookingsQuery = useAdminBookings();
	const payoutsQuery = useAdminPayouts();
	const driverRequests = driverRequestsQuery.data || [];
	const drivers = driversQuery.data || [];
	const users = usersQuery.data || [];
	const bookings = bookingsQuery.data || [];
	const payouts = payoutsQuery.data || [];
	const isLoading =
		driverRequestsQuery.isLoading ||
		driversQuery.isLoading ||
		usersQuery.isLoading;
	const refreshRequests = () =>
		queryClient.invalidateQueries({ queryKey: adminKeys.driverRequests() });

	const [detailReq, setDetailReq] = React.useState<Record<
		string,
		unknown
	> | null>(null);
	const [scheduleTarget, setScheduleTarget] = React.useState<{
		req: Record<string, unknown>;
		who: string;
		earned: number;
		owed: number;
	} | null>(null);
	const [scheduleNote, setScheduleNote] = React.useState("");
	const [declineTarget, setDeclineTarget] = React.useState<Record<
		string,
		unknown
	> | null>(null);
	const [declineReason, setDeclineReason] = React.useState("");
	const [busyId, setBusyId] = React.useState<string | null>(null);

	const driverById = React.useMemo(
		() => Object.fromEntries(drivers.map((d) => [d.id, d])),
		[drivers],
	);
	const riderById = React.useMemo(
		() => Object.fromEntries(users.map((u) => [u.id, u])),
		[users],
	);

	const whoFor = (r: Record<string, unknown>) =>
		r.person_name ||
		driverById[r.driver_id as string]?.full_name ||
		riderById[r.rider_id as string]?.name ||
		r.person_email ||
		r.driver_id ||
		r.rider_id ||
		"—";

	const moneyFor = (driverId: string) => {
		const earned = bookings
			.filter((b) => b.driver_id === driverId && isEarningBooking(b))
			.reduce((s, b) => s + driverShareOf(b), 0);
		const paid = payouts
			.filter((p) => p.driver_id === driverId && !p.deleted_at)
			.reduce(
				(s, p) =>
					s + (parseFloat(String(p.amount ?? "0").replace("$", "")) || 0),
				0,
			);
		return { earned, paid, owed: Math.max(0, earned - paid) };
	};

	const approveMutation = useMutation({
		mutationFn: (req: Record<string, unknown>) =>
			decideDriverRequest(req.id as string, true),
		onSuccess: () => {
			toast.success("Request approved");
			refreshRequests();
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Failed to approve request",
			),
		onSettled: () => setBusyId(null),
	});
	const handleApprove = (req: Record<string, unknown>) => {
		setBusyId(req.id as string);
		approveMutation.mutate(req);
	};

	const declineMutation = useMutation({
		mutationFn: (input: { id: string; reason?: string }) =>
			decideDriverRequest(input.id, false, input.reason),
		onSuccess: () => {
			toast.success("Request declined");
			setDeclineTarget(null);
			setDeclineReason("");
			refreshRequests();
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Failed to decline request",
			),
		onSettled: () => setBusyId(null),
	});
	const handleDeclineSubmit = () => {
		if (!declineTarget) return;
		setBusyId(declineTarget.id as string);
		declineMutation.mutate({
			id: declineTarget.id as string,
			reason: declineReason.trim() || undefined,
		});
	};

	const openScheduleDeletion = (req: Record<string, unknown>) => {
		const who = whoFor(req);
		let earned = 0;
		let owed = 0;
		if (req.driver_id) {
			const m = moneyFor(req.driver_id as string);
			earned = Number(m.earned.toFixed(2));
			owed = Number(m.owed.toFixed(2));
			if (owed > 0.005) {
				toast.error(
					`Pay the driver first: ${who} is still owed ${formatNZD(owed)}. Record the payout in Payouts first.`,
				);
				return;
			}
		}
		setScheduleNote("");
		setScheduleTarget({ req, who, earned, owed });
	};

	const scheduleMutation = useMutation({
		mutationFn: (input: {
			id: string;
			note: string;
			earned: number | null;
			owed: number | null;
		}) =>
			scheduleAccountDeletion(input.id, input.note, input.earned, input.owed),
		onSuccess: () => {
			toast.success("Deletion scheduled (7-day grace period)");
			setScheduleTarget(null);
			refreshRequests();
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Could not schedule deletion",
			),
		onSettled: () => setBusyId(null),
	});
	const handleScheduleDeletion = () => {
		if (!scheduleTarget) return;
		setBusyId(scheduleTarget.req.id as string);
		scheduleMutation.mutate({
			id: scheduleTarget.req.id as string,
			note: scheduleNote.trim(),
			earned: scheduleTarget.req.driver_id ? scheduleTarget.earned : null,
			owed: scheduleTarget.req.driver_id ? scheduleTarget.owed : null,
		});
	};

	const cancelMutation = useMutation({
		mutationFn: (id: string) => cancelAccountDeletion(id),
		onSuccess: () => {
			toast.success("Scheduled deletion cancelled");
			refreshRequests();
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Could not cancel deletion",
			),
		onSettled: () => setBusyId(null),
	});
	const handleCancelDeletion = (req: Record<string, unknown>) => {
		setBusyId(req.id as string);
		cancelMutation.mutate(req.id as string);
	};

	const restoreMutation = useMutation({
		mutationFn: (id: string) => restoreClosedAccount(id),
		onSuccess: () => {
			toast.success("Account restored");
			refreshRequests();
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Could not restore account",
			),
		onSettled: () => setBusyId(null),
	});
	const handleRestoreClosed = (req: Record<string, unknown>) => {
		setBusyId(req.id as string);
		restoreMutation.mutate(req.id as string);
	};

	return (
		<AdminShell title="Requests & Deletions">
			<Card>
				<CardHeader>
					<CardTitle>
						Driver Requests & Account Deletions ({driverRequests.length})
					</CardTitle>
					<CardDescription>
						Approve or decline driver changes, schedule 7-day account deletions,
						cancel pending deletions, or restore closed accounts
					</CardDescription>
				</CardHeader>
				<CardContent>
					{driverRequestsQuery.isError ? (
						<QueryErrorAlert
							title="Could not load requests"
							error={driverRequestsQuery.error}
							onRetry={() => driverRequestsQuery.refetch()}
						/>
					) : isLoading ? (
						<TableSkeleton />
					) : driverRequests.length === 0 ? (
						<div className="py-12 text-center text-sm text-muted-foreground">
							No driver or deletion requests found.
						</div>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Person</TableHead>
									<TableHead>Type</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Created</TableHead>
									<TableHead className="text-right">Actions</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{driverRequests.map((r) => {
									const isDeletion = r.request_type === "account_deletion";
									const busy = busyId === r.id;
									return (
										<TableRow key={r.id}>
											<TableCell>
												<div className="font-medium">{whoFor(r)}</div>
												{r.person_email || r.person_phone ? (
													<div className="text-xs text-muted-foreground">
														{r.person_email || r.person_phone}
													</div>
												) : null}
											</TableCell>
											<TableCell>
												{TYPE_LABEL[r.request_type] ||
													r.request_type ||
													"request"}
											</TableCell>
											<TableCell>
												<Badge
													variant={
														r.status === "pending"
															? "secondary"
															: r.status === "scheduled" ||
																	r.status === "closed"
																? "destructive"
																: "outline"
													}
												>
													{r.status}
												</Badge>
											</TableCell>
											<TableCell className="text-xs text-muted-foreground">
												{r.created_at
													? new Date(r.created_at).toLocaleDateString("en-NZ")
													: "—"}
											</TableCell>
											<TableCell className="text-right">
												<div className="flex justify-end gap-2">
													<Button
														size="sm"
														variant="outline"
														onClick={() => setDetailReq(r)}
													>
														Details
													</Button>
													{r.status === "pending" && isDeletion ? (
														<>
															<Button
																size="sm"
																variant="destructive"
																disabled={busy}
																onClick={() => openScheduleDeletion(r)}
															>
																Schedule Deletion
															</Button>
															<Button
																size="sm"
																variant="outline"
																disabled={busy}
																onClick={() => {
																	setDeclineReason("");
																	setDeclineTarget(r);
																}}
															>
																Decline
															</Button>
														</>
													) : null}
													{r.status === "pending" && !isDeletion ? (
														<>
															<Button
																size="sm"
																disabled={busy}
																onClick={() => handleApprove(r)}
															>
																Approve
															</Button>
															<Button
																size="sm"
																variant="destructive"
																disabled={busy}
																onClick={() => {
																	setDeclineReason("");
																	setDeclineTarget(r);
																}}
															>
																Decline
															</Button>
														</>
													) : null}
													{r.status === "scheduled" ? (
														<Button
															size="sm"
															variant="outline"
															disabled={busy}
															onClick={() => handleCancelDeletion(r)}
														>
															Cancel Deletion
														</Button>
													) : null}
													{r.status === "closed" ? (
														<Button
															size="sm"
															disabled={busy}
															onClick={() => handleRestoreClosed(r)}
														>
															Restore Account
														</Button>
													) : null}
												</div>
											</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</Table>
					)}
				</CardContent>
			</Card>

			<Dialog open={!!detailReq} onOpenChange={(o) => !o && setDetailReq(null)}>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>
							{TYPE_LABEL[String(detailReq?.request_type ?? "")] ||
								"Request Details"}
						</DialogTitle>
						<DialogDescription>
							{detailReq ? whoFor(detailReq) : ""} · Status:{" "}
							{String(detailReq?.status ?? "")}
						</DialogDescription>
					</DialogHeader>
					{detailReq ? (
						<div className="grid gap-3 py-2 text-sm">
							{detailReq.admin_note ? (
								<div>
									<span className="text-xs text-muted-foreground">
										Admin Note
									</span>
									<div>{String(detailReq.admin_note)}</div>
								</div>
							) : null}
							{detailReq.schedule_note ? (
								<div>
									<span className="text-xs text-muted-foreground">
										Deletion Confirmation Note
									</span>
									<div>{String(detailReq.schedule_note)}</div>
								</div>
							) : null}
							{detailReq.delete_after ? (
								<div>
									<span className="text-xs text-muted-foreground">
										Scheduled Closure Date
									</span>
									<div>
										{new Date(detailReq.delete_after as string).toLocaleString(
											"en-NZ",
										)}
									</div>
								</div>
							) : null}
							{detailReq.details ? (
								<div>
									<span className="text-xs text-muted-foreground">
										Submitted Details
									</span>
									<pre className="mt-1 max-h-56 overflow-auto rounded-md border bg-muted p-3 text-xs">
										{JSON.stringify(detailReq.details, null, 2)}
									</pre>
								</div>
							) : null}
						</div>
					) : null}
					<DialogFooter>
						<Button variant="outline" onClick={() => setDetailReq(null)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog
				open={!!scheduleTarget}
				onOpenChange={(o) => !o && setScheduleTarget(null)}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							Schedule Account Deletion — {scheduleTarget?.who}
						</DialogTitle>
						<DialogDescription>
							Account enters a 7-day grace period before closing. Record how the
							request was confirmed.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2 py-2">
						<Label>Confirmation Note</Label>
						<Textarea
							placeholder="e.g. Confirmed via phone/email with driver"
							value={scheduleNote}
							onChange={(e) => setScheduleNote(e.target.value)}
						/>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setScheduleTarget(null)}>
							Cancel
						</Button>
						<Button variant="destructive" onClick={handleScheduleDeletion}>
							Schedule Deletion
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog
				open={!!declineTarget}
				onOpenChange={(o) => !o && setDeclineTarget(null)}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Decline Request</DialogTitle>
						<DialogDescription>
							Provide an optional reason to send to the requester.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2 py-2">
						<Label>Reason</Label>
						<Input
							placeholder="Optional reason..."
							value={declineReason}
							onChange={(e) => setDeclineReason(e.target.value)}
						/>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setDeclineTarget(null)}>
							Cancel
						</Button>
						<Button variant="destructive" onClick={handleDeclineSubmit}>
							Decline Request
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</AdminShell>
	);
}
