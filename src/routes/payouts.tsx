import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";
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
import {
	adminKeys,
	useAdminBookings,
	useAdminDrivers,
	useAdminPayouts,
} from "#/lib/admin-store";
import {
	commissionOf,
	driverShareOf,
	flatRateCreditOf,
	formatNZD,
	isEarningBooking,
} from "#/lib/driver-earnings";
import { supabase } from "#/lib/supabase";

export const Route = createFileRoute("/payouts")({
	component: PayoutsPage,
});

function PayoutsPage() {
	const queryClient = useQueryClient();
	const driversQuery = useAdminDrivers();
	const bookingsQuery = useAdminBookings();
	const payoutsQuery = useAdminPayouts();
	const drivers = driversQuery.data || [];
	const bookings = bookingsQuery.data || [];
	const payouts = payoutsQuery.data || [];
	const isLoading =
		driversQuery.isLoading || bookingsQuery.isLoading || payoutsQuery.isLoading;
	const [search, setSearch] = React.useState("");
	const [payTarget, setPayTarget] = React.useState<{
		driver: Record<string, unknown>;
		owed: number;
	} | null>(null);
	const [payAmount, setPayAmount] = React.useState("");
	const [payRef, setPayRef] = React.useState("");
	const [saving, setSaving] = React.useState(false);

	const summary = React.useMemo(() => {
		const q = search.trim().toLowerCase();
		return drivers
			.map((d) => {
				const trips = bookings.filter(
					(b) => b.driver_id === d.id && isEarningBooking(b),
				);
				const earned = trips.reduce((s, b) => s + driverShareOf(b), 0);
				const commission = trips.reduce((s, b) => s + commissionOf(b), 0);
				const gstCredit = trips.reduce((s, b) => s + flatRateCreditOf(b), 0);
				const paid = payouts
					.filter((p) => p.driver_id === d.id && !p.deleted_at)
					.reduce(
						(s, p) =>
							s + (parseFloat(String(p.amount ?? "0").replace("$", "")) || 0),
						0,
					);
				return {
					driver: d,
					tripCount: trips.length,
					earned,
					commission,
					gstCredit,
					paid,
					owed: Math.max(0, earned - paid),
				};
			})
			.filter((row) => row.tripCount > 0 || row.paid > 0)
			.filter((row) =>
				!q
					? true
					: (row.driver.full_name || "").toLowerCase().includes(q) ||
						(row.driver.email || "").toLowerCase().includes(q),
			)
			.sort((a, b) => b.owed - a.owed);
	}, [drivers, bookings, payouts, search]);

	const handleExportCsv = () => {
		const headers = [
			"Driver",
			"Email",
			"GST Status",
			"Trips",
			"Commission",
			"GST Credit",
			"Earned",
			"Paid",
			"Owed",
		];
		const rows = summary.map((r) => [
			`"${(r.driver.full_name || "").replace(/"/g, '""')}"`,
			`"${(r.driver.email || "").replace(/"/g, '""')}"`,
			r.driver.gst_registered ? "GST Registered" : "Flat-Rate 8.5%",
			r.tripCount,
			r.commission.toFixed(2),
			r.gstCredit.toFixed(2),
			r.earned.toFixed(2),
			r.paid.toFixed(2),
			r.owed.toFixed(2),
		]);
		const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
		const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `saferide-payouts-${new Date().toISOString().slice(0, 10)}.csv`;
		a.click();
		URL.revokeObjectURL(url);
	};

	const recordPayoutMutation = useMutation({
		mutationFn: async (input: {
			driverId: string;
			amount: number;
			reference: string | null;
		}) => {
			const { error } = await supabase.from("payouts").insert({
				driver_id: input.driverId,
				amount: input.amount,
				reference: input.reference,
			});
			if (error) throw error;
			return input.amount;
		},
		onSuccess: (amt) => {
			toast.success(`Recorded ${formatNZD(amt)} payout`);
			setPayTarget(null);
			queryClient.invalidateQueries({ queryKey: adminKeys.payouts() });
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Could not record payout",
			),
		onSettled: () => setSaving(false),
	});
	const handleRecordPayout = async () => {
		if (!payTarget) return;
		const amt = Number.parseFloat(payAmount);
		if (!Number.isFinite(amt) || amt <= 0) {
			toast.error("Enter a valid payout amount.");
			return;
		}
		setSaving(true);
		recordPayoutMutation.mutate({
			driverId: payTarget.driver.id as string,
			amount: amt,
			reference: payRef.trim() || null,
		});
	};

	return (
		<AdminShell title="Payouts">
			<Card>
				<CardHeader>
					<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<CardTitle>Driver Earnings & Payout Ledger</CardTitle>
							<CardDescription>
								Includes tier SafeRide commission (18%/15%) and 8.5% IRD GST
								flat-rate credit for non-GST drivers
							</CardDescription>
						</div>
						<div className="flex flex-wrap items-center gap-2">
							<Input
								className="sm:w-64"
								placeholder="Search driver..."
								value={search}
								onChange={(e) => setSearch(e.target.value)}
							/>
							<Button variant="outline" size="sm" onClick={handleExportCsv}>
								<Download className="mr-1.5 size-3.5" />
								Export CSV
							</Button>
						</div>
					</div>
				</CardHeader>
				<CardContent>
					{payoutsQuery.isError ? (
						<QueryErrorAlert
							title="Could not load payouts"
							error={payoutsQuery.error}
							onRetry={() => payoutsQuery.refetch()}
						/>
					) : isLoading ? (
						<TableSkeleton />
					) : summary.length === 0 ? (
						<div className="py-12 text-center text-sm text-muted-foreground">
							No payout records found.
						</div>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Driver</TableHead>
									<TableHead>GST Status</TableHead>
									<TableHead className="text-right">Trips</TableHead>
									<TableHead className="text-right">Commission</TableHead>
									<TableHead className="text-right">GST Credit</TableHead>
									<TableHead className="text-right">Total Earned</TableHead>
									<TableHead className="text-right">Paid</TableHead>
									<TableHead className="text-right">Owed</TableHead>
									<TableHead className="text-right">Action</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{summary.map((row) => (
									<TableRow key={row.driver.id}>
										<TableCell className="font-medium">
											{row.driver.full_name}
										</TableCell>
										<TableCell>
											<Badge variant="outline">
												{row.driver.gst_registered
													? "GST Registered"
													: "Flat-Rate 8.5%"}
											</Badge>
										</TableCell>
										<TableCell className="text-right tabular-nums">
											{row.tripCount}
										</TableCell>
										<TableCell className="text-right tabular-nums">
											{formatNZD(row.commission)}
										</TableCell>
										<TableCell className="text-right tabular-nums">
											{formatNZD(row.gstCredit)}
										</TableCell>
										<TableCell className="text-right tabular-nums">
											{formatNZD(row.earned)}
										</TableCell>
										<TableCell className="text-right tabular-nums">
											{formatNZD(row.paid)}
										</TableCell>
										<TableCell className="text-right font-semibold tabular-nums">
											{formatNZD(row.owed)}
										</TableCell>
										<TableCell className="text-right">
											<Button
												size="sm"
												variant="outline"
												disabled={row.owed <= 0}
												onClick={() => {
													setPayTarget({ driver: row.driver, owed: row.owed });
													setPayAmount(row.owed.toFixed(2));
													setPayRef("");
												}}
											>
												Record Payout
											</Button>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}
				</CardContent>
			</Card>

			<Dialog open={!!payTarget} onOpenChange={(o) => !o && setPayTarget(null)}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							Record Payout — {String(payTarget?.driver.full_name ?? "")}
						</DialogTitle>
						<DialogDescription>
							Currently owed: {formatNZD(payTarget?.owed || 0)}
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-3 py-2">
						<div className="grid gap-1.5">
							<Label>Amount (NZD)</Label>
							<Input
								type="number"
								step="0.01"
								value={payAmount}
								onChange={(e) => setPayAmount(e.target.value)}
							/>
						</div>
						<div className="grid gap-1.5">
							<Label>Bank / Reference Note</Label>
							<Input
								value={payRef}
								onChange={(e) => setPayRef(e.target.value)}
								placeholder="e.g. ANZ Batch 2026-11-30"
							/>
						</div>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setPayTarget(null)}>
							Cancel
						</Button>
						<Button onClick={handleRecordPayout} disabled={saving}>
							{saving ? "Recording..." : "Save Payout"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</AdminShell>
	);
}
