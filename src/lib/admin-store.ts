import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useStore } from "@tanstack/react-store";
import { Store } from "@tanstack/store";
import { type AdminRecord, supabase } from "./supabase";

export interface AdminUIState {
	admin: AdminRecord | null;
	search: string;
}

export const adminStore = new Store<AdminUIState>({
	admin: null,
	search: "",
});

export const setAdminSession = (admin: AdminRecord | null) => {
	adminStore.setState((s) => ({ ...s, admin }));
};

const ADMIN_STALE_TIME = 10_000;

export const adminKeys = {
	all: ["admin"] as const,
	bookings: () => [...adminKeys.all, "bookings"] as const,
	drivers: () => [...adminKeys.all, "drivers"] as const,
	users: () => [...adminKeys.all, "users"] as const,
	renewals: () => [...adminKeys.all, "renewals"] as const,
	complaints: () => [...adminKeys.all, "complaints"] as const,
	payouts: () => [...adminKeys.all, "payouts"] as const,
	cities: () => [...adminKeys.all, "cities"] as const,
	driverRequests: () => [...adminKeys.all, "driver_requests"] as const,
	logTime: () => [...adminKeys.all, "log_time"] as const,
	adminsList: () => [...adminKeys.all, "admins-list"] as const,
};

const fetchBookings = async () => {
	const { data, error } = await supabase
		.from("bookings")
		.select("*")
		.order("booked_at", { ascending: false })
		.limit(500);
	if (error) throw error;
	return data || [];
};

const fetchDrivers = async () => {
	const { data, error } = await supabase
		.from("drivers")
		.select("*")
		.order("registered_at", { ascending: false });
	if (error) throw error;
	return data || [];
};

const fetchUsers = async () => {
	const { data, error } = await supabase
		.from("users")
		.select("*")
		.order("created_at", { ascending: false });
	if (error) throw error;
	return data || [];
};

const fetchRenewals = async () => {
	const { data, error } = await supabase
		.from("driver_renewal_requests")
		.select("*")
		.order("requested_at", { ascending: false });
	if (error) throw error;
	return data || [];
};

const fetchComplaints = async () => {
	const { data, error } = await supabase
		.from("driver_complaints")
		.select("*")
		.order("created_at", { ascending: false });
	if (error) throw error;
	return data || [];
};

const fetchPayouts = async () => {
	const { data, error } = await supabase
		.from("payouts")
		.select("*")
		.order("paid_at", { ascending: false });
	if (error) throw error;
	return data || [];
};

const fetchCities = async () => {
	const { data, error } = await supabase
		.from("cities")
		.select("*")
		.order("name", { ascending: true });
	if (error) throw error;
	return data || [];
};

const fetchDriverRequests = async () => {
	const { data, error } = await supabase
		.from("driver_requests")
		.select("*")
		.order("created_at", { ascending: false })
		.limit(100);
	if (error) throw error;
	return data || [];
};

const fetchLogTimes = async () => {
	const { data, error } = await supabase
		.from("log_time")
		.select("*")
		.order("started_at", { ascending: false })
		.limit(200);
	if (error) throw error;
	return data || [];
};

export const adminQueryOptions = {
	bookings: (enabled = true) =>
		queryOptions({
			queryKey: adminKeys.bookings(),
			queryFn: fetchBookings,
			enabled,
			staleTime: ADMIN_STALE_TIME,
			refetchInterval: 15_000,
		}),
	drivers: (enabled = true) =>
		queryOptions({
			queryKey: adminKeys.drivers(),
			queryFn: fetchDrivers,
			enabled,
			staleTime: ADMIN_STALE_TIME,
			refetchInterval: 15_000,
		}),
	users: (enabled = true) =>
		queryOptions({
			queryKey: adminKeys.users(),
			queryFn: fetchUsers,
			enabled,
			staleTime: ADMIN_STALE_TIME,
		}),
	renewals: (enabled = true) =>
		queryOptions({
			queryKey: adminKeys.renewals(),
			queryFn: fetchRenewals,
			enabled,
			staleTime: ADMIN_STALE_TIME,
			refetchInterval: 15_000,
		}),
	complaints: (enabled = true) =>
		queryOptions({
			queryKey: adminKeys.complaints(),
			queryFn: fetchComplaints,
			enabled,
			staleTime: ADMIN_STALE_TIME,
			refetchInterval: 15_000,
		}),
	payouts: (enabled = true) =>
		queryOptions({
			queryKey: adminKeys.payouts(),
			queryFn: fetchPayouts,
			enabled,
			staleTime: ADMIN_STALE_TIME,
		}),
	cities: (enabled = true) =>
		queryOptions({
			queryKey: adminKeys.cities(),
			queryFn: fetchCities,
			enabled,
			staleTime: ADMIN_STALE_TIME,
		}),
	driverRequests: (enabled = true) =>
		queryOptions({
			queryKey: adminKeys.driverRequests(),
			queryFn: fetchDriverRequests,
			enabled,
			staleTime: ADMIN_STALE_TIME,
			refetchInterval: 15_000,
		}),
	logTime: (enabled = true) =>
		queryOptions({
			queryKey: adminKeys.logTime(),
			queryFn: fetchLogTimes,
			enabled,
			staleTime: ADMIN_STALE_TIME,
		}),
};

function useAdminEnabled() {
	return useStore(adminStore, (s) => !!s.admin);
}

export function useAdminBookings() {
	return useQuery(adminQueryOptions.bookings(useAdminEnabled()));
}
export function useAdminDrivers() {
	return useQuery(adminQueryOptions.drivers(useAdminEnabled()));
}
export function useAdminUsers() {
	return useQuery(adminQueryOptions.users(useAdminEnabled()));
}
export function useAdminRenewals() {
	return useQuery(adminQueryOptions.renewals(useAdminEnabled()));
}
export function useAdminComplaints() {
	return useQuery(adminQueryOptions.complaints(useAdminEnabled()));
}
export function useAdminPayouts() {
	return useQuery(adminQueryOptions.payouts(useAdminEnabled()));
}
export function useAdminCities() {
	return useQuery(adminQueryOptions.cities(useAdminEnabled()));
}
export function useAdminDriverRequests() {
	return useQuery(adminQueryOptions.driverRequests(useAdminEnabled()));
}
export function useAdminLogTimes() {
	return useQuery(adminQueryOptions.logTime(useAdminEnabled()));
}

export function useAdminData() {
	const queryClient = useQueryClient();
	const enabled = useAdminEnabled();

	const bookingsQuery = useQuery(adminQueryOptions.bookings(enabled));
	const driversQuery = useQuery(adminQueryOptions.drivers(enabled));
	const usersQuery = useQuery(adminQueryOptions.users(enabled));
	const renewalsQuery = useQuery(adminQueryOptions.renewals(enabled));
	const complaintsQuery = useQuery(adminQueryOptions.complaints(enabled));
	const payoutsQuery = useQuery(adminQueryOptions.payouts(enabled));
	const citiesQuery = useQuery(adminQueryOptions.cities(enabled));
	const driverRequestsQuery = useQuery(
		adminQueryOptions.driverRequests(enabled),
	);
	const logTimesQuery = useQuery(adminQueryOptions.logTime(enabled));

	const refreshAll = () => {
		queryClient.invalidateQueries({ queryKey: adminKeys.all });
	};

	return {
		bookings: bookingsQuery.data || [],
		drivers: driversQuery.data || [],
		users: usersQuery.data || [],
		riders: usersQuery.data || [],
		renewals: renewalsQuery.data || [],
		complaints: complaintsQuery.data || [],
		payouts: payoutsQuery.data || [],
		cities: citiesQuery.data || [],
		driverRequests: driverRequestsQuery.data || [],
		logTimes: logTimesQuery.data || [],
		isLoading:
			bookingsQuery.isLoading || driversQuery.isLoading || usersQuery.isLoading,
		refreshAll,
		queries: {
			bookings: bookingsQuery,
			drivers: driversQuery,
			users: usersQuery,
			renewals: renewalsQuery,
			complaints: complaintsQuery,
			payouts: payoutsQuery,
			cities: citiesQuery,
			driverRequests: driverRequestsQuery,
			logTime: logTimesQuery,
		},
	};
}
