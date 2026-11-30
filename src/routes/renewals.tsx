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
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "#/components/ui/table";
import {
	adminKeys,
	useAdminDrivers,
	useAdminRenewals,
} from "#/lib/admin-store";
import { getSignedDocUrl, supabase } from "#/lib/supabase";

export const Route = createFileRoute("/renewals")({
	component: RenewalsPage,
});

const toSnake = (s: string) =>
	s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);

const DOC_URL_BY_EXPIRE: Record<string, string> = {
	licence_expire: "licence_front_url",
	endorsement_expire: "endorsement_doc_url",
	cof_expire: "cof_doc_url",
	insurance_expire: "insurance_doc_url",
	vehicle_rego_expire: "vehicle_rego_doc_url",
};

function RenewalsPage() {
	const queryClient = useQueryClient();
	const renewalsQuery = useAdminRenewals();
	const driversQuery = useAdminDrivers();
	const renewals = renewalsQuery.data || [];
	const drivers = driversQuery.data || [];
	const isLoading = renewalsQuery.isLoading || driversQuery.isLoading;
	const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);

	const driverById = React.useMemo(
		() => Object.fromEntries(drivers.map((d) => [d.id, d])),
		[drivers],
	);

	const handlePreview = async (pathOrUrl: string) => {
		try {
			const url = await getSignedDocUrl(pathOrUrl);
			if (url) {
				setPreviewUrl(url);
				window.open(url, "_blank", "noopener,noreferrer");
			}
		} catch (err) {
			const msg =
				err instanceof Error ? err.message : "Could not load document";
			toast.error(
				msg.toLowerCase().includes("not found")
					? "Document file is no longer in storage."
					: msg,
			);
		}
	};

	const decisionMutation = useMutation({
		mutationFn: async (input: {
			req: Record<string, unknown>;
			approve: boolean;
		}) => {
			const { req, approve } = input;
			const { error } = await supabase
				.from("driver_renewal_requests")
				.update({
					status: approve ? "approved" : "rejected",
					reviewed_at: new Date().toISOString(),
				})
				.eq("id", req.id as string);
			if (error) throw error;
			if (approve && req.driver_id && req.document_type) {
				const col = toSnake(req.document_type as string);
				if (col === "vehicle_type" && req.new_vehicle_type) {
					const { error: e } = await supabase
						.from("drivers")
						.update({ vehicle_type: req.new_vehicle_type })
						.eq("id", req.driver_id as string);
					if (e) throw e;
				} else if (req.new_expiry_date) {
					const docCol = DOC_URL_BY_EXPIRE[col];
					const patch: Record<string, unknown> = {
						[col]: req.new_expiry_date,
					};
					if (docCol && req.new_doc_url) patch[docCol] = req.new_doc_url;
					const { error: e } = await supabase
						.from("drivers")
						.update(patch)
						.eq("id", req.driver_id as string);
					if (e) throw e;
				} else if (req.new_doc_url) {
					const { error: e } = await supabase
						.from("drivers")
						.update({ [col]: req.new_doc_url })
						.eq("id", req.driver_id as string);
					if (e) throw e;
				}
			}
			return input;
		},
		onSuccess: ({ approve }) => {
			toast.success(`Renewal ${approve ? "approved" : "rejected"}`);
			queryClient.invalidateQueries({ queryKey: adminKeys.renewals() });
			queryClient.invalidateQueries({ queryKey: adminKeys.drivers() });
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Failed to update renewal",
			),
	});
	const handleDecision = (req: Record<string, unknown>, approve: boolean) =>
		decisionMutation.mutate({ req, approve });

	return (
		<AdminShell title="Document Renewals">
			<Card>
				<CardHeader>
					<CardTitle>Renewal Queue ({renewals.length})</CardTitle>
					<CardDescription>
						Review updated driver licences, CoFs, TSLs, insurance, and vehicle
						tier changes
					</CardDescription>
				</CardHeader>
				<CardContent className="grid gap-4">
					{previewUrl ? (
						<div className="text-xs text-muted-foreground">
							Last opened document:{" "}
							<a
								href={previewUrl}
								target="_blank"
								rel="noreferrer"
								className="underline"
							>
								Open again
							</a>
						</div>
					) : null}
					{renewalsQuery.isError ? (
						<QueryErrorAlert
							title="Could not load renewals"
							error={renewalsQuery.error}
							onRetry={() => renewalsQuery.refetch()}
						/>
					) : isLoading ? (
						<TableSkeleton />
					) : renewals.length === 0 ? (
						<div className="py-12 text-center text-sm text-muted-foreground">
							No document renewals in queue.
						</div>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Driver</TableHead>
									<TableHead>Document / Field</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Submitted</TableHead>
									<TableHead className="text-right">Actions</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{renewals.map((r) => {
									const drv = driverById[r.driver_id];
									return (
										<TableRow key={r.id}>
											<TableCell className="font-medium">
												{drv?.full_name || r.driver_id}
											</TableCell>
											<TableCell>
												<div>
													{r.document_label || r.document_type || "document"}
												</div>
												{r.new_expiry_date ? (
													<div className="text-xs text-muted-foreground">
														New expiry: {r.new_expiry_date}
													</div>
												) : null}
											</TableCell>
											<TableCell>
												<Badge
													variant={
														r.status === "pending" ? "secondary" : "outline"
													}
												>
													{r.status}
												</Badge>
											</TableCell>
											<TableCell className="text-xs text-muted-foreground">
												{r.requested_at
													? new Date(r.requested_at).toLocaleDateString("en-NZ")
													: "—"}
											</TableCell>
											<TableCell className="text-right">
												<div className="flex justify-end gap-2">
													{r.new_doc_url ? (
														<Button
															size="sm"
															variant="outline"
															onClick={() => handlePreview(r.new_doc_url)}
														>
															View Doc
														</Button>
													) : null}
													{r.status === "pending" ? (
														<>
															<Button
																size="sm"
																onClick={() => handleDecision(r, true)}
															>
																Approve
															</Button>
															<Button
																size="sm"
																variant="destructive"
																onClick={() => handleDecision(r, false)}
															>
																Reject
															</Button>
														</>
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
		</AdminShell>
	);
}
