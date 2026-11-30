import { AlertCircle, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert";
import { Button } from "#/components/ui/button";

interface QueryErrorAlertProps {
	title?: string;
	error: unknown;
	onRetry?: () => void;
}

export function QueryErrorAlert({
	title = "Could not load data",
	error,
	onRetry,
}: QueryErrorAlertProps) {
	const message =
		error instanceof Error ? error.message : "An unexpected error occurred.";
	return (
		<Alert variant="destructive">
			<AlertCircle className="size-4" />
			<AlertTitle>{title}</AlertTitle>
			<AlertDescription className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
				<span>{message}</span>
				{onRetry ? (
					<Button variant="outline" size="sm" onClick={onRetry}>
						<RefreshCw className="mr-1.5 size-3.5" />
						Retry
					</Button>
				) : null}
			</AlertDescription>
		</Alert>
	);
}
