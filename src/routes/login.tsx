import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Car } from "lucide-react";
import * as React from "react";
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
import { Skeleton } from "#/components/ui/skeleton";
import { setAdminSession } from "#/lib/admin-store";
import {
	getCurrentAdmin,
	sendPasswordReset,
	setNewPassword,
	signInAdmin,
	verifyPasswordResetCode,
} from "#/lib/supabase";

export const Route = createFileRoute("/login")({
	component: AdminLoginPage,
});

const ADMIN_PIN = "3525";

function AdminLoginPage() {
	const navigate = useNavigate();
	const [checkingSession, setCheckingSession] = React.useState(true);
	const [pinUnlocked, setPinUnlocked] = React.useState(false);
	const [pin, setPin] = React.useState("");
	const [pinError, setPinError] = React.useState("");
	const [email, setEmail] = React.useState("");
	const [password, setPassword] = React.useState("");
	const [loading, setLoading] = React.useState(false);
	const [error, setError] = React.useState("");

	const [forgotOpen, setForgotOpen] = React.useState(false);
	const [forgotEmail, setForgotEmail] = React.useState("");
	const [forgotSent, setForgotSent] = React.useState(false);
	const [resetCode, setResetCode] = React.useState("");
	const [codeVerified, setCodeVerified] = React.useState(false);
	const [newPass, setNewPass] = React.useState("");
	const [forgotError, setForgotError] = React.useState("");
	const [forgotLoading, setForgotLoading] = React.useState(false);

	React.useEffect(() => {
		let active = true;
		getCurrentAdmin()
			.then((found) => {
				if (!active) return;
				if (found) {
					setAdminSession(found);
					navigate({ to: "/", replace: true });
					return;
				}
				setCheckingSession(false);
			})
			.catch(() => {
				if (active) setCheckingSession(false);
			});
		return () => {
			active = false;
		};
	}, [navigate]);

	const handlePinSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (pin === ADMIN_PIN) {
			setPinError("");
			setPinUnlocked(true);
		} else {
			setPinError("Incorrect PIN.");
		}
	};

	const handleLogin = async (e: React.FormEvent) => {
		e.preventDefault();
		setError("");
		setLoading(true);
		try {
			const admin = await signInAdmin(email, password);
			setAdminSession(admin);
			navigate({ to: "/", replace: true });
		} catch (err) {
			setError(err instanceof Error ? err.message : "Login failed");
		} finally {
			setLoading(false);
		}
	};

	const handleSendReset = async () => {
		setForgotError("");
		setForgotLoading(true);
		try {
			await sendPasswordReset(forgotEmail);
			setForgotSent(true);
		} catch (err) {
			setForgotError(
				err instanceof Error ? err.message : "Could not send reset code.",
			);
		} finally {
			setForgotLoading(false);
		}
	};

	const handleVerifyReset = async () => {
		setForgotError("");
		setForgotLoading(true);
		try {
			await verifyPasswordResetCode(forgotEmail, resetCode);
			setCodeVerified(true);
		} catch (err) {
			setForgotError(err instanceof Error ? err.message : "Invalid code.");
		} finally {
			setForgotLoading(false);
		}
	};

	const handleApplyPassword = async () => {
		if (newPass.length < 6) {
			setForgotError("Password must be at least 6 characters.");
			return;
		}
		setForgotError("");
		setForgotLoading(true);
		try {
			await setNewPassword(newPass);
			setForgotOpen(false);
		} catch (err) {
			setForgotError(
				err instanceof Error ? err.message : "Could not update password.",
			);
		} finally {
			setForgotLoading(false);
		}
	};

	return (
		<div className="bg-muted flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10">
			<div className="flex w-full max-w-sm flex-col gap-6">
				<div className="flex items-center gap-2 self-center font-medium">
					<div className="bg-primary text-primary-foreground flex size-6 items-center justify-center rounded-md">
						<Car className="size-4" />
					</div>
					SafeRide NZ
				</div>
				<Card>
					{checkingSession ? (
						<>
							<CardHeader className="items-center gap-2">
								<Skeleton className="h-6 w-32" />
								<Skeleton className="h-4 w-52" />
							</CardHeader>
							<CardContent className="grid gap-4">
								<div className="grid gap-2">
									<Skeleton className="h-4 w-12" />
									<Skeleton className="h-9 w-full" />
								</div>
								<Skeleton className="h-9 w-full" />
							</CardContent>
						</>
					) : (
						<>
							<CardHeader className="text-center">
								<CardTitle className="text-xl">
									{pinUnlocked ? "Admin Login" : "Dashboard"}
								</CardTitle>
								<CardDescription>
									{pinUnlocked
										? "Sign in with your SafeRide administrator account"
										: "Enter the admin PIN to continue."}
								</CardDescription>
							</CardHeader>
							<CardContent>
								{!pinUnlocked ? (
									<form onSubmit={handlePinSubmit} className="grid gap-4">
										<div className="grid gap-2">
											<Label htmlFor="admin-pin">PIN</Label>
											<Input
												id="admin-pin"
												type="password"
												inputMode="numeric"
												placeholder="PIN"
												autoFocus
												value={pin}
												onChange={(e) => {
													setPin(e.target.value);
													setPinError("");
												}}
												required
											/>
										</div>
										{pinError ? (
											<p className="text-destructive text-sm">{pinError}</p>
										) : null}
										<Button type="submit" className="w-full">
											Continue
										</Button>
									</form>
								) : (
									<form onSubmit={handleLogin} className="grid gap-4">
										<div className="grid gap-2">
											<Label htmlFor="email">Email</Label>
											<Input
												id="email"
												type="email"
												placeholder="admin@saferide.co.nz"
												value={email}
												onChange={(e) => setEmail(e.target.value)}
												required
											/>
										</div>
										<div className="grid gap-2">
											<div className="flex items-center justify-between">
												<Label htmlFor="password">Password</Label>
												<button
													type="button"
													onClick={() => {
														setForgotEmail(email);
														setForgotSent(false);
														setCodeVerified(false);
														setResetCode("");
														setNewPass("");
														setForgotError("");
														setForgotOpen(true);
													}}
													className="text-xs underline-offset-4 hover:underline"
												>
													Forgot password?
												</button>
											</div>
											<Input
												id="password"
												type="password"
												value={password}
												onChange={(e) => setPassword(e.target.value)}
												required
											/>
										</div>
										{error ? (
											<p className="text-destructive text-sm">{error}</p>
										) : null}
										<Button type="submit" className="w-full" disabled={loading}>
											{loading ? "Signing in..." : "Sign In"}
										</Button>
									</form>
								)}
							</CardContent>
						</>
					)}
				</Card>
			</div>

			<Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Reset Admin Password</DialogTitle>
						<DialogDescription>
							{codeVerified
								? "Choose a new password for your admin account."
								: forgotSent
									? "Enter the verification code emailed to you."
									: "Enter your admin email to receive a reset code."}
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-3 py-2">
						{!forgotSent ? (
							<Input
								type="email"
								placeholder="admin@saferide.co.nz"
								value={forgotEmail}
								onChange={(e) => setForgotEmail(e.target.value)}
							/>
						) : !codeVerified ? (
							<Input
								placeholder="Verification code"
								value={resetCode}
								onChange={(e) =>
									setResetCode(e.target.value.replace(/[^0-9]/g, ""))
								}
							/>
						) : (
							<Input
								type="password"
								placeholder="New password (min 6 chars)"
								value={newPass}
								onChange={(e) => setNewPass(e.target.value)}
							/>
						)}
						{forgotError ? (
							<p className="text-destructive text-sm">{forgotError}</p>
						) : null}
					</div>
					<DialogFooter>
						{!forgotSent ? (
							<Button onClick={handleSendReset} disabled={forgotLoading}>
								Send Code
							</Button>
						) : !codeVerified ? (
							<Button onClick={handleVerifyReset} disabled={forgotLoading}>
								Verify Code
							</Button>
						) : (
							<Button onClick={handleApplyPassword} disabled={forgotLoading}>
								Update Password
							</Button>
						)}
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
