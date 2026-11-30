import { createFileRoute } from "@tanstack/react-router";
import { CalendarIcon } from "lucide-react";
import * as React from "react";
import type { DateRange } from "react-day-picker";
import { AdminShell } from "#/components/admin-shell";
import { QueryErrorAlert } from "#/components/query-error-alert";
import { TableSkeleton } from "#/components/table-skeleton";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Calendar } from "#/components/ui/calendar";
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
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover";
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
import { Tabs, TabsList, TabsTrigger } from "#/components/ui/tabs";
import { useAdminBookings } from "#/lib/admin-store";
import {
	commissionOf,
	driverShareOf,
	flatRateCreditOf,
	formatNZD,
} from "#/lib/driver-earnings";

export const Route = createFileRoute("/rides")({
	component: RidesPage,
});

const PAGE_SIZE = 25;

function RidesPage() {
	const bookingsQuery = useAdminBookings();
	const bookings = bookingsQuery.data || [];
	const isLoading = bookingsQuery.isLoading;
	const [search, setSearch] = React.useState("");
	const [statusFilter, setStatusFilter] = React.useState("all");
	const [dateRange, setDateRange] = React.useState<DateRange | undefined>();
	const [page, setPage] = React.useState(1);
	const [selectedRide, setSelectedRide] = React.useState<Record<
		string,
		any
	> | null>(null);

	const filtered = React.useMemo(() => {
		const q = search.trim().toLowerCase();
		const fromMs = dateRange?.from
			? new Date(dateRange.from).setHours(0, 0, 0, 0)
			: null;
		const toMs = dateRange?.from
			? new Date(dateRange.to ?? dateRange.from).setHours(23, 59, 59, 999)
			: null;

		return bookings.filter((b) => {
			if (statusFilter === "active") {
				if (
					![
						"searching",
						"driver_found",
						"driver_arriving",
						"driver_arrived",
						"in_ride",
					].includes(b.status)
				) {
					return false;
				}
			} else if (statusFilter !== "all" && b.status !== statusFilter) {
				return false;
			}
			if (fromMs !== null && toMs !== null) {
				if (!b.booked_at) return false;
				const t = new Date(b.booked_at).getTime();
				if (t < fromMs || t > toMs) return false;
			}
			if (!q) return true;
			return (
				(b.rider_name || "").toLowerCase().includes(q) ||
				(b.driver_name || "").toLowerCase().includes(q) ||
				(b.pickup || "").toLowerCase().includes(q) ||
				(b.destination || "").toLowerCase().includes(q)
			);
		});
	}, [bookings, statusFilter, search, dateRange]);

	const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
	const paged = React.useMemo(
		() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
		[filtered, page],
	);

	return (
		<AdminShell title="Rides">
			<Card>
				<CardHeader>
					<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<CardTitle>Bookings & Trips</CardTitle>
							<CardDescription>
								All ride requests, active trips, and payment status
							</CardDescription>
						</div>
						<div className="flex flex-wrap items-center gap-2">
							<Popover>
								<PopoverTrigger asChild>
									<Button variant="outline" size="sm" className="gap-2">
										<CalendarIcon className="size-3.5" />
										{dateRange?.from
											? dateRange.to
												? `${dateRange.from.toLocaleDateString("en-NZ")} - ${dateRange.to.toLocaleDateString("en-NZ")}`
												: dateRange.from.toLocaleDateString("en-NZ")
											: "Filter dates"}
									</Button>
								</PopoverTrigger>
								<PopoverContent className="w-auto p-0" align="end">
									<Calendar
										mode="range"
										selected={dateRange}
										onSelect={setDateRange}
										numberOfMonths={2}
									/>
									{dateRange ? (
										<div className="border-t p-2 text-right">
											<Button
												variant="ghost"
												size="sm"
												onClick={() => setDateRange(undefined)}
											>
												Clear
											</Button>
										</div>
									) : null}
								</PopoverContent>
							</Popover>
							<Input
								className="sm:w-72"
								placeholder="Search rider, driver, address..."
								value={search}
								onChange={(e) => setSearch(e.target.value)}
							/>
						</div>
					</div>
				</CardHeader>
				<CardContent className="grid gap-4">
					<Tabs value={statusFilter} onValueChange={setStatusFilter}>
						<TabsList>
							<TabsTrigger value="all">All ({bookings.length})</TabsTrigger>
							<TabsTrigger value="active">Active</TabsTrigger>
							<TabsTrigger value="completed">Completed</TabsTrigger>
							<TabsTrigger value="cancelled">Cancelled</TabsTrigger>
							<TabsTrigger value="scheduled">Scheduled</TabsTrigger>
						</TabsList>
					</Tabs>

					{bookingsQuery.isError ? (
						<QueryErrorAlert
							title="Could not load rides"
							error={bookingsQuery.error}
							onRetry={() => bookingsQuery.refetch()}
						/>
					) : isLoading ? (
						<TableSkeleton />
					) : paged.length === 0 ? (
						<div className="py-12 text-center text-sm text-muted-foreground">
							No rides match this filter.
						</div>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Booked</TableHead>
									<TableHead>Rider</TableHead>
									<TableHead>Driver</TableHead>
									<TableHead>Route</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Payment</TableHead>
									<TableHead className="text-right">Fare</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{paged.map((b) => (
									<TableRow
										key={b.id}
										className="cursor-pointer"
										onClick={() => setSelectedRide(b)}
									>
										<TableCell className="text-xs text-muted-foreground">
											{b.booked_at
												? new Date(b.booked_at).toLocaleString("en-NZ")
												: "—"}
										</TableCell>
										<TableCell className="font-medium">
											{b.rider_name || "Rider"}
										</TableCell>
										<TableCell>{b.driver_name || "—"}</TableCell>
										<TableCell className="max-w-[260px] truncate text-muted-foreground">
											{b.pickup || "Pickup"} → {b.destination || "Destination"}
										</TableCell>
										<TableCell>
											<Badge variant="outline">{b.status}</Badge>
										</TableCell>
										<TableCell>
											<Badge
												variant={
													b.payment_status === "paid" ? "default" : "secondary"
												}
											>
												{b.payment_status || "unpaid"}
											</Badge>
										</TableCell>
										<TableCell className="text-right tabular-nums">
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
									Page {page} of {totalPages} ({filtered.length} rides)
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
				open={!!selectedRide}
				onOpenChange={(o) => !o && setSelectedRide(null)}
			>
				<SheetContent className="w-full overflow-y-auto sm:max-w-lg">
					{selectedRide ? (
						<>
							<SheetHeader>
								<SheetTitle>
									Booking #{String(selectedRide.id).slice(0, 8)}
								</SheetTitle>
								<SheetDescription>
									{selectedRide.booked_at
										? new Date(selectedRide.booked_at).toLocaleString("en-NZ")
										: "—"}
								</SheetDescription>
							</SheetHeader>
							<div className="mt-4 grid gap-4 px-4 pb-8 text-sm">
								<div className="flex gap-2">
									<Badge variant="outline">{selectedRide.status}</Badge>
									<Badge
										variant={
											selectedRide.payment_status === "paid"
												? "default"
												: "secondary"
										}
									>
										{selectedRide.payment_status || "unpaid"}
									</Badge>
									{selectedRide.vehicle_type ? (
										<Badge variant="outline">{selectedRide.vehicle_type}</Badge>
									) : null}
								</div>

								<Card>
									<CardContent className="grid gap-2 pt-4">
										<div>
											<span className="text-xs text-muted-foreground">
												Rider
											</span>
											<div className="font-medium">
												{selectedRide.rider_name || "Rider"}
											</div>
										</div>
										<div>
											<span className="text-xs text-muted-foreground">
												Driver
											</span>
											<div className="font-medium">
												{selectedRide.driver_name || "Unassigned"}
											</div>
										</div>
										<div>
											<span className="text-xs text-muted-foreground">
												Pickup
											</span>
											<div>{selectedRide.pickup || "—"}</div>
										</div>
										<div>
											<span className="text-xs text-muted-foreground">
												Destination
											</span>
											<div>{selectedRide.destination || "—"}</div>
										</div>
									</CardContent>
								</Card>

								<Card>
									<CardHeader className="py-3">
										<CardTitle className="text-sm">Fare Breakdown</CardTitle>
									</CardHeader>
									<CardContent className="grid gap-2">
										<div className="flex justify-between">
											<span className="text-muted-foreground">Gross Fare</span>
											<span className="font-medium tabular-nums">
												{selectedRide.fare ||
													(selectedRide.fare_cents
														? formatNZD(selectedRide.fare_cents / 100)
														: "$0.00")}
											</span>
										</div>
										<div className="flex justify-between">
											<span className="text-muted-foreground">
												SafeRide Commission
											</span>
											<span className="tabular-nums">
												{formatNZD(commissionOf(selectedRide))}
											</span>
										</div>
										<div className="flex justify-between">
											<span className="text-muted-foreground">
												IRD Flat-Rate GST Credit
											</span>
											<span className="tabular-nums">
												{formatNZD(flatRateCreditOf(selectedRide))}
											</span>
										</div>
										<div className="flex justify-between border-t pt-2 font-semibold">
											<span>Driver Share</span>
											<span className="tabular-nums">
												{formatNZD(driverShareOf(selectedRide))}
											</span>
										</div>
									</CardContent>
								</Card>
							</div>
						</>
					) : null}
				</SheetContent>
			</Sheet>
		</AdminShell>
	);
}
