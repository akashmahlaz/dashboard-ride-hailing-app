import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL =
	import.meta.env.VITE_SUPABASE_URL ||
	"https://ionkwpxmwshqisltkasx.supabase.co";
const SUPABASE_ANON_KEY =
	import.meta.env.VITE_SUPABASE_ANON_KEY ||
	"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imlvbmt3cHhtd3NocWlzbHRrYXN4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5NjY0MzYsImV4cCI6MjEwMDU0MjQzNn0.ZXygVEgNLQk268XNcP9kDeZJXcnVanbL6Img_wZ9rzE";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
	auth: {
		persistSession: true,
		autoRefreshToken: true,
		detectSessionInUrl: false,
	},
});

const authedHeaders = async () => {
	const { data } = await supabase.auth.getSession();
	const token = data?.session?.access_token || SUPABASE_ANON_KEY;
	return {
		"Content-Type": "application/json",
		Authorization: `Bearer ${token}`,
		apikey: SUPABASE_ANON_KEY,
	};
};

export interface AdminRecord {
	id: string;
	name: string;
	email: string;
	isManager?: boolean;
	createdAt?: string;
}

export async function signInAdmin(
	email: string,
	password: string,
): Promise<AdminRecord> {
	const { data, error } = await supabase.auth.signInWithPassword({
		email: email.trim().toLowerCase(),
		password,
	});
	if (error || !data.user) {
		throw new Error(error?.message || "Invalid email or password.");
	}

	const { data: adminRow, error: adminErr } = await supabase
		.from("admins")
		.select("id, name, is_manager")
		.eq("id", data.user.id)
		.maybeSingle();

	if (adminErr) throw new Error(adminErr.message);
	if (!adminRow) {
		await supabase.auth.signOut();
		throw new Error("This account does not have admin access.");
	}

	return {
		id: adminRow.id,
		name: adminRow.name || "Admin",
		email: data.user.email || email,
		isManager: !!adminRow.is_manager,
		createdAt: data.user.created_at,
	};
}

export async function getCurrentAdmin(): Promise<AdminRecord | null> {
	const { data } = await supabase.auth.getSession();
	const user = data?.session?.user;
	if (!user) return null;
	const { data: adminRow } = await supabase
		.from("admins")
		.select("id, name, is_manager")
		.eq("id", user.id)
		.maybeSingle();
	if (!adminRow) return null;
	return {
		id: adminRow.id,
		name: adminRow.name || "Admin",
		email: user.email || "",
		isManager: !!adminRow.is_manager,
		createdAt: user.created_at,
	};
}

export async function signOutAdmin() {
	await supabase.auth.signOut();
}

export async function sendPasswordReset(email: string) {
	const redirectTo = `${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/reset-password`;
	const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
		redirectTo,
	});
	if (error) throw new Error(error.message);
}

export async function verifyPasswordResetCode(email: string, token: string) {
	const { error } = await supabase.auth.verifyOtp({
		email: email.trim(),
		token: token.trim(),
		type: "recovery",
	});
	if (error) throw new Error(error.message);
}

export async function setNewPassword(password: string) {
	const { error } = await supabase.auth.updateUser({ password });
	if (error) throw new Error(error.message);
}

export async function getSignedDocUrl(
	pathOrUrl: string,
): Promise<string | null> {
	if (!pathOrUrl) return null;
	// DB columns store full public-style URLs (`.../driver-documents/<key>`);
	// the Edge Function expects the bucket-relative `<key>`.
	const marker = "/driver-documents/";
	const idx = pathOrUrl.indexOf(marker);
	const objectPath =
		idx >= 0 ? pathOrUrl.slice(idx + marker.length).split("?")[0] : pathOrUrl;

	const res = await fetch(
		`${SUPABASE_URL}/functions/v1/get-driver-document-url`,
		{
			method: "POST",
			headers: await authedHeaders(),
			body: JSON.stringify({ path: objectPath }),
		},
	);
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || "Could not load document URL.");
	return data.signedUrl || data.url || null;
}

export async function listAdmins(): Promise<AdminRecord[]> {
	const res = await fetch(`${SUPABASE_URL}/functions/v1/list-admins`, {
		method: "POST",
		headers: await authedHeaders(),
		body: JSON.stringify({}),
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || "Could not load admins.");
	return (data.admins || []).map(
		(a: {
			id: string;
			name?: string;
			email?: string;
			isManager?: boolean;
		}) => ({
			id: a.id,
			name: a.name || "Admin",
			email: a.email || "",
			isManager: !!a.isManager,
		}),
	);
}

export async function createAdmin(
	name: string,
	email: string,
	isManager = false,
) {
	const res = await fetch(`${SUPABASE_URL}/functions/v1/create-admin`, {
		method: "POST",
		headers: await authedHeaders(),
		body: JSON.stringify({
			name: name.trim(),
			email: email.trim().toLowerCase(),
			isManager,
		}),
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || "Could not create admin.");
	return data;
}

export async function updateAdminEmail(adminId: string, newEmail: string) {
	const res = await fetch(`${SUPABASE_URL}/functions/v1/update-admin-email`, {
		method: "POST",
		headers: await authedHeaders(),
		body: JSON.stringify({ adminId, newEmail: newEmail.trim().toLowerCase() }),
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || "Could not update admin email.");
	return data;
}

export async function deleteRider(riderId: string, reason: string) {
	const res = await fetch(`${SUPABASE_URL}/functions/v1/delete-rider`, {
		method: "POST",
		headers: await authedHeaders(),
		body: JSON.stringify({ riderId, reason }),
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || "Could not delete rider.");
	return data;
}

export async function scheduleAccountDeletion(
	requestId: string,
	note: string,
	earned?: number | null,
	owed?: number | null,
) {
	const { data, error } = await supabase.rpc("schedule_account_deletion", {
		p_request: requestId,
		p_note: note || null,
		p_earned: earned ?? null,
		p_owed: owed ?? null,
	});
	if (error) throw new Error(error.message);
	return data;
}

export async function cancelAccountDeletion(requestId: string) {
	const { error } = await supabase.rpc("cancel_account_deletion", {
		p_request: requestId,
	});
	if (error) throw new Error(error.message);
}

export async function restoreClosedAccount(requestId: string) {
	const res = await fetch(`${SUPABASE_URL}/functions/v1/delete-account`, {
		method: "POST",
		headers: await authedHeaders(),
		body: JSON.stringify({ mode: "restore", requestId }),
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || "Could not restore account.");
	return data;
}

export async function decideDriverRequest(
	requestId: string,
	approve: boolean,
	note?: string,
) {
	const { error } = await supabase.rpc("decide_driver_request", {
		p_request: requestId,
		p_approve: approve,
		p_note: note || null,
	});
	if (error) throw new Error(error.message);
}

export async function correctLogTimeEnd(
	sessionId: string,
	newEndedAtIso: string,
	reason: string,
) {
	const { error } = await supabase.rpc("correct_log_time_end", {
		p_log_time_id: sessionId,
		p_new_end: newEndedAtIso,
		p_reason: reason,
	});
	if (error) throw new Error(error.message);
}
