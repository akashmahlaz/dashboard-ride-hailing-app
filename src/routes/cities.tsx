import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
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
import { Textarea } from "#/components/ui/textarea";
import { adminKeys, useAdminCities } from "#/lib/admin-store";
import { supabase } from "#/lib/supabase";

export const Route = createFileRoute("/cities")({
	component: CitiesPage,
});

interface BoundaryPoint {
	id: string;
	latitude: number;
	longitude: number;
}

function normalizePoints(raw: unknown): BoundaryPoint[] {
	if (!Array.isArray(raw)) return [];
	return raw.map((p: any, idx: number) => ({
		id: `pt-${idx}-${String(p?.latitude ?? p?.lat ?? 0)}-${String(p?.longitude ?? p?.lng ?? 0)}`,
		latitude: Number(p?.latitude ?? p?.lat ?? 0),
		longitude: Number(p?.longitude ?? p?.lng ?? 0),
	}));
}

function CitiesPage() {
	const queryClient = useQueryClient();
	const citiesQuery = useAdminCities();
	const cities = citiesQuery.data || [];
	const [editing, setEditing] = React.useState<Record<string, unknown> | null>(
		null,
	);
	const [points, setPoints] = React.useState<BoundaryPoint[]>([]);
	const [pointsJson, setPointsJson] = React.useState("");
	const [tab, setTab] = React.useState("points");

	const toggleCityMutation = useMutation({
		mutationFn: async (city: Record<string, unknown>) => {
			const { error } = await supabase
				.from("cities")
				.update({ active: !city.active })
				.eq("id", city.id as string);
			if (error) throw error;
		},
		onSuccess: (_d, city) => toast.success(`${city.name as string} updated`),
		onError: (err) =>
			toast.error(err instanceof Error ? err.message : "Failed to update city"),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: adminKeys.cities() }),
	});

	const saveBoundaryMutation = useMutation({
		mutationFn: async (input: {
			id: string;
			boundary_points: { latitude: number; longitude: number }[];
		}) => {
			const { error } = await supabase
				.from("cities")
				.update({ boundary_points: input.boundary_points })
				.eq("id", input.id);
			if (error) throw error;
		},
		onSuccess: () => {
			toast.success("Boundary points saved");
			setEditing(null);
			queryClient.invalidateQueries({ queryKey: adminKeys.cities() });
		},
		onError: (err) =>
			toast.error(
				err instanceof Error ? err.message : "Invalid boundary points",
			),
	});

	const handleToggle = (city: Record<string, unknown>) =>
		toggleCityMutation.mutate(city);

	const openEditor = (city: Record<string, unknown>) => {
		const pts = normalizePoints(city.boundary_points);
		setEditing(city);
		setPoints(pts);
		setPointsJson(JSON.stringify(pts, null, 2));
		setTab("points");
	};

	const handleSaveBoundary = async () => {
		if (!editing) return;
		try {
			const payload = (
				tab === "json" ? normalizePoints(JSON.parse(pointsJson)) : points
			).map(({ latitude, longitude }) => ({ latitude, longitude }));
			saveBoundaryMutation.mutate({
				id: editing.id as string,
				boundary_points: payload,
			});
		} catch (err) {
			toast.error(
				err instanceof Error ? err.message : "Invalid boundary points",
			);
		}
	};

	return (
		<AdminShell title="Cities & Boundaries">
			<Card>
				<CardHeader>
					<CardTitle>Service Cities ({cities.length})</CardTitle>
					<CardDescription>
						Toggle active dispatch zones and edit boundary polygons
					</CardDescription>
				</CardHeader>
				<CardContent>
					{citiesQuery.isError ? (
						<QueryErrorAlert
							title="Could not load cities"
							error={citiesQuery.error}
							onRetry={() => citiesQuery.refetch()}
						/>
					) : citiesQuery.isLoading ? (
						<TableSkeleton />
					) : cities.length === 0 ? (
						<div className="py-12 text-center text-sm text-muted-foreground">
							No service cities configured.
						</div>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>City</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Boundary Vertices</TableHead>
									<TableHead className="text-right">Actions</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{cities.map((c) => (
									<TableRow key={c.id}>
										<TableCell className="font-medium">{c.name}</TableCell>
										<TableCell>
											<Badge variant={c.active ? "default" : "secondary"}>
												{c.active ? "Active" : "Paused"}
											</Badge>
										</TableCell>
										<TableCell className="text-xs text-muted-foreground">
											{Array.isArray(c.boundary_points)
												? `${c.boundary_points.length} points`
												: "None"}
										</TableCell>
										<TableCell className="text-right">
											<div className="flex items-center justify-end gap-3">
												<Switch
													checked={!!c.active}
													onCheckedChange={() => handleToggle(c)}
												/>
												<Button
													size="sm"
													variant="outline"
													onClick={() => openEditor(c)}
												>
													Edit Boundary
												</Button>
											</div>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}
				</CardContent>
			</Card>

			<Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
				<DialogContent className="sm:max-w-xl">
					<DialogHeader>
						<DialogTitle>{editing?.name as string} Boundary Points</DialogTitle>
						<DialogDescription>
							Edit polygon latitude/longitude vertices or paste JSON
						</DialogDescription>
					</DialogHeader>
					<Tabs
						value={tab}
						onValueChange={(next) => {
							if (next === "json") {
								setPointsJson(JSON.stringify(points, null, 2));
							} else {
								try {
									setPoints(normalizePoints(JSON.parse(pointsJson)));
								} catch {
									// keep current points if json invalid
								}
							}
							setTab(next);
						}}
					>
						<TabsList>
							<TabsTrigger value="points">
								Vertices ({points.length})
							</TabsTrigger>
							<TabsTrigger value="json">Raw JSON</TabsTrigger>
						</TabsList>
						<TabsContent value="points" className="grid gap-3 pt-2">
							<div className="max-h-64 overflow-y-auto rounded-md border">
								<Table>
									<TableHeader>
										<TableRow>
											<TableHead>#</TableHead>
											<TableHead>Latitude</TableHead>
											<TableHead>Longitude</TableHead>
											<TableHead className="text-right">Remove</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody>
										{points.map((pt, idx) => (
											<TableRow key={pt.id}>
												<TableCell className="text-xs text-muted-foreground">
													{idx + 1}
												</TableCell>
												<TableCell>
													<Input
														type="number"
														step="0.0001"
														className="h-8 text-xs tabular-nums"
														value={pt.latitude}
														onChange={(e) => {
															const val =
																Number.parseFloat(e.target.value) || 0;
															setPoints((prev) =>
																prev.map((item, i) =>
																	i === idx ? { ...item, latitude: val } : item,
																),
															);
														}}
													/>
												</TableCell>
												<TableCell>
													<Input
														type="number"
														step="0.0001"
														className="h-8 text-xs tabular-nums"
														value={pt.longitude}
														onChange={(e) => {
															const val =
																Number.parseFloat(e.target.value) || 0;
															setPoints((prev) =>
																prev.map((item, i) =>
																	i === idx
																		? { ...item, longitude: val }
																		: item,
																),
															);
														}}
													/>
												</TableCell>
												<TableCell className="text-right">
													<Button
														size="icon"
														variant="ghost"
														onClick={() =>
															setPoints((prev) =>
																prev.filter((_, i) => i !== idx),
															)
														}
													>
														<Trash2 className="size-3.5" />
													</Button>
												</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</div>
							<Button
								size="sm"
								variant="outline"
								className="w-fit"
								onClick={() =>
									setPoints((prev) => [
										...prev,
										{
											id: `pt-new-${Date.now()}-${prev.length}`,
											latitude: -41.2865,
											longitude: 174.7762,
										},
									])
								}
							>
								<Plus className="mr-1.5 size-3.5" />
								Add Vertex
							</Button>
						</TabsContent>
						<TabsContent value="json" className="pt-2">
							<Textarea
								className="min-h-56 font-mono text-xs"
								value={pointsJson}
								onChange={(e) => setPointsJson(e.target.value)}
							/>
						</TabsContent>
					</Tabs>
					<DialogFooter>
						<Button variant="outline" onClick={() => setEditing(null)}>
							Cancel
						</Button>
						<Button
							onClick={handleSaveBoundary}
							disabled={saveBoundaryMutation.isPending}
						>
							{saveBoundaryMutation.isPending ? "Saving..." : "Save Boundary"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</AdminShell>
	);
}
