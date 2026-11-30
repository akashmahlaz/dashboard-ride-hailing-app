import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useStore } from "@tanstack/react-store";
import {
	Bell,
	BellRing,
	Car,
	ChevronsUpDown,
	FileText,
	Flag,
	Inbox,
	LayoutDashboard,
	LogOut,
	MapPin,
	Monitor,
	Moon,
	RefreshCw,
	Search,
	Shield,
	Sun,
	UserCheck,
	Users,
	Wallet,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useTheme } from "#/components/theme-provider";
import { Avatar, AvatarFallback } from "#/components/ui/avatar";
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "#/components/ui/breadcrumb";
import { Button } from "#/components/ui/button";
import {
	CommandDialog,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandSeparator,
} from "#/components/ui/command";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { Separator } from "#/components/ui/separator";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarInset,
	SidebarMenu,
	SidebarMenuBadge,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarProvider,
	SidebarRail,
	SidebarTrigger,
} from "#/components/ui/sidebar";
import { Skeleton } from "#/components/ui/skeleton";
import {
	adminKeys,
	adminStore,
	setAdminSession,
	useAdminBookings,
	useAdminComplaints,
	useAdminDriverRequests,
	useAdminDrivers,
	useAdminRenewals,
	useAdminUsers,
} from "#/lib/admin-store";
import { getCurrentAdmin, signOutAdmin, supabase } from "#/lib/supabase";

interface AdminShellProps {
	title: string;
	children: React.ReactNode;
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
	if (typeof window === "undefined") return null;
	const AudioCtx =
		window.AudioContext ||
		(window as unknown as { webkitAudioContext: typeof AudioContext })
			.webkitAudioContext;
	if (!AudioCtx) return null;
	if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
		sharedAudioCtx = new AudioCtx();
	}
	return sharedAudioCtx;
}

function unlockAudio() {
	const ctx = getAudioCtx();
	if (ctx && ctx.state === "suspended") {
		ctx.resume().catch(() => {});
	}
}

async function playNotificationChime() {
	try {
		const ctx = getAudioCtx();
		if (!ctx) return;
		if (ctx.state === "suspended") {
			await ctx.resume();
		}
		const now = ctx.currentTime;
		const notes = [880, 1174.66];
		notes.forEach((freq, i) => {
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = "sine";
			osc.frequency.setValueAtTime(freq, now + i * 0.12);
			gain.gain.setValueAtTime(0.001, now + i * 0.12);
			gain.gain.exponentialRampToValueAtTime(0.22, now + i * 0.12 + 0.02);
			gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.25);
			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start(now + i * 0.12);
			osc.stop(now + i * 0.12 + 0.26);
		});
	} catch {
		// ignore audio autoplay restrictions if user hasn't interacted yet
	}
}

export function AdminShell({ title, children }: AdminShellProps) {
	const navigate = useNavigate();
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const admin = useStore(adminStore, (s) => s.admin);
	const [checkingAuth, setCheckingAuth] = React.useState(!admin);
	const [cmdOpen, setCmdOpen] = React.useState(false);
	const [notifPerm, setNotifPerm] = React.useState<
		NotificationPermission | "unsupported"
	>("default");
	const { theme, setTheme } = useTheme();
	const queryClient = useQueryClient();
	const drivers = useAdminDrivers().data || [];
	const riders = useAdminUsers().data || [];
	const bookings = useAdminBookings().data || [];
	const renewals = useAdminRenewals().data || [];
	const complaints = useAdminComplaints().data || [];
	const driverRequests = useAdminDriverRequests().data || [];
	const refreshAll = React.useCallback(
		() => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
		[queryClient],
	);

	React.useEffect(() => {
		const onGesture = () => unlockAudio();
		window.addEventListener("pointerdown", onGesture, { passive: true });
		window.addEventListener("keydown", onGesture, { passive: true });
		return () => {
			window.removeEventListener("pointerdown", onGesture);
			window.removeEventListener("keydown", onGesture);
		};
	}, []);

	const requestBrowserNotifications = React.useCallback(async () => {
		unlockAudio();
		if (typeof window === "undefined" || !("Notification" in window)) {
			toast.error("Browser notifications are not supported here.");
			return;
		}
		const res = await Notification.requestPermission();
		setNotifPerm(res);
		if (res === "granted") {
			playNotificationChime();
			toast.success("Desktop notifications enabled");
			new Notification("SafeRide NZ Admin", {
				body: "You will be notified for new drivers, requests, deletions, and complaints.",
			});
		} else if (res === "denied") {
			toast.error("Notifications blocked in browser settings.");
		}
	}, []);

	React.useEffect(() => {
		if (typeof window === "undefined" || !("Notification" in window)) {
			setNotifPerm("unsupported");
			return;
		}
		setNotifPerm(Notification.permission);
		if (
			admin &&
			Notification.permission === "default" &&
			!sessionStorage.getItem("saferide-notif-prompted")
		) {
			sessionStorage.setItem("saferide-notif-prompted", "1");
			toast("Enable desktop notifications?", {
				description:
					"Get instant alerts for new drivers, account deletions, and support complaints.",
				duration: 10000,
				action: {
					label: "Enable",
					onClick: () => {
						requestBrowserNotifications();
					},
				},
			});
		}
	}, [admin, requestBrowserNotifications]);

	const seenAlertIdsRef = React.useRef<Set<string> | null>(null);

	const pushAlert = React.useCallback(
		(key: string, titleText: string, body: string, to: string) => {
			if (seenAlertIdsRef.current?.has(key)) return;
			seenAlertIdsRef.current?.add(key);
			playNotificationChime();
			toast.info(titleText, {
				description: body,
				action: {
					label: "View",
					onClick: () => navigate({ to }),
				},
			});
			if (
				typeof window !== "undefined" &&
				"Notification" in window &&
				Notification.permission === "granted"
			) {
				const n = new Notification(titleText, { body });
				n.onclick = () => {
					window.focus();
					navigate({ to });
				};
			}
			refreshAll();
		},
		[navigate, refreshAll],
	);

	// Snapshot existing IDs on first data load, then notify on any newly arrived rows
	// (works reliably even for tables not yet added to supabase_realtime publication).
	React.useEffect(() => {
		if (!admin) return;
		const allReady =
			drivers.length > 0 ||
			driverRequests.length > 0 ||
			renewals.length > 0 ||
			complaints.length > 0;
		if (!allReady) return;

		if (seenAlertIdsRef.current === null) {
			const init = new Set<string>();
			for (const d of drivers) init.add(`drv:${d.id}`);
			for (const r of driverRequests) init.add(`req:${r.id}`);
			for (const r of renewals) init.add(`ren:${r.id}`);
			for (const c of complaints) init.add(`cmp:${c.id}`);
			seenAlertIdsRef.current = init;
			return;
		}

		for (const d of drivers) {
			if (!seenAlertIdsRef.current.has(`drv:${d.id}`)) {
				pushAlert(
					`drv:${d.id}`,
					"New Driver Signup",
					d.full_name || d.email || "A new driver registered.",
					"/drivers",
				);
			}
		}
		for (const r of driverRequests) {
			if (!seenAlertIdsRef.current.has(`req:${r.id}`)) {
				const isDel = r.request_type === "account_deletion";
				pushAlert(
					`req:${r.id}`,
					isDel ? "Account Deletion Request" : "New Driver Request",
					`${r.person_name || r.person_email || "A user"} submitted ${r.request_type || "a request"}.`,
					"/requests",
				);
			}
		}
		for (const r of renewals) {
			if (!seenAlertIdsRef.current.has(`ren:${r.id}`)) {
				pushAlert(
					`ren:${r.id}`,
					"New Document Renewal",
					`Renewal submitted for ${r.document_label || r.document_type || "document"}.`,
					"/renewals",
				);
			}
		}
		for (const c of complaints) {
			if (!seenAlertIdsRef.current.has(`cmp:${c.id}`)) {
				pushAlert(
					`cmp:${c.id}`,
					"New Support / Complaint Ticket",
					`${c.category || "Issue"} (${c.severity || "normal"}) reported.`,
					"/complaints",
				);
			}
		}
	}, [admin, drivers, driverRequests, renewals, complaints, pushAlert]);

	React.useEffect(() => {
		if (!admin) return;
		const channel = supabase
			.channel("admin-realtime-alerts")
			.on(
				"postgres_changes",
				{ event: "INSERT", schema: "public", table: "drivers" },
				(payload) => {
					const d = payload.new as Record<string, string>;
					pushAlert(
						`drv:${d.id}`,
						"New Driver Signup",
						d.full_name || d.email || "A new driver registered.",
						"/drivers",
					);
				},
			)
			.on(
				"postgres_changes",
				{ event: "INSERT", schema: "public", table: "driver_requests" },
				(payload) => {
					const r = payload.new as Record<string, string>;
					const isDel = r.request_type === "account_deletion";
					pushAlert(
						`req:${r.id}`,
						isDel ? "Account Deletion Request" : "New Driver Request",
						`${r.person_name || r.person_email || "A user"} submitted ${r.request_type || "a request"}.`,
						"/requests",
					);
				},
			)
			.on(
				"postgres_changes",
				{
					event: "INSERT",
					schema: "public",
					table: "driver_renewal_requests",
				},
				(payload) => {
					const r = payload.new as Record<string, string>;
					pushAlert(
						`ren:${r.id}`,
						"New Document Renewal",
						`Renewal submitted for ${r.document_label || r.document_type || "document"}.`,
						"/renewals",
					);
				},
			)
			.on(
				"postgres_changes",
				{ event: "INSERT", schema: "public", table: "driver_complaints" },
				(payload) => {
					const c = payload.new as Record<string, string>;
					pushAlert(
						`cmp:${c.id}`,
						"New Support / Complaint Ticket",
						`${c.category || "Issue"} (${c.severity || "normal"}) reported.`,
						"/complaints",
					);
				},
			)
			.subscribe();

		return () => {
			supabase.removeChannel(channel);
		};
	}, [admin, pushAlert]);

	React.useEffect(() => {
		const down = (e: KeyboardEvent) => {
			if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				setCmdOpen((open) => !open);
			}
		};
		document.addEventListener("keydown", down);
		return () => document.removeEventListener("keydown", down);
	}, []);

	React.useEffect(() => {
		let active = true;
		if (admin) {
			setCheckingAuth(false);
			return;
		}
		getCurrentAdmin()
			.then((found) => {
				if (!active) return;
				if (!found) {
					navigate({ to: "/login", replace: true });
					return;
				}
				setAdminSession(found);
				setCheckingAuth(false);
			})
			.catch(() => {
				if (active) navigate({ to: "/login", replace: true });
			});
		return () => {
			active = false;
		};
	}, [admin, navigate]);

	const pendingDrivers = drivers.filter((d) => d.status === "pending").length;
	const pendingRenewals = renewals.filter((r) => r.status === "pending").length;
	const openComplaints = complaints.filter((c) => c.status === "open").length;
	const pendingRequests = driverRequests.filter(
		(r) => r.status === "pending",
	).length;

	const mainNav = [
		{ title: "Dashboard", to: "/", icon: LayoutDashboard },
		{
			title: "Drivers",
			to: "/drivers",
			icon: Car,
			badge: pendingDrivers || undefined,
		},
		{ title: "Rides", to: "/rides", icon: MapPin },
		{ title: "Riders", to: "/riders", icon: Users },
		{
			title: "Renewals",
			to: "/renewals",
			icon: FileText,
			badge: pendingRenewals || undefined,
		},
		{
			title: "Complaints",
			to: "/complaints",
			icon: Flag,
			badge: openComplaints || undefined,
		},
		{ title: "Payouts", to: "/payouts", icon: Wallet },
	];

	const opsNav = [
		{
			title: "Requests & Deletions",
			to: "/requests",
			icon: Inbox,
			badge: pendingRequests || undefined,
		},
		{ title: "Cities & Boundaries", to: "/cities", icon: UserCheck },
		{ title: "Admin Access", to: "/admins", icon: Shield },
	];

	const handleLogout = async () => {
		await signOutAdmin();
		setAdminSession(null);
		navigate({ to: "/login", replace: true });
	};

	if (checkingAuth || !admin) {
		return (
			<div className="flex min-h-svh w-full bg-background">
				<div className="hidden w-64 shrink-0 border-r bg-sidebar p-4 md:flex md:flex-col md:gap-4">
					<Skeleton className="h-10 w-full rounded-lg" />
					<div className="grid gap-2 pt-2">
						{["s1", "s2", "s3", "s4", "s5", "s6", "s7"].map((k) => (
							<Skeleton key={k} className="h-8 w-full rounded-md" />
						))}
					</div>
					<div className="mt-auto">
						<Skeleton className="h-10 w-full rounded-lg" />
					</div>
				</div>
				<div className="flex flex-1 flex-col">
					<div className="flex h-12 items-center gap-3 border-b px-4 lg:px-6">
						<Skeleton className="h-6 w-6 rounded" />
						<Skeleton className="h-4 w-32 rounded" />
						<div className="ml-auto flex gap-2">
							<Skeleton className="h-8 w-24 rounded-md" />
							<Skeleton className="h-8 w-8 rounded-md" />
						</div>
					</div>
					<div className="grid gap-4 p-4 md:p-6">
						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
							{["c1", "c2", "c3", "c4"].map((k) => (
								<Skeleton key={k} className="h-32 w-full rounded-xl" />
							))}
						</div>
						<Skeleton className="h-64 w-full rounded-xl" />
					</div>
				</div>
			</div>
		);
	}

	const initials = (admin.name || "AD")
		.split(" ")
		.map((p) => p[0])
		.join("")
		.slice(0, 2)
		.toUpperCase();

	return (
		<SidebarProvider
			style={
				{
					"--sidebar-width": "calc(var(--spacing) * 64)",
					"--header-height": "calc(var(--spacing) * 12)",
				} as React.CSSProperties
			}
		>
			<Sidebar collapsible="icon">
				<SidebarHeader>
					<SidebarMenu>
						<SidebarMenuItem>
							<SidebarMenuButton size="lg" asChild>
								<Link to="/">
									<div className="bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg">
										<Car className="size-4" />
									</div>
									<div className="grid flex-1 text-left text-sm leading-tight">
										<span className="truncate font-semibold">SafeRide NZ</span>
										<span className="truncate text-xs">Admin Console</span>
									</div>
								</Link>
							</SidebarMenuButton>
						</SidebarMenuItem>
					</SidebarMenu>
				</SidebarHeader>

				<SidebarContent>
					<SidebarGroup>
						<SidebarGroupLabel>Operations</SidebarGroupLabel>
						<SidebarMenu>
							{mainNav.map((item) => (
								<SidebarMenuItem key={item.to}>
									<SidebarMenuButton
										asChild
										tooltip={item.title}
										isActive={
											pathname === item.to ||
											(item.to !== "/" && pathname.startsWith(item.to))
										}
									>
										<Link to={item.to}>
											<item.icon />
											<span>{item.title}</span>
										</Link>
									</SidebarMenuButton>
									{item.badge ? (
										<SidebarMenuBadge>{item.badge}</SidebarMenuBadge>
									) : null}
								</SidebarMenuItem>
							))}
						</SidebarMenu>
					</SidebarGroup>

					<SidebarGroup>
						<SidebarGroupLabel>Compliance & Settings</SidebarGroupLabel>
						<SidebarMenu>
							{opsNav.map((item) => (
								<SidebarMenuItem key={item.to}>
									<SidebarMenuButton
										asChild
										tooltip={item.title}
										isActive={pathname.startsWith(item.to)}
									>
										<Link to={item.to}>
											<item.icon />
											<span>{item.title}</span>
										</Link>
									</SidebarMenuButton>
									{item.badge ? (
										<SidebarMenuBadge>{item.badge}</SidebarMenuBadge>
									) : null}
								</SidebarMenuItem>
							))}
						</SidebarMenu>
					</SidebarGroup>
				</SidebarContent>

				<SidebarFooter>
					<SidebarMenu>
						<SidebarMenuItem>
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<SidebarMenuButton
										size="lg"
										className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
									>
										<Avatar className="h-8 w-8 rounded-lg">
											<AvatarFallback className="rounded-lg">
												{initials}
											</AvatarFallback>
										</Avatar>
										<div className="grid flex-1 text-left text-sm leading-tight">
											<span className="truncate font-medium">{admin.name}</span>
											<span className="truncate text-xs">{admin.email}</span>
										</div>
										<ChevronsUpDown className="ml-auto size-4" />
									</SidebarMenuButton>
								</DropdownMenuTrigger>
								<DropdownMenuContent
									className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
									side="right"
									align="end"
									sideOffset={4}
								>
									<DropdownMenuLabel className="p-0 font-normal">
										<div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
											<Avatar className="h-8 w-8 rounded-lg">
												<AvatarFallback className="rounded-lg">
													{initials}
												</AvatarFallback>
											</Avatar>
											<div className="grid flex-1 text-left text-sm leading-tight">
												<span className="truncate font-medium">
													{admin.name}
												</span>
												<span className="truncate text-xs">{admin.email}</span>
											</div>
										</div>
									</DropdownMenuLabel>
									<DropdownMenuSeparator />
									<DropdownMenuItem onClick={handleLogout}>
										<LogOut className="mr-2 size-4" />
										Log out
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						</SidebarMenuItem>
					</SidebarMenu>
				</SidebarFooter>
				<SidebarRail />
			</Sidebar>

			<SidebarInset>
				<header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
					<div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
						<SidebarTrigger className="-ml-1" />
						<Separator
							orientation="vertical"
							className="mx-2 data-[orientation=vertical]:h-4"
						/>
						<Breadcrumb>
							<BreadcrumbList>
								<BreadcrumbItem className="hidden md:block">
									<BreadcrumbLink asChild>
										<Link to="/">Admin</Link>
									</BreadcrumbLink>
								</BreadcrumbItem>
								<BreadcrumbSeparator className="hidden md:block" />
								<BreadcrumbItem>
									<BreadcrumbPage>{title}</BreadcrumbPage>
								</BreadcrumbItem>
							</BreadcrumbList>
						</Breadcrumb>
						<div className="ml-auto flex items-center gap-2">
							<Button
								variant="outline"
								size="sm"
								className="hidden sm:inline-flex gap-2 text-muted-foreground"
								onClick={() => setCmdOpen(true)}
							>
								<Search className="size-3.5" />
								<span>Search...</span>
								<kbd className="bg-muted text-muted-foreground pointer-events-none inline-flex h-5 items-center gap-1 rounded border px-1.5 font-mono text-[10px] font-medium">
									⌘K
								</kbd>
							</Button>
							<Button variant="outline" size="sm" onClick={refreshAll}>
								<RefreshCw className="mr-1.5 size-3.5" />
								Refresh
							</Button>
							{notifPerm !== "unsupported" ? (
								<Button
									variant={notifPerm === "granted" ? "outline" : "secondary"}
									size="icon"
									className="size-8"
									onClick={requestBrowserNotifications}
									title={
										notifPerm === "granted"
											? "Desktop notifications enabled"
											: "Enable desktop notifications"
									}
									aria-label="Desktop notifications"
								>
									{notifPerm === "granted" ? (
										<BellRing className="size-4" />
									) : (
										<Bell className="size-4" />
									)}
								</Button>
							) : null}
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button
										variant="outline"
										size="icon"
										className="size-8"
										aria-label="Toggle theme"
									>
										{theme === "dark" ? (
											<Moon className="size-4" />
										) : theme === "light" ? (
											<Sun className="size-4" />
										) : (
											<Monitor className="size-4" />
										)}
									</Button>
								</DropdownMenuTrigger>
								<DropdownMenuContent align="end">
									<DropdownMenuItem onClick={() => setTheme("light")}>
										<Sun className="mr-2 size-4" />
										Light
									</DropdownMenuItem>
									<DropdownMenuItem onClick={() => setTheme("dark")}>
										<Moon className="mr-2 size-4" />
										Dark
									</DropdownMenuItem>
									<DropdownMenuItem onClick={() => setTheme("system")}>
										<Monitor className="mr-2 size-4" />
										System
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						</div>
					</div>
				</header>
				<CommandDialog open={cmdOpen} onOpenChange={setCmdOpen}>
					<CommandInput placeholder="Jump to page, driver, rider, or ride..." />
					<CommandList>
						<CommandEmpty>No matching results.</CommandEmpty>
						<CommandGroup heading="Navigation">
							{[...mainNav, ...opsNav].map((item) => (
								<CommandItem
									key={item.to}
									onSelect={() => {
										setCmdOpen(false);
										navigate({ to: item.to });
									}}
								>
									<item.icon className="mr-2 size-4" />
									<span>{item.title}</span>
								</CommandItem>
							))}
						</CommandGroup>
						<CommandSeparator />
						<CommandGroup heading="Drivers">
							{drivers.slice(0, 8).map((d) => (
								<CommandItem
									key={d.id}
									onSelect={() => {
										setCmdOpen(false);
										navigate({ to: "/drivers" });
									}}
								>
									<Car className="mr-2 size-4" />
									<span>{d.full_name || d.email || d.id.slice(0, 8)}</span>
									<span className="ml-auto text-xs text-muted-foreground">
										{d.status}
									</span>
								</CommandItem>
							))}
						</CommandGroup>
						<CommandSeparator />
						<CommandGroup heading="Riders">
							{riders.slice(0, 6).map((r) => (
								<CommandItem
									key={r.id}
									onSelect={() => {
										setCmdOpen(false);
										navigate({ to: "/riders" });
									}}
								>
									<Users className="mr-2 size-4" />
									<span>{r.name || r.email || r.id.slice(0, 8)}</span>
								</CommandItem>
							))}
						</CommandGroup>
						<CommandSeparator />
						<CommandGroup heading="Recent Rides">
							{bookings.slice(0, 6).map((b) => (
								<CommandItem
									key={b.id}
									onSelect={() => {
										setCmdOpen(false);
										navigate({ to: "/rides" });
									}}
								>
									<MapPin className="mr-2 size-4" />
									<span>
										{b.rider_name || "Rider"} • {b.status}
									</span>
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</CommandDialog>
				<div className="flex flex-1 flex-col">
					<div className="@container/main flex flex-1 flex-col gap-2">
						<div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6 px-4 lg:px-6">
							{children}
						</div>
					</div>
				</div>
			</SidebarInset>
		</SidebarProvider>
	);
}
