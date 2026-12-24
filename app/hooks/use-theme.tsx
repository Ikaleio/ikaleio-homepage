import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { blend } from "~/lib/blend";

export type Theme = "system" | "light" | "dark";

// Matches --chatcn-bg in app.css.
export const themeColors = {
  light: "#f4ede1",
  dark: "#132548",
};

const SYSTEM_DARK = "(prefers-color-scheme: dark)";

function applyTheme(theme: Theme) {
  const isDark = theme === "system" ? matchMedia(SYSTEM_DARK).matches : theme === "dark";
  document.documentElement.classList.toggle("dark", isDark);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", themeColors[isDark ? "dark" : "light"]);
}

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("system");

  useEffect(() => {
    const stored = localStorage.getItem("theme");
    const initial = stored === "light" || stored === "dark" ? stored : "system";
    setThemeState(initial);
    applyTheme(initial);
  }, []);

  useEffect(() => {
    if (theme !== "system") return;
    const query = matchMedia(SYSTEM_DARK);
    const follow = () => blend(() => applyTheme("system"));
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    if (next === "system") localStorage.removeItem("theme");
    else localStorage.setItem("theme", next);
    blend(() => {
      setThemeState(next);
      applyTheme(next);
    });
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
