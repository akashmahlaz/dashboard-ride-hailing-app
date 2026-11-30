import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AlertCircle, CalendarIcon } from "lucide-react";
import * as React from "react";
import type { DateRange } from "react-day-picker";
import { Area, AreaChart, CartesianGrid, XAxis } from "recharts";
import { toast } from "sonner";
import { AdminShell } from "#/components/admin-shell";
import { QueryErrorAlert } from "#/components/query-error-alert";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Calendar } from "#/components/ui/calendar";
import {
	Card,
	CardAction,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "#/components/ui/chart";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover";
import { Skeleton } from "#/components/ui/skeleton";
import { Switch } from "#/components/ui/switch";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "#/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import {
	adminKeys,
	useAdminBookings,
	useAdminCities,
	useAdminComplaints,
	useAdminDriverRequests,
	useAdminDrivers,
	useAdminRenewals,
	useAdminUsers,
} from "#/lib/admin-store";
import {
	commissionOf,
	driverShareOf,
	formatNZD,
	isEarningBooking,
} from "#/lib/driver-earnings";
import { supabase } from "#/lib/supabase";

export const Route = createFileRoute("/")({
	component: DashboardPage,
});

const chartConfig = {
	rides: {
		label: "Rides",
		color: "var(--primary)",
	},
	revenue: {
		label: "Revenue ($)",
		color: "var(--chart-2)",
	},
} satisfies ChartConfig;

function DashboardPage() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const bookingsQuery = useAdminBookings();
	const driversQuery = useAdminDrivers();
	const usersQuery = useAdminUsers();
	const renewalsQuery = useAdminRenewals();
	const complaintsQuery = useAdminComplaints();
	const citiesQuery = useAdminCities();
	const driverRequestsQuery = useAdminDriverRequests();
	const bookings = bookingsQuery.data || [];
	const drivers = driversQuery.data || [];
	const users = usersQuery.data || [];
	const renewals = renewalsQuery.data || [];
	const complaints = complaintsQuery.data || [];
	const cities = citiesQuery.data || [];
	const driverRequests = driverRequestsQuery.data || [];
	const isLoading =
		bookingsQuery.isLoading || driversQuery.isLoading || usersQuery.isLoading;
	const queryError =
		bookingsQuery.error ||
		driversQuery.error ||
		usersQuery.error ||
		renewalsQuery.error ||
		complaintsQuery.error ||
		citiesQuery.error ||
		driverRequestsQuery.error;
	const refreshAll = () =>
		queryClient.invalidateQueries({ queryKey: adminKeys.all });

	const [timeRange, setTimeRange] = React.useState<"7" | "14" | "30">("14");
	const [metric, setMetric] = React.useState<"rides" | "revenue">("rides");
	const [dateRange, setDateRange] = React.useState<DateRange | undefined>();

	const activeStatuses = new Set([
		"searching",
		"driver_found",
		"driver_arriving",
		"driver_arrived",
		"in_ride",
	]);

	const filteredBookings = React.useMemo(() => {
		if (!dateRange?.from) return bookings;
		const fromMs = new Date(dateRange.from).setHours(0, 0, 0, 0);
		const toMs = new Date(dateRange.to ?? dateRange.from).setHours(
			23,
			59,
			59,
			999,
		);
		return bookings.filter((b) => {
			if (!b.booked_at) return false;
			const t = new Date(b.booked_at).getTime();
			return t >= fromMs && t <= toMs;
		});
	}, [bookings, dateRange]);

	const activeRides = filteredBookings.filter((b) =>
		activeStatuses.has(b.status),
	);
	const completedRides = filteredBookings.filter((b) => isEarningBooking(b));
	const totalRevenue = completedRides.reduce(
		(sum, b) => sum + (parseFloat(String(b.fare ?? "0").replace("$", "")) || 0),
		0,
	);
	const totalCommission = completedRides.reduce(
		(sum, b) => sum + commissionOf(b),
		0,
	);
	const totalDriverShare = completedRides.reduce(
		(sum, b) => sum + driverShareOf(b),
		0,
	);

	const onlineDrivers = drivers.filter((d) => d.is_online);
	const pendingDrivers = drivers.filter((d) => d.status === "pending").length;
	const pendingRenewals = renewals.filter((r) => r.status === "pending").length;
	const openComplaints = complaints.filter((c) => c.status === "open").length;
	const pendingRequests = driverRequests.filter(
		(r) => r.status === "pending",
	).length;
	const totalPending =
		pendingDrivers + pendingRenewals + openComplaints + pendingRequests;

	const chartData = React.useMemo(() => {
		const numDays = Number(timeRange);
		const endDate = dateRange?.to
			? new Date(dateRange.to)
			: dateRange?.from
				? new Date(dateRange.from)
				: new Date();
		const days: { date: string; rides: number; revenue: number }[] = [];
		for (let i = numDays - 1; i >= 0; i--) {
			const d = new Date(endDate.getTime() - i * 86400000);
			const key = d.toISOString().slice(0, 10);
			const dayBookings = bookings.filter(
				(b) =>
					typeof b.booked_at === "string" && b.booked_at.slice(0, 10) === key,
			);
			const dayRev = dayBookings
				.filter((b) => isEarningBooking(b))
				.reduce(
					(s, b) =>
						s + (parseFloat(String(b.fare ?? "0").replace("$", "")) || 0),
					0,
				);
			days.push({
				date: d.toLocaleDateString("en-NZ", { month: "short", day: "numeric" }),
				rides: dayBookings.length,
				revenue: Number(dayRev.toFixed(2)),
			});
		}
		return days;
	}, [bookings, timeRange, dateRange]);

	const toggleCityMutation = useMutation({
		mutationFn: async (city: Record<string, unknown>) => {
			const { error } = await supabase
				.from("cities")
				.update({ active: !city.active })
				.eq("id", city.id as string);
			if (error) throw error;
			return city;
		},
		onMutate: async (city) => {
			await queryClient.cancelQueries({ queryKey: adminKeys.cities() });
			const prev = queryClient.getQueryData<Record<string, unknown>[]>(
				adminKeys.cities(),
			);
			queryClient.setQueryData<Record<string, unknown>[]>(
				adminKeys.cities(),
				(old) =>
					(old || []).map((c) =>
						c.id === city.id ? { ...c, active: !city.active } : c,
					),
			);
			return { prev };
		},
		onError: (err, _city, ctx) => {
			if (ctx?.prev) queryClient.setQueryData(adminKeys.cities(), ctx.prev);
			toast.error(err instanceof Error ? err.message : "Failed to update city");
		},
		onSuccess: (city) =>
			toast.success(
				`${String(city.name)} ${city.active ? "paused" : "activated"}`,
			),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: adminKeys.cities() }),
	});

	const handleToggleCity = (city: Record<string, unknown>) =>
		toggleCityMutation.mutate(city);

	return (
		<AdminShell title="Dashboard">
			{queryError ? (
				<QueryErrorAlert
					title="Could not load dashboard data"
					error={queryError}
					onRetry={refreshAll}
				/>
			) : null}
			{totalPending > 0 ? (
				<Alert>
					<AlertCircle className="size-4" />
					<AlertTitle>Pending admin reviews ({totalPending})</AlertTitle>
					<AlertDescription className="flex flex-wrap items-center gap-3">
						<span>
							{pendingDrivers} drivers · {pendingRenewals} renewals ·{" "}
							{openComplaints} complaints · {pendingRequests} requests
						</span>
						<div className="flex flex-wrap gap-2">
							{pendingDrivers > 0 ? (
								<Link to="/drivers" className="text-xs font-medium underline">
									Review Drivers
								</Link>
							) : null}
							{pendingRenewals > 0 ? (
								<Link to="/renewals" className="text-xs font-medium underline">
									Review Renewals
								</Link>
							) : null}
							{openComplaints > 0 ? (
								<Link
									to="/complaints"
									className="text-xs font-medium underline"
								>
									Open Complaints
								</Link>
							) : null}
							{pendingRequests > 0 ? (
								<Link to="/requests" className="text-xs font-medium underline">
									Driver Requests
								</Link>
							) : null}
						</div>
					</AlertDescription>
				</Alert>
			) : null}

			{isLoading ? (
				<div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
					{["kpi-1", "kpi-2", "kpi-3", "kpi-4"].map((k) => (
						<Skeleton key={k} className="h-36 w-full rounded-xl" />
					))}
				</div>
			) : (
				<div className="*:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card dark:*:data-[slot=card]:bg-card grid grid-cols-1 gap-4 *:data-[slot=card]:bg-gradient-to-t *:data-[slot=card]:shadow-xs @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
					<Card
						className="@container/card cursor-pointer transition-colors hover:border-primary/40"
						onClick={() => navigate({ to: "/payouts" })}
					>
						<CardHeader>
							<CardDescription>Total Completed Revenue</CardDescription>
							<CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
								{formatNZD(totalRevenue)}
							</CardTitle>
							<CardAction>
								<Badge variant="outline">{completedRides.length} trips</Badge>
							</CardAction>
						</CardHeader>
						<CardFooter className="flex-col items-start gap-1.5 text-sm">
							<div className="line-clamp-1 font-medium tabular-nums">
								Commission {formatNZD(totalCommission)} · Driver{" "}
								{formatNZD(totalDriverShare)}
							</div>
							<div className="text-muted-foreground">
								{filteredBookings.length} bookings in view
							</div>
						</CardFooter>
					</Card>

					<Card
						className="@container/card cursor-pointer transition-colors hover:border-primary/40"
						onClick={() => navigate({ to: "/rides" })}
					>
						<CardHeader>
							<CardDescription>Active Rides Now</CardDescription>
							<CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
								{activeRides.length}
							</CardTitle>
							<CardAction>
								<Badge variant="outline">Live</Badge>
							</CardAction>
						</CardHeader>
						<CardFooter className="flex-col items-start gap-1.5 text-sm">
							<div className="line-clamp-1 font-medium">
								Searching & in-progress trips
							</div>
							<div className="text-muted-foreground">
								{users.length} registered riders
							</div>
						</CardFooter>
					</Card>

					<Card
						className="@container/card cursor-pointer transition-colors hover:border-primary/40"
						onClick={() => navigate({ to: "/drivers" })}
					>
						<CardHeader>
							<CardDescription>Online Drivers</CardDescription>
							<CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
								{onlineDrivers.length}
							</CardTitle>
							<CardAction>
								<Badge variant="outline">{drivers.length} total</Badge>
							</CardAction>
						</CardHeader>
						<CardFooter className="flex-col items-start gap-1.5 text-sm">
							<div className="line-clamp-1 font-medium">
								Currently available or on trip
							</div>
							<div className="text-muted-foreground">
								{pendingDrivers} awaiting approval
							</div>
						</CardFooter>
					</Card>

					<Card
						className="@container/card cursor-pointer transition-colors hover:border-primary/40"
						onClick={() => navigate({ to: "/requests" })}
					>
						<CardHeader>
							<CardDescription>Action Queue</CardDescription>
							<CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">
								{totalPending}
							</CardTitle>
							<CardAction>
								<Badge variant={totalPending > 0 ? "destructive" : "outline"}>
									{totalPending > 0 ? "Needs review" : "Clear"}
								</Badge>
							</CardAction>
						</CardHeader>
						<CardFooter className="flex-col items-start gap-1.5 text-sm">
							<div className="line-clamp-1 font-medium">
								{pendingRenewals} renewals · {openComplaints} complaints ·{" "}
								{pendingRequests} requests
							</div>
							<div className="text-muted-foreground">
								Click to review pending items
							</div>
						</CardFooter>
					</Card>
				</div>
			)}

			<Card className="@container/card">
				<CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<CardTitle>
							{metric === "rides" ? "Booking Volume" : "Completed Revenue"}{" "}
							(Last {timeRange} Days)
						</CardTitle>
						<CardDescription>Daily activity across SafeRide NZ</CardDescription>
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
										: "All dates"}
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
											Clear range
										</Button>
									</div>
								) : null}
							</PopoverContent>
						</Popover>

						<ToggleGroup
							type="single"
							value={metric}
							onValueChange={(v) => {
								if (v === "rides" || v === "revenue") setMetric(v);
							}}
							variant="outline"
							size="sm"
						>
							<ToggleGroupItem value="rides">Rides</ToggleGroupItem>
							<ToggleGroupItem value="revenue">Revenue</ToggleGroupItem>
						</ToggleGroup>

						<ToggleGroup
							type="single"
							value={timeRange}
							onValueChange={(v) => {
								if (v === "7" || v === "14" || v === "30") setTimeRange(v);
							}}
							variant="outline"
							size="sm"
						>
							<ToggleGroupItem value="7">7d</ToggleGroupItem>
							<ToggleGroupItem value="14">14d</ToggleGroupItem>
							<ToggleGroupItem value="30">30d</ToggleGroupItem>
						</ToggleGroup>
					</div>
				</CardHeader>
				<CardContent className="px-2 pt-4 sm:px-6 sm:pt-6">
					{isLoading ? (
						<Skeleton className="h-[240px] w-full rounded-lg" />
					) : (
						<ChartContainer
							config={chartConfig}
							className="aspect-auto h-[240px] w-full"
						>
							<AreaChart data={chartData}>
								<CartesianGrid vertical={false} />
								<XAxis
									dataKey="date"
									tickLine={false}
									axisLine={false}
									tickMargin={8}
								/>
								<ChartTooltip
									cursor={false}
									content={<ChartTooltipContent indicator="dot" />}
								/>
								<Area
									dataKey={metric}
									type="natural"
									fill={`var(--color-${metric})`}
									fillOpacity={0.2}
									stroke={`var(--color-${metric})`}
								/>
							</AreaChart>
						</ChartContainer>
					)}
				</CardContent>
			</Card>

			<div className="grid grid-cols-1 gap-4 @4xl/main:grid-cols-3">
				<Card className="@4xl/main:col-span-2">
					<CardHeader className="flex flex-row items-center justify-between">
						<div>
							<CardTitle>Recent Rides</CardTitle>
							<CardDescription>
								Latest 10 bookings across New Zealand
							</CardDescription>
						</div>
						<Button variant="outline" size="sm" asChild>
							<Link to="/rides">View All</Link>
						</Button>
					</CardHeader>
					<CardContent>
						{isLoading ? (
							<div className="grid gap-2">
								{["rs1", "rs2", "rs3", "rs4", "rs5"].map((k) => (
									<Skeleton key={k} className="h-10 w-full rounded-md" />
								))}
							</div>
						) : (
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>Rider</TableHead>
										<TableHead>Route</TableHead>
										<TableHead>Status</TableHead>
										<TableHead className="text-right">Fare</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{filteredBookings.slice(0, 10).map((b) => (
										<TableRow key={b.id}>
											<TableCell className="font-medium">
												{b.rider_name || "Rider"}
											</TableCell>
											<TableCell className="max-w-[260px] truncate text-muted-foreground">
												{b.pickup || "Pickup"} →{" "}
												{b.destination || "Destination"}
											</TableCell>
											<TableCell>
												<Badge variant="outline">{b.status}</Badge>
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
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Service Cities</CardTitle>
						<CardDescription>
							Enable or pause cities for dispatch
						</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-3">
						{cities.map((c) => (
							<div
								key={c.id}
								className="flex items-center justify-between border-b pb-2 last:border-b-0"
							>
								<div>
									<div className="text-sm font-medium">{c.name}</div>
									<div className="text-xs text-muted-foreground">
										{c.active ? "Active" : "Paused"}
									</div>
								</div>
								<Switch
									checked={!!c.active}
									onCheckedChange={() => handleToggleCity(c)}
								/>
							</div>
						))}
					</CardContent>
				</Card>
			</div>
		</AdminShell>
	);
}
