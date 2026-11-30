import * as React from "react";

export type Theme = "light" | "dark" | "system";

interface ThemeContextValue {
	theme: Theme;
	setTheme: (theme: Theme) => void;
}

const ThemeContext = React.createContext<ThemeContextValue>({
	theme: "light",
	setTheme: () => {},
});

const STORAGE_KEY = "saferide-admin-theme";

function applyTheme(theme: Theme) {
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	const resolved =
		theme === "system"
			? window.matchMedia("(prefers-color-scheme: dark)").matches
				? "dark"
				: "light"
			: theme;
	root.classList.toggle("dark", resolved === "dark");
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
	const [theme, setThemeState] = React.useState<Theme>("light");

	React.useEffect(() => {
		const saved = localStorage.getItem(STORAGE_KEY) as Theme | null;
		const initial: Theme =
			saved === "light" || saved === "dark" || saved === "system"
				? saved
				: "light";
		setThemeState(initial);
		applyTheme(initial);

		const media = window.matchMedia("(prefers-color-scheme: dark)");
		const onChange = () => {
			const current = (localStorage.getItem(STORAGE_KEY) as Theme) || "system";
			if (current === "system") applyTheme("system");
		};
		media.addEventListener("change", onChange);
		return () => media.removeEventListener("change", onChange);
	}, []);

	const setTheme = React.useCallback((next: Theme) => {
		setThemeState(next);
		if (typeof localStorage !== "undefined") {
			localStorage.setItem(STORAGE_KEY, next);
		}
		applyTheme(next);
	}, []);

	return (
		<ThemeContext.Provider value={{ theme, setTheme }}>
			{children}
		</ThemeContext.Provider>
	);
}

export function useTheme() {
	return React.useContext(ThemeContext);
}
