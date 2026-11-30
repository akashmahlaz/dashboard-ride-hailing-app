import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { AdminShell } from "#/components/admin-shell";
import { QueryErrorAlert } from "#/components/query-error-alert";
import { TableSkeleton } from "#/components/table-skeleton";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert";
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
	Pagination,
	PaginationContent,
	PaginationItem,
	PaginationNext,
	PaginationPrevious,
} from "#/components/ui/pagination";
import { Progress } from "#/components/ui/progress";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "#/components/ui/sheet";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "#/components/ui/tabs";
import {
	adminKeys,
	useAdminBookings,
	useAdminDrivers,
	useAdminPayouts,
} from "#/lib/admin-store";
import {
	commissionRateFor,
	driverShareOf,
	formatNZD,
	isEarningBooking,
} from "#/lib/driver-earnings";
import { correctLogTimeEnd, getSignedDocUrl, supabase } from "#/lib/supabase";

export const Route = createFileRoute("/drivers")({
	component: DriversPage,
});

const DOC_FIELDS = [
	["photo_url", "Profile Photo", null],
	["licence_front_url", "Driver Licence (Front)", "licence_expire"],
	["licence_back_url", "Driver Licence (Back)", null],
	["endorsement_doc_url", "P-Endorsement", "endorsement_expire"],
	["tsl_doc_url", "TSL Certificate", null],
	["cof_doc_url", "CoF Certificate", "cof_expire"],
	["vehicle_rego_doc_url", "Vehicle Rego", "vehicle_rego_expire"],
	["insurance_doc_url", "Insurance", "insurance_expire"],
	["visa_doc_url", "Visa / Right to Work", "visa_expire"],
] as const;

const PAGE_SIZE = 20;

function expiryStatus(val?: string | null) {
	if (!val) return null;
	const ms = new Date(val).getTime();
	if (Number.isNaN(ms)) return null;
	const days = Math.ceil((ms - Date.now()) / 86400000);
	if (days < 0) return { label: "Expired", variant: "destructive" as const };
	if (days <= 30)
		return { label: `${days}d left`, variant: "secondary" as const };
	return { label: "Valid", variant: "outline" as const };
}

function DriversPage() {
	const queryClient = useQueryClient();
	const driversQuery = useAdminDrivers();
	const bookingsQuery = useAdminBookings();
	const payoutsQuery = useAdminPayouts();
	const drivers = driversQuery.data || [];
	const bookings = bookingsQuery.data || [];
	const payouts = payoutsQuery.data || [];
	const isLoading =
		driversQuery.isLoading || bookingsQuery.isLoading || payoutsQuery.isLoading;
	const queryError =
		driversQuery.error || bookingsQuery.error || payoutsQuery.error;
	const [search, setSearch] = React.useState("");
	const [tab, setTab] = React.useState("all");
	const [page, setPage] = React.useState(1);
	const [selectedDriver, setSelectedDriver] = React.useState<Record<
		string,
		any
	> | null>(null);
	const [docUrls, setDocUrls] = React.useState<Record<string, string>>({});
	const [logSessions, setLogSessions] = React.useState<Record<string, any>[]>(
		[],
	);
	const [detailsLoading, setDetailsLoading] = React.useState(false);

	// Editable expiries & vehicle fields
	const [expiryDraft, setExpiryDraft] = React.useState<Record<string, string>>(
		{},
	);
	const [vehicleDraft, setVehicleDraft] = React.useState<
		Record<string, string>
	>({});

	// Log time dialog
	const [logEditSession, setLogEditSession] = React.useState<Record<
		string,
		any
	> | null>(null);
	const [logEndInput, setLogEndInput] = React.useState("");
	const [logReason, setLogReason] = React.useState("Admin correction");
	const [logSaving, setLogSaving] = React.useState(false);

	const filtered = React.useMemo(() => {
		const q = search.trim().toLowerCase();
		return drivers.filter((d) => {
			if (tab === "pending" && d.status !== "pending") return false;
			if (tab === "approved" && ["pending", "rejected"].includes(d.status))
				return false;
			if (tab === "online" && !d.is_online) return false;
			if (tab === "suspended" && !d.admin_suspended) return false;
			if (!q) return true;
			return (
				(d.full_name || "").toLowerCase().includes(q) ||
				(d.email || "").toLowerCase().includes(q) ||
				(d.vehicle_plate || "").toLowerCase().includes(q) ||
				(d.phone || "").toLowerCase().includes(q)
			);
		});
	}, [drivers, tab, search]);

	const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
	const paged = React.useMemo(
		() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
		[filtered, page],
	);

	const openDriver = async (driver: Record<string, any>) => {
		setSelectedDriver(driver);
		setDetailsLoading(true);
		setDocUrls({});
		setLogSessions([]);
		setExpiryDraft({
			licence_expire: (driver.licence_expire || "").slice(0, 10),
			endorsement_expire: (driver.endorsement_expire || "").slice(0, 10),
			cof_expire: (driver.cof_expire || "").slice(0, 10),
			vehicle_rego_expire: (driver.vehicle_rego_expire || "").slice(0, 10),
			insurance_expire: (driver.insurance_expire || "").slice(0, 10),
			visa_expire: (driver.visa_expire || "").slice(0, 10),
		});
		setVehicleDraft({
			vehicle_make: driver.vehicle_make || "",
			vehicle_year: String(driver.vehicle_year || ""),
			vehicle_color: driver.vehicle_color || "",
			vehicle_plate: driver.vehicle_plate || "",
			vehicle_type: driver.vehicle_type || "economy",
			city: driver.city || "",
		});

		const { data: logs } = await supabase
			.from("log_time")
			.select("*")
			.eq("driver_id", driver.id)
			.order("started_at", { ascending: false })
			.limit(50);
		setLogSessions(logs || []);

		const resolved: Record<string, string> = {};
		await Promise.all(
			DOC_FIELDS.map(async ([field]) => {
				if (driver[field]) {
					try {
						const signed = await getSignedDocUrl(driver[field]);
						if (signed) resolved[field] = signed;
					} catch {
						// ignore missing/unreadable doc
					}
				}
			}),
		);
		setDocUrls(resolved);
		setDetailsLoading(false);
	};

	const updateDriverMutation = useMutation({
		mutationFn: async (input: {
			id: string;
			patch: Record<string, unknown>;
			msg: string;
		}) => {
			const { error } = await supabase
				.from("drivers")
				.update(input.patch)
				.eq("id", input.id);
			if (error) throw error;
			return input;
		},
		onMutate: async ({ id, patch }) => {
			await queryClient.cancelQueries({ queryKey: adminKeys.drivers() });
			const prev = queryClient.getQueryData<Record<string, unknown>[]>(
				adminKeys.drivers(),
			);
			queryClient.setQueryData<Record<string, unknown>[]>(
				adminKeys.drivers(),
				(old) => (old || []).map((d) => (d.id === id ? { ...d, ...patch } : d)),
			);
			if (selectedDriver?.id === id) {
				setSelectedDriver((prev) => (prev ? { ...prev, ...patch } : prev));
			}
			return { prev };
		},
		onError: (err, _input, ctx) => {
			if (ctx?.prev) queryClient.setQueryData(adminKeys.drivers(), ctx.prev);
			toast.error(
				err instanceof Error ? err.message : "Failed to update driver",
			);
		},
		onSuccess: ({ msg }) => toast.success(msg),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: adminKeys.drivers() }),
	});

	const updateDriverField = (
		id: string,
		patch: Record<string, unknown>,
		msg: string,
	) => updateDriverMutation.mutate({ id, patch, msg });

	const openLogDialog = (session: Record<string, any>) => {
		const baseDate = session.ended_at ? new Date(session.ended_at) : new Date();
		const localIso = new Date(
			baseDate.getTime() - baseDate.getTimezoneOffset() * 60000,
		)
			.toISOString()
			.slice(0, 16);
		setLogEndInput(localIso);
		setLogReason("Admin correction");
		setLogEditSession(session);
	};

	const submitLogCorrection = async () => {
		if (!logEditSession || !logEndInput) return;
		setLogSaving(true);
		try {
			const iso = new Date(logEndInput).toISOString();
			await correctLogTimeEnd(
				logEditSession.id,
				iso,
				logReason.trim() || "Admin correction",
			);
			toast.success("Log time updated");
			setLogEditSession(null);
			if (selectedDriver) openDriver(selectedDriver);
		} catch (err) {
			toast.error(
				err instanceof Error ? err.message : "Failed to update log time",
			);
		} finally {
			setLogSaving(false);
		}
	};

	const driverBookings = selectedDriver
		? bookings.filter((b) => b.driver_id === selectedDriver.id)
		: [];
	const driverPayouts = selectedDriver
		? payouts.filter((p) => p.driver_id === selectedDriver.id)
		: [];

	const expiredDocCount = selectedDriver
		? DOC_FIELDS.filter(([, , expField]) => {
				if (!expField) return false;
				const st = expiryStatus(selectedDriver[expField]);
				return st?.label === "Expired";
			}).length
		: 0;

	const tierRides = Number(selectedDriver?.tier_rides_completed || 0);
	const tierProgress = Math.min(100, Math.round((tierRides / 150) * 100));
	const commissionPct = Math.round(commissionRateFor({}) * 100);

	return (
		<AdminShell title="Drivers">
			<Card>
				<CardHeader>
					<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<CardTitle>Driver Directory</CardTitle>
							<CardDescription>
								Approve NZTA documents, manage vehicle tiers, and inspect log
								time
							</CardDescription>
						</div>
						<Input
							className="sm:w-72"
							placeholder="Search name, plate, email, phone..."
							value={search}
							onChange={(e) => setSearch(e.target.value)}
						/>
					</div>
				</CardHeader>
				<CardContent className="grid gap-4">
					<Tabs value={tab} onValueChange={setTab}>
						<TabsList>
							<TabsTrigger value="all">All ({drivers.length})</TabsTrigger>
							<TabsTrigger value="pending">
								Pending ({drivers.filter((d) => d.status === "pending").length})
							</TabsTrigger>
							<TabsTrigger value="approved">Approved</TabsTrigger>
							<TabsTrigger value="online">
								Online ({drivers.filter((d) => d.is_online).length})
							</TabsTrigger>
							<TabsTrigger value="suspended">Suspended</TabsTrigger>
						</TabsList>
					</Tabs>

					{queryError ? (
						<QueryErrorAlert
							title="Could not load drivers"
							error={queryError}
							onRetry={() =>
								queryClient.invalidateQueries({ queryKey: adminKeys.all })
							}
						/>
					) : isLoading ? (
						<TableSkeleton />
					) : paged.length === 0 ? (
						<div className="py-12 text-center text-sm text-muted-foreground">
							No drivers match this filter.
						</div>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Driver</TableHead>
									<TableHead>Vehicle</TableHead>
									<TableHead>City</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Online</TableHead>
									<TableHead className="text-right">Actions</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{paged.map((d) => (
									<TableRow key={d.id}>
										<TableCell>
											<div className="font-medium">
												{d.full_name || "Unnamed"}
											</div>
											<div className="text-xs text-muted-foreground">
												{d.email} · {d.phone}
											</div>
										</TableCell>
										<TableCell>
											<div>{d.vehicle_plate || "—"}</div>
											<div className="text-xs text-muted-foreground">
												{d.vehicle_type || "economy"}
												{d.is_van_driver ? " · Van" : ""}
											</div>
										</TableCell>
										<TableCell>{d.city || "—"}</TableCell>
										<TableCell>
											<Badge
												variant={
													d.admin_suspended || d.status === "rejected"
														? "destructive"
														: d.status === "pending"
															? "secondary"
															: "outline"
												}
											>
												{d.admin_suspended
													? "suspended"
													: d.status || "approved"}
											</Badge>
										</TableCell>
										<TableCell>
											<Badge variant={d.is_online ? "default" : "outline"}>
												{d.is_online ? "Online" : "Offline"}
											</Badge>
										</TableCell>
										<TableCell className="text-right">
											<div className="flex justify-end gap-2">
												{d.status === "pending" ? (
													<Button
														size="sm"
														onClick={() =>
															updateDriverField(
																d.id,
																{ status: "offline" },
																"Driver approved",
															)
														}
													>
														Approve
													</Button>
												) : null}
												<Button
													size="sm"
													variant="outline"
													onClick={() => openDriver(d)}
												>
													Manage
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
				open={!!selectedDriver}
				onOpenChange={(o) => !o && setSelectedDriver(null)}
			>
				<SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
					{selectedDriver ? (
						<>
							<SheetHeader>
								<SheetTitle>{selectedDriver.full_name}</SheetTitle>
								<SheetDescription>
									{selectedDriver.email} · {selectedDriver.phone} · Plate{" "}
									{selectedDriver.vehicle_plate || "—"}
								</SheetDescription>
							</SheetHeader>

							<div className="mt-4 grid gap-4 px-4 pb-8">
								{expiredDocCount > 0 ? (
									<Alert variant="destructive">
										<AlertTriangle className="size-4" />
										<AlertTitle>Expired Documents</AlertTitle>
										<AlertDescription>
											{expiredDocCount} document(s) have expired on file.
										</AlertDescription>
									</Alert>
								) : null}

								<div className="flex flex-wrap gap-2">
									<Button
										size="sm"
										onClick={() =>
											updateDriverField(
												selectedDriver.id,
												{ status: "offline" },
												"Driver approved",
											)
										}
									>
										Approve
									</Button>
									<Button
										size="sm"
										variant="destructive"
										onClick={() =>
											updateDriverField(
												selectedDriver.id,
												{ status: "rejected", is_online: false },
												"Driver rejected",
											)
										}
									>
										Reject
									</Button>
									<Button
										size="sm"
										variant="outline"
										onClick={() =>
											updateDriverField(
												selectedDriver.id,
												{
													admin_suspended: !selectedDriver.admin_suspended,
													is_online: false,
												},
												selectedDriver.admin_suspended
													? "Driver unsuspended"
													: "Driver suspended",
											)
										}
									>
										{selectedDriver.admin_suspended ? "Unsuspend" : "Suspend"}
									</Button>
								</div>

								<Card>
									<CardContent className="grid gap-3 pt-4">
										<div className="grid gap-1.5">
											<div className="flex items-center justify-between text-xs">
												<span>
													Tier Progress ({tierRides}/150 rides) · Commission{" "}
													{commissionPct}%
												</span>
												<span className="tabular-nums">{tierProgress}%</span>
											</div>
											<Progress value={tierProgress} />
										</div>
										<div className="flex items-center justify-between">
											<Label>Van Driver (10-Seater XL Eligible)</Label>
											<Switch
												checked={!!selectedDriver.is_van_driver}
												onCheckedChange={(v) =>
													updateDriverField(
														selectedDriver.id,
														{ is_van_driver: v },
														"Updated van driver flag",
													)
												}
											/>
										</div>
										<div className="flex items-center justify-between">
											<Label>Lock Vehicle Tier Changes</Label>
											<Switch
												checked={!!selectedDriver.vehicle_type_locked}
												onCheckedChange={(v) =>
													updateDriverField(
														selectedDriver.id,
														{ vehicle_type_locked: v },
														"Updated vehicle tier lock",
													)
												}
											/>
										</div>
									</CardContent>
								</Card>

								<Tabs defaultValue="docs">
									<TabsList>
										<TabsTrigger value="docs">Documents</TabsTrigger>
										<TabsTrigger value="vehicle">Vehicle</TabsTrigger>
										<TabsTrigger value="logtime">
											Log Time ({logSessions.length})
										</TabsTrigger>
										<TabsTrigger value="earnings">
											Trips & Payouts ({driverBookings.length})
										</TabsTrigger>
									</TabsList>

									<TabsContent value="docs" className="grid gap-3 pt-2">
										<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
											{DOC_FIELDS.map(([field, label, expField]) => {
												const status = expField
													? expiryStatus(selectedDriver[expField])
													: null;
												return (
													<Card key={field}>
														<CardHeader className="flex flex-row items-center justify-between py-3">
															<CardTitle className="text-sm">{label}</CardTitle>
															{status ? (
																<Badge variant={status.variant}>
																	{status.label}
																</Badge>
															) : null}
														</CardHeader>
														<CardContent className="grid gap-2">
															{detailsLoading ? (
																<div className="grid gap-2">
																	<Skeleton className="mb-2 h-32 w-full rounded" />
																	<Skeleton className="h-3 w-24" />
																</div>
															) : docUrls[field] ? (
																<a
																	href={docUrls[field]}
																	target="_blank"
																	rel="noreferrer"
																	className="text-xs underline"
																>
																	<img
																		src={docUrls[field]}
																		alt={label}
																		className="mb-2 h-32 w-full rounded object-cover"
																	/>
																	Open full document
																</a>
															) : (
																<p className="text-xs text-muted-foreground">
																	Not uploaded
																</p>
															)}
															{expField ? (
																<div className="flex items-center gap-2 pt-1">
																	<Input
																		type="date"
																		className="h-8 text-xs"
																		value={expiryDraft[expField] || ""}
																		onChange={(e) =>
																			setExpiryDraft((prev) => ({
																				...prev,
																				[expField]: e.target.value,
																			}))
																		}
																	/>
																	<Button
																		size="sm"
																		variant="outline"
																		onClick={() =>
																			updateDriverField(
																				selectedDriver.id,
																				{
																					[expField]:
																						expiryDraft[expField] || null,
																				},
																				`Updated ${label} expiry`,
																			)
																		}
																	>
																		Save
																	</Button>
																</div>
															) : null}
														</CardContent>
													</Card>
												);
											})}
										</div>
									</TabsContent>

									<TabsContent value="vehicle" className="grid gap-3 pt-2">
										<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
											<div className="grid gap-1.5 sm:col-span-2">
												<Label>Vehicle Make & Model</Label>
												<Input
													value={vehicleDraft.vehicle_make || ""}
													onChange={(e) =>
														setVehicleDraft((p) => ({
															...p,
															vehicle_make: e.target.value,
														}))
													}
												/>
											</div>
											<div className="grid gap-1.5">
												<Label>Plate</Label>
												<Input
													value={vehicleDraft.vehicle_plate || ""}
													onChange={(e) =>
														setVehicleDraft((p) => ({
															...p,
															vehicle_plate: e.target.value.toUpperCase(),
														}))
													}
												/>
											</div>
											<div className="grid gap-1.5">
												<Label>Year</Label>
												<Input
													value={vehicleDraft.vehicle_year || ""}
													onChange={(e) =>
														setVehicleDraft((p) => ({
															...p,
															vehicle_year: e.target.value,
														}))
													}
												/>
											</div>
											<div className="grid gap-1.5">
												<Label>Color</Label>
												<Input
													value={vehicleDraft.vehicle_color || ""}
													onChange={(e) =>
														setVehicleDraft((p) => ({
															...p,
															vehicle_color: e.target.value,
														}))
													}
												/>
											</div>
											<div className="grid gap-1.5">
												<Label>Vehicle Tier</Label>
												<Select
													value={vehicleDraft.vehicle_type || "economy"}
													onValueChange={(v) =>
														setVehicleDraft((p) => ({ ...p, vehicle_type: v }))
													}
												>
													<SelectTrigger>
														<SelectValue />
													</SelectTrigger>
													<SelectContent>
														<SelectItem value="economy">Economy</SelectItem>
														<SelectItem value="comfort">Comfort</SelectItem>
														<SelectItem value="xl">XL</SelectItem>
														<SelectItem value="van">Van</SelectItem>
													</SelectContent>
												</Select>
											</div>
											<div className="grid gap-1.5 sm:col-span-2">
												<Label>City</Label>
												<Input
													value={vehicleDraft.city || ""}
													onChange={(e) =>
														setVehicleDraft((p) => ({
															...p,
															city: e.target.value,
														}))
													}
												/>
											</div>
										</div>
										<Button
											className="w-fit"
											onClick={() =>
												updateDriverField(
													selectedDriver.id,
													{
														vehicle_make: vehicleDraft.vehicle_make,
														vehicle_year: vehicleDraft.vehicle_year || null,
														vehicle_color: vehicleDraft.vehicle_color,
														vehicle_plate: vehicleDraft.vehicle_plate,
														vehicle_type: vehicleDraft.vehicle_type,
														city: vehicleDraft.city,
													},
													"Vehicle details saved",
												)
											}
										>
											Save Vehicle Details
										</Button>
									</TabsContent>

									<TabsContent value="logtime" className="pt-2">
										<Table>
											<TableHeader>
												<TableRow>
													<TableHead>Started</TableHead>
													<TableHead>Ended</TableHead>
													<TableHead>Duration</TableHead>
													<TableHead className="text-right">Action</TableHead>
												</TableRow>
											</TableHeader>
											<TableBody>
												{detailsLoading ? (
													[0, 1, 2].map((i) => (
														<TableRow key={`sk-log-${i}`}>
															<TableCell colSpan={4}>
																<Skeleton className="h-6 w-full" />
															</TableCell>
														</TableRow>
													))
												) : logSessions.length === 0 ? (
													<TableRow>
														<TableCell
															colSpan={4}
															className="py-6 text-center text-xs text-muted-foreground"
														>
															No log time sessions.
														</TableCell>
													</TableRow>
												) : (
													logSessions.map((s) => {
														const durMin = s.ended_at
															? Math.max(
																	0,
																	Math.round(
																		(new Date(s.ended_at).getTime() -
																			new Date(s.started_at).getTime()) /
																			60000,
																	),
																)
															: null;
														return (
															<TableRow key={s.id}>
																<TableCell className="text-xs">
																	{new Date(s.started_at).toLocaleString(
																		"en-NZ",
																	)}
																</TableCell>
																<TableCell className="text-xs">
																	{s.ended_at
																		? new Date(s.ended_at).toLocaleString(
																				"en-NZ",
																			)
																		: "Active"}
																</TableCell>
																<TableCell className="text-xs tabular-nums">
																	{durMin !== null ? `${durMin} min` : "Live"}
																</TableCell>
																<TableCell className="text-right">
																	<Button
																		size="sm"
																		variant="outline"
																		onClick={() => openLogDialog(s)}
																	>
																		Correct End
																	</Button>
																</TableCell>
															</TableRow>
														);
													})
												)}
											</TableBody>
										</Table>
									</TabsContent>

									<TabsContent value="earnings" className="grid gap-3 pt-2">
										<div className="text-sm">
											Earned across{" "}
											{driverBookings.filter(isEarningBooking).length} trips:{" "}
											<span className="font-semibold tabular-nums">
												{formatNZD(
													driverBookings
														.filter(isEarningBooking)
														.reduce((sum, b) => sum + driverShareOf(b), 0),
												)}
											</span>{" "}
											· Recorded payouts: {driverPayouts.length}
										</div>
										<Table>
											<TableHeader>
												<TableRow>
													<TableHead>Date</TableHead>
													<TableHead>Route</TableHead>
													<TableHead>Status</TableHead>
													<TableHead className="text-right">Share</TableHead>
												</TableRow>
											</TableHeader>
											<TableBody>
												{driverBookings.slice(0, 15).map((b) => (
													<TableRow key={b.id}>
														<TableCell className="text-xs">
															{b.booked_at
																? new Date(b.booked_at).toLocaleDateString(
																		"en-NZ",
																	)
																: "—"}
														</TableCell>
														<TableCell className="max-w-[200px] truncate text-xs text-muted-foreground">
															{b.pickup || "Pickup"} →{" "}
															{b.destination || "Destination"}
														</TableCell>
														<TableCell>
															<Badge variant="outline">{b.status}</Badge>
														</TableCell>
														<TableCell className="text-right text-xs tabular-nums">
															{formatNZD(driverShareOf(b))}
														</TableCell>
													</TableRow>
												))}
											</TableBody>
										</Table>
									</TabsContent>
								</Tabs>
							</div>
						</>
					) : null}
				</SheetContent>
			</Sheet>

			<Dialog
				open={!!logEditSession}
				onOpenChange={(o) => !o && setLogEditSession(null)}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Correct Log Time End</DialogTitle>
						<DialogDescription>
							Update the session end time and record an audit reason.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-3 py-2">
						<div className="grid gap-1.5">
							<Label>End Timestamp</Label>
							<Input
								type="datetime-local"
								value={logEndInput}
								onChange={(e) => setLogEndInput(e.target.value)}
							/>
						</div>
						<div className="grid gap-1.5">
							<Label>Reason</Label>
							<Input
								value={logReason}
								onChange={(e) => setLogReason(e.target.value)}
								placeholder="e.g. Forgot to go offline"
							/>
						</div>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setLogEditSession(null)}>
							Cancel
						</Button>
						<Button onClick={submitLogCorrection} disabled={logSaving}>
							{logSaving ? "Saving..." : "Save Correction"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</AdminShell>
	);
}
