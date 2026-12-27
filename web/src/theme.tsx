import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Key } from "./i18n";

export type ThemePresetId = "teal" | "nordic" | "stone" | "forest" | "violet" | "graphite";
export type ThemeMode = "system" | "light" | "dark";
export type ResolvedMode = "light" | "dark";

export interface ThemeSwatch {
  canvas: string;
  surface: string;
  subtle: string;
  border: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
  ok: string;
}

export interface ThemePresetMeta {
  id: ThemePresetId;
  nameKey: Key;
  shortKey: Key;
  descKey: Key;
  preview: Record<ResolvedMode, ThemeSwatch>;
}

export const THEME_PRESETS: readonly ThemePresetMeta[] = [
  {
    id: "teal",
    nameKey: "theme.preset.teal.name",
    shortKey: "theme.preset.teal.short",
    descKey: "theme.preset.teal.desc",
    preview: {
      light: {
        canvas: "#f4f6f8",
        surface: "#ffffff",
        subtle: "#edf1f4",
        border: "#dce3ea",
        ink: "#111820",
        muted: "#728194",
        accent: "#0e7c7b",
        accentSoft: "#e6f6f5",
        ok: "#15803d",
      },
      dark: {
        canvas: "#0c1116",
        surface: "#131a22",
        subtle: "#1a232e",
        border: "#222e3b",
        ink: "#edf2f7",
        muted: "#697c91",
        accent: "#2dd4bf",
        accentSoft: "#102b2c",
        ok: "#34d399",
      },
    },
  },
  {
    id: "nordic",
    nameKey: "theme.preset.nordic.name",
    shortKey: "theme.preset.nordic.short",
    descKey: "theme.preset.nordic.desc",
    preview: {
      light: {
        canvas: "#f1f5fb",
        surface: "#ffffff",
        subtle: "#e7eef8",
        border: "#d4dfee",
        ink: "#0f172a",
        muted: "#62748e",
        accent: "#2563eb",
        accentSoft: "#e8f0fe",
        ok: "#15803d",
      },
      dark: {
        canvas: "#0d131f",
        surface: "#141d2e",
        subtle: "#1c283d",
        border: "#25344d",
        ink: "#ebf1f8",
        muted: "#7589a6",
        accent: "#60a5fa",
        accentSoft: "#152947",
        ok: "#34d399",
      },
    },
  },
  {
    id: "stone",
    nameKey: "theme.preset.stone.name",
    shortKey: "theme.preset.stone.short",
    descKey: "theme.preset.stone.desc",
    preview: {
      light: {
        canvas: "#f5f2ec",
        surface: "#fcfbf8",
        subtle: "#ece7dd",
        border: "#dfd8ca",
        ink: "#1c1917",
        muted: "#736b62",
        accent: "#9a4e1c",
        accentSoft: "#f8ece3",
        ok: "#2f6f3e",
      },
      dark: {
        canvas: "#141210",
        surface: "#1d1a17",
        subtle: "#27231e",
        border: "#322c26",
        ink: "#f2ede6",
        muted: "#8a8073",
        accent: "#e59a54",
        accentSoft: "#302114",
        ok: "#4ade80",
      },
    },
  },
  {
    id: "forest",
    nameKey: "theme.preset.forest.name",
    shortKey: "theme.preset.forest.short",
    descKey: "theme.preset.forest.desc",
    preview: {
      light: {
        canvas: "#f1f5f2",
        surface: "#fafcfa",
        subtle: "#e6eee8",
        border: "#d3dfd6",
        ink: "#111c16",
        muted: "#63776a",
        accent: "#166534",
        accentSoft: "#e4f4ea",
        ok: "#15803d",
      },
      dark: {
        canvas: "#0d1410",
        surface: "#141f19",
        subtle: "#1c2b23",
        border: "#24382d",
        ink: "#eaf3ed",
        muted: "#738d7e",
        accent: "#4ade80",
        accentSoft: "#112e1d",
        ok: "#34d399",
      },
    },
  },
  {
    id: "violet",
    nameKey: "theme.preset.violet.name",
    shortKey: "theme.preset.violet.short",
    descKey: "theme.preset.violet.desc",
    preview: {
      light: {
        canvas: "#f4f3f9",
        surface: "#ffffff",
        subtle: "#ece9f5",
        border: "#ddd8ec",
        ink: "#171424",
        muted: "#6e6887",
        accent: "#6d28d9",
        accentSoft: "#f0e9fe",
        ok: "#15803d",
      },
      dark: {
        canvas: "#110f1a",
        surface: "#191626",
        subtle: "#231f34",
        border: "#2e2944",
        ink: "#f0eef8",
        muted: "#827b9e",
        accent: "#a78bfa",
        accentSoft: "#251c42",
        ok: "#34d399",
      },
    },
  },
  {
    id: "graphite",
    nameKey: "theme.preset.graphite.name",
    shortKey: "theme.preset.graphite.short",
    descKey: "theme.preset.graphite.desc",
    preview: {
      light: {
        canvas: "#f4f4f5",
        surface: "#ffffff",
        subtle: "#ececef",
        border: "#e0e0e4",
        ink: "#111113",
        muted: "#6e6e7a",
        accent: "#18181b",
        accentSoft: "#e8e8ec",
        ok: "#15803d",
      },
      dark: {
        canvas: "#0c0c0e",
        surface: "#151518",
        subtle: "#1f1f24",
        border: "#292930",
        ink: "#f4f4f6",
        muted: "#7e7e8c",
        accent: "#e4e4e7",
        accentSoft: "#27272e",
        ok: "#34d399",
      },
    },
  },
];

const PRESET_IDS = new Set<string>(THEME_PRESETS.map((p) => p.id));
const PRESET_KEY = "sbh-theme-preset";
const MODE_KEY = "sbh-theme-mode";
const LEGACY_KEY = "sbh-theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function isPresetId(value: string | null): value is ThemePresetId {
  return value !== null && PRESET_IDS.has(value);
}

function isThemeMode(value: string | null): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

function readPreset(): ThemePresetId {
  try {
    const saved = localStorage.getItem(PRESET_KEY);
    if (isPresetId(saved)) return saved;
  } catch {
    /* storage unavailable */
  }
  return "teal";
}

function readMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    if (isThemeMode(saved)) return saved;
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy === "light" || legacy === "dark") return legacy;
  } catch {
    /* storage unavailable */
  }
  return "system";
}

function readSystemDark(): boolean {
  try {
    return window.matchMedia(DARK_QUERY).matches;
  } catch {
    return false;
  }
}

export interface ThemeContextValue {
  preset: ThemePresetId;
  presetMeta: ThemePresetMeta;
  mode: ThemeMode;
  resolvedMode: ResolvedMode;
  systemDark: boolean;
  setPreset: (preset: ThemePresetId) => void;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preset, setPresetState] = useState<ThemePresetId>(readPreset);
  const [mode, setModeState] = useState<ThemeMode>(readMode);
  const [systemDark, setSystemDark] = useState<boolean>(readSystemDark);

  useEffect(() => {
    const mql = window.matchMedia(DARK_QUERY);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === PRESET_KEY) {
        setPresetState(isPresetId(e.newValue) ? e.newValue : "teal");
      } else if (e.key === MODE_KEY) {
        setModeState(isThemeMode(e.newValue) ? e.newValue : readMode());
      } else if (e.key === null) {
        setPresetState(readPreset());
        setModeState(readMode());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const presetMeta = useMemo(
    () => THEME_PRESETS.find((p) => p.id === preset) ?? THEME_PRESETS[0],
    [preset],
  );
  const resolvedMode: ResolvedMode = mode === "system" ? (systemDark ? "dark" : "light") : mode;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = preset;
    root.classList.toggle("dark", resolvedMode === "dark");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", presetMeta.preview[resolvedMode].canvas);
  }, [preset, resolvedMode, presetMeta]);

  const setPreset = useCallback((next: ThemePresetId) => {
    setPresetState(next);
    try {
      localStorage.setItem(PRESET_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ preset, presetMeta, mode, resolvedMode, systemDark, setPreset, setMode }),
    [preset, presetMeta, mode, resolvedMode, systemDark, setPreset, setMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
