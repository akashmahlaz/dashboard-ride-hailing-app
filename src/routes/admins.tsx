import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Switch } from "#/components/ui/switch";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "#/components/ui/table";
import { adminKeys } from "#/lib/admin-store";
import {
	type AdminRecord,
	createAdmin,
	listAdmins,
	updateAdminEmail,
} from "#/lib/supabase";

export const Route = createFileRoute("/admins")({
	component: AdminsPage,
});

function AdminsPage() {
	const queryClient = useQueryClient();
	const adminsQuery = useQuery({
		queryKey: adminKeys.adminsList(),
		queryFn: listAdmins,
		staleTime: 10_000,
	});
	const [name, setName] = React.useState("");
	const [email, setEmail] = React.useState("");
	const [isManager, setIsManager] = React.useState(false);

	const [editingAdmin, setEditingAdmin] = React.useState<AdminRecord | null>(
		null,
	);
	const [newEmail, setNewEmail] = React.useState("");

	const createAdminMutation = useMutation({
		mutationFn: (input: { name: string; email: string; isManager: boolean }) =>
			createAdmin(input.name, input.email, input.isManager),
		onSuccess: () => {
			toast.success("Admin created (password setup email sent)");
			setName("");
			setEmail("");
			setIsManager(false);
			queryClient.invalidateQueries({ queryKey: adminKeys.adminsList() });
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Failed to create admin",
			),
	});

	const updateEmailMutation = useMutation({
		mutationFn: (input: { id: string; email: string }) =>
			updateAdminEmail(input.id, input.email),
		onSuccess: () => {
			toast.success("Admin email updated");
			setEditingAdmin(null);
			queryClient.invalidateQueries({ queryKey: adminKeys.adminsList() });
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Failed to update email",
			),
	});

	const handleCreate = (e: React.FormEvent) => {
		e.preventDefault();
		createAdminMutation.mutate({ name, email, isManager });
	};

	const handleUpdateEmail = () => {
		if (!editingAdmin) return;
		updateEmailMutation.mutate({ id: editingAdmin.id, email: newEmail });
	};

	return (
		<AdminShell title="Admin Access">
			<div className="grid grid-cols-1 gap-4 @4xl/main:grid-cols-3">
				<Card className="@4xl/main:col-span-2">
					<CardHeader>
						<CardTitle>
							Administrators ({adminsQuery.data?.length || 0})
						</CardTitle>
						<CardDescription>
							Accounts with access to the SafeRide Admin Console
						</CardDescription>
					</CardHeader>
					<CardContent>
						{adminsQuery.isError ? (
							<QueryErrorAlert
								title="Could not load administrators"
								error={adminsQuery.error}
								onRetry={() => adminsQuery.refetch()}
							/>
						) : adminsQuery.isLoading ? (
							<TableSkeleton rows={4} />
						) : (adminsQuery.data || []).length === 0 ? (
							<div className="py-12 text-center text-sm text-muted-foreground">
								No administrator accounts found.
							</div>
						) : (
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>Name</TableHead>
										<TableHead>Email</TableHead>
										<TableHead>Role</TableHead>
										<TableHead className="text-right">Action</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{(adminsQuery.data || []).map((a) => (
										<TableRow key={a.id}>
											<TableCell className="font-medium">{a.name}</TableCell>
											<TableCell>{a.email || "—"}</TableCell>
											<TableCell>
												<Badge variant={a.isManager ? "default" : "outline"}>
													{a.isManager ? "Team Manager" : "Admin"}
												</Badge>
											</TableCell>
											<TableCell className="text-right">
												<Button
													size="sm"
													variant="outline"
													onClick={() => {
														setEditingAdmin(a);
														setNewEmail(a.email || "");
													}}
												>
													Edit Email
												</Button>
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
						<CardTitle>Add Admin</CardTitle>
						<CardDescription>
							Create a new operator login (sends password setup email)
						</CardDescription>
					</CardHeader>
					<CardContent>
						<form onSubmit={handleCreate} className="grid gap-3">
							<div className="grid gap-1.5">
								<Label>Full Name</Label>
								<Input
									value={name}
									onChange={(e) => setName(e.target.value)}
									required
								/>
							</div>
							<div className="grid gap-1.5">
								<Label>Email</Label>
								<Input
									type="email"
									value={email}
									onChange={(e) => setEmail(e.target.value)}
									required
								/>
							</div>
							<div className="flex items-center justify-between py-1">
								<Label htmlFor="is-manager">Team Manager</Label>
								<Switch
									id="is-manager"
									checked={isManager}
									onCheckedChange={setIsManager}
								/>
							</div>
							<Button type="submit" disabled={createAdminMutation.isPending}>
								{createAdminMutation.isPending ? "Creating..." : "Create Admin"}
							</Button>
						</form>
					</CardContent>
				</Card>
			</div>

			<Dialog
				open={!!editingAdmin}
				onOpenChange={(o) => !o && setEditingAdmin(null)}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Update Admin Email — {editingAdmin?.name}</DialogTitle>
						<DialogDescription>
							Team Managers can update an administrator's sign-in email.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2 py-2">
						<Label>New Email</Label>
						<Input
							type="email"
							value={newEmail}
							onChange={(e) => setNewEmail(e.target.value)}
						/>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setEditingAdmin(null)}>
							Cancel
						</Button>
						<Button
							onClick={handleUpdateEmail}
							disabled={updateEmailMutation.isPending}
						>
							{updateEmailMutation.isPending ? "Saving..." : "Save Email"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</AdminShell>
	);
}
