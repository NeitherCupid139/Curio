// [INPUT]: 无外部依赖（纯主题色板与预设常量表）
// [OUTPUT]: 导出 ColorSchemeMode、ThemeId、ThemePalette、ThemePreset、CURIO_THEMES（10 套双模式配色主题）、getThemePreset 与 themeToJSON
// [POS]: curio/ 的多主题色板真相源，供 theme.ts、store.ts、CurioApp 与 SettingsDialog 共享，结构与根 theme.yaml 角色名严格对齐。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export type ColorSchemeMode = "system" | "light" | "dark";

export type ThemeId =
  | "neutral"
  | "petal"
  | "mist"
  | "meadow"
  | "dusk"
  | "tide"
  | "apricot"
  | "aurora"
  | "dune"
  | "cloud";

export interface ThemePalette {
  background: string;
  foreground: string;
  card: string;
  "card-foreground": string;
  popover: string;
  "popover-foreground": string;
  primary: string;
  "primary-foreground": string;
  secondary: string;
  "secondary-foreground": string;
  muted: string;
  "muted-foreground": string;
  accent: string;
  "accent-foreground": string;
  destructive: string;
  "destructive-foreground": string;
  info: string;
  "info-foreground": string;
  success: string;
  "success-foreground": string;
  warning: string;
  "warning-foreground": string;
  border: string;
  input: string;
  ring: string;
  sidebar: string;
  "sidebar-foreground": string;
  "sidebar-primary": string;
  "sidebar-primary-foreground": string;
  "sidebar-accent": string;
  "sidebar-accent-foreground": string;
  "sidebar-border": string;
  "sidebar-ring": string;
  accentFill: string;
  accentHover: string;
  accentPressed: string;
  accentText: string;
  selection: string;
  focus: string;
  text3: string;
  text4: string;
  borderLight: string;
}

export interface ThemePreview {
  frameGradient: string;
  surface: string;
  ink: string;
  chipBg: string;
  chipText: string;
  accent: string;
  ring: string;
  dots: string[];
}

export interface ThemePreset {
  id: ThemeId;
  name: string;
  light: ThemePalette;
  dark: ThemePalette;
  previewLight: ThemePreview;
  previewDark: ThemePreview;
}

const SHARED_LIGHT_STATUS = {
  destructive: "#ef4444",
  "destructive-foreground": "#b91c1c",
  success: "#10b981",
  "success-foreground": "#047857",
  warning: "#f59e0b",
  "warning-foreground": "#b45309",
};

const SHARED_DARK_STATUS = {
  destructive: "#f15757",
  "destructive-foreground": "#f87171",
  success: "#10b981",
  "success-foreground": "#34d399",
  warning: "#f59e0b",
  "warning-foreground": "#fbbf24",
};

function makeLightPalette(opts: {
  bg: string;
  sidebar: string;
  card: string;
  popover: string;
  fg: string;
  mutedFg: string;
  primary: string;
  primaryFg: string;
  accent: string;
  accentFg: string;
  hoverTint: string;
  borderTint: string;
  inputTint: string;
  ring: string;
  focus: string;
  selection: string;
  text3: string;
  text4: string;
  borderLight: string;
}): ThemePalette {
  return {
    background: opts.bg,
    foreground: opts.fg,
    card: opts.card,
    "card-foreground": opts.fg,
    popover: opts.popover,
    "popover-foreground": opts.fg,
    primary: opts.primary,
    "primary-foreground": opts.primaryFg,
    secondary: opts.hoverTint,
    "secondary-foreground": opts.fg,
    muted: opts.hoverTint,
    "muted-foreground": opts.mutedFg,
    accent: opts.hoverTint,
    "accent-foreground": opts.fg,
    ...SHARED_LIGHT_STATUS,
    info: opts.accent,
    "info-foreground": opts.accentFg,
    border: opts.borderTint,
    input: opts.inputTint,
    ring: opts.ring,
    sidebar: opts.sidebar,
    "sidebar-foreground": opts.mutedFg,
    "sidebar-primary": opts.primary,
    "sidebar-primary-foreground": opts.primaryFg,
    "sidebar-accent": opts.hoverTint,
    "sidebar-accent-foreground": opts.fg,
    "sidebar-border": opts.borderLight,
    "sidebar-ring": opts.ring,
    accentFill: opts.primary,
    accentHover: opts.primary,
    accentPressed: opts.accentFg,
    accentText: opts.primaryFg,
    selection: opts.selection,
    focus: opts.focus,
    text3: opts.text3,
    text4: opts.text4,
    borderLight: opts.borderLight,
  };
}

function makeDarkPalette(opts: {
  bg: string;
  sidebar: string;
  card: string;
  popover: string;
  fg: string;
  mutedFg: string;
  primary: string;
  primaryFg: string;
  accent: string;
  accentFg: string;
  hoverTint: string;
  borderTint: string;
  inputTint: string;
  ring: string;
  focus: string;
  selection: string;
  text3: string;
  text4: string;
  borderLight: string;
}): ThemePalette {
  return {
    background: opts.bg,
    foreground: opts.fg,
    card: opts.card,
    "card-foreground": opts.fg,
    popover: opts.popover,
    "popover-foreground": opts.fg,
    primary: opts.primary,
    "primary-foreground": opts.primaryFg,
    secondary: opts.hoverTint,
    "secondary-foreground": opts.fg,
    muted: opts.hoverTint,
    "muted-foreground": opts.mutedFg,
    accent: opts.hoverTint,
    "accent-foreground": opts.fg,
    ...SHARED_DARK_STATUS,
    info: opts.accent,
    "info-foreground": opts.accentFg,
    border: opts.borderTint,
    input: opts.inputTint,
    ring: opts.ring,
    sidebar: opts.sidebar,
    "sidebar-foreground": opts.mutedFg,
    "sidebar-primary": opts.primary,
    "sidebar-primary-foreground": opts.primaryFg,
    "sidebar-accent": opts.hoverTint,
    "sidebar-accent-foreground": opts.fg,
    "sidebar-border": opts.borderLight,
    "sidebar-ring": opts.ring,
    accentFill: opts.primary,
    accentHover: opts.primary,
    accentPressed: opts.accentFg,
    accentText: opts.primaryFg,
    selection: opts.selection,
    focus: opts.focus,
    text3: opts.text3,
    text4: opts.text4,
    borderLight: opts.borderLight,
  };
}

export const CURIO_THEMES: ThemePreset[] = [
  {
    id: "neutral",
    name: "默认",
    light: makeLightPalette({
      bg: "#ffffff",
      sidebar: "#fafafa",
      card: "#ffffff",
      popover: "#ffffff",
      fg: "#262626",
      mutedFg: "#686868",
      primary: "#262626",
      primaryFg: "#fafafa",
      accent: "#3b82f6",
      accentFg: "#1d4ed8",
      hoverTint: "#0000000a",
      borderTint: "#00000014",
      inputTint: "#0000001a",
      ring: "#a3a3a3",
      focus: "#a3a3a38c",
      selection: "#26262626",
      text3: "#9ca3af",
      text4: "#c7c7c7",
      borderLight: "#0000000d",
    }),
    dark: makeDarkPalette({
      bg: "#141414",
      sidebar: "#111111",
      card: "#191919",
      popover: "#1d1d1d",
      fg: "#f5f5f5",
      mutedFg: "#818181",
      primary: "#f5f5f5",
      primaryFg: "#262626",
      accent: "#3b82f6",
      accentFg: "#60a5fa",
      hoverTint: "#ffffff0a",
      borderTint: "#ffffff0f",
      inputTint: "#ffffff14",
      ring: "#737373",
      focus: "#7373738c",
      selection: "#ffffff26",
      text3: "#737373",
      text4: "#525252",
      borderLight: "#ffffff0a",
    }),
    previewLight: {
      frameGradient: "linear-gradient(135deg, #eceef2 0%, #f5f5f6 100%)",
      surface: "#ffffff",
      ink: "#262626",
      chipBg: "#eef0f4",
      chipText: "#262626",
      accent: "#262626",
      ring: "#525252",
      dots: ["#262626", "#ef4444", "#10b981", "#f59e0b", "#3b82f6", "#8b5cf6", "#0d9488", "#9ca3af"],
    },
    previewDark: {
      frameGradient: "linear-gradient(135deg, #27272a 0%, #1c1c1f 100%)",
      surface: "#141416",
      ink: "#f4f4f5",
      chipBg: "#2e2e33",
      chipText: "#e4e4e7",
      accent: "#e4e4e7",
      ring: "#a1a1aa",
      dots: ["#e4e4e7", "#f15757", "#34d399", "#fbbf24", "#60a5fa", "#a78bfa", "#2dd4bf", "#71717a"],
    },
  },
  {
    id: "petal",
    name: "花瓣",
    light: makeLightPalette({
      bg: "#fffbfd",
      sidebar: "#f9f1f5",
      card: "#fffdfe",
      popover: "#fffdfe",
      fg: "#36202b",
      mutedFg: "#7e5e6d",
      primary: "#b54572",
      primaryFg: "#fff8fb",
      accent: "#c44d7e",
      accentFg: "#9d325e",
      hoverTint: "#b5457210",
      borderTint: "#8f3f601a",
      inputTint: "#8f3f6022",
      ring: "#c47193",
      focus: "#c44d7e66",
      selection: "#c44d7e2b",
      text3: "#a48695",
      text4: "#cfb8c3",
      borderLight: "#8f3f6012",
    }),
    dark: makeDarkPalette({
      bg: "#191317",
      sidebar: "#140f12",
      card: "#20181d",
      popover: "#241b21",
      fg: "#f7ebf1",
      mutedFg: "#a68a98",
      primary: "#e07aa3",
      primaryFg: "#24111a",
      accent: "#e07aa3",
      accentFg: "#f2a8c6",
      hoverTint: "#f2a8c612",
      borderTint: "#f2a8c618",
      inputTint: "#f2a8c622",
      ring: "#b86b8b",
      focus: "#e07aa366",
      selection: "#e07aa333",
      text3: "#826875",
      text4: "#5b4751",
      borderLight: "#f2a8c610",
    }),
    previewLight: {
      frameGradient: "linear-gradient(135deg, #f3d7f2 0%, #f9e4dc 100%)",
      surface: "#fffcfe",
      ink: "#36202b",
      chipBg: "#f5dce7",
      chipText: "#8f3159",
      accent: "#b54572",
      ring: "#b54572",
      dots: ["#3b2430", "#c23b66", "#8c7a36", "#b87a24", "#5c62b8", "#9c4da6", "#2f828a", "#9c8e95"],
    },
    previewDark: {
      frameGradient: "linear-gradient(135deg, #3c2233 0%, #2d1e26 100%)",
      surface: "#191317",
      ink: "#f7ebf1",
      chipBg: "#4a2a3f",
      chipText: "#f2a8c6",
      accent: "#e07aa3",
      ring: "#e07aa3",
      dots: ["#f2d8e5", "#ec6d96", "#c4b068", "#e0a24b", "#868de0", "#c57ed0", "#58b0b8", "#99818d"],
    },
  },
  {
    id: "mist",
    name: "薄雾",
    light: makeLightPalette({
      bg: "#fafcff",
      sidebar: "#f1f5fb",
      card: "#fcfdff",
      popover: "#ffffff",
      fg: "#1e293b",
      mutedFg: "#607089",
      primary: "#3b6ea5",
      primaryFg: "#f8fbff",
      accent: "#3b6ea5",
      accentFg: "#285382",
      hoverTint: "#3b6ea510",
      borderTint: "#2d4c731a",
      inputTint: "#2d4c7322",
      ring: "#7194bd",
      focus: "#3b6ea566",
      selection: "#3b6ea529",
      text3: "#8998ae",
      text4: "#bcc7d6",
      borderLight: "#2d4c7312",
    }),
    dark: makeDarkPalette({
      bg: "#11151b",
      sidebar: "#0d1116",
      card: "#161c24",
      popover: "#1b222c",
      fg: "#e8eff8",
      mutedFg: "#8a9bb3",
      primary: "#6ea3dc",
      primaryFg: "#0f1722",
      accent: "#6ea3dc",
      accentFg: "#9cc3ec",
      hoverTint: "#9cc3ec12",
      borderTint: "#9cc3ec18",
      inputTint: "#9cc3ec22",
      ring: "#557ba5",
      focus: "#6ea3dc66",
      selection: "#6ea3dc33",
      text3: "#6b7d94",
      text4: "#485668",
      borderLight: "#9cc3ec10",
    }),
    previewLight: {
      frameGradient: "linear-gradient(135deg, #dce8fb 0%, #eef2fa 100%)",
      surface: "#fcfdff",
      ink: "#1e293b",
      chipBg: "#dce8f8",
      chipText: "#285382",
      accent: "#3b6ea5",
      ring: "#3b6ea5",
      dots: ["#243447", "#b84f5c", "#4b7f78", "#9c853a", "#3264a8", "#6f59a8", "#2d7f8c", "#8f9cae"],
    },
    previewDark: {
      frameGradient: "linear-gradient(135deg, #1d2d42 0%, #17202e 100%)",
      surface: "#11151b",
      ink: "#e8eff8",
      chipBg: "#223954",
      chipText: "#9cc3ec",
      accent: "#6ea3dc",
      ring: "#6ea3dc",
      dots: ["#d4e4f7", "#e07784", "#6bb3a9", "#cdb361", "#689ee6", "#9d87d8", "#5ab3c2", "#7e8fa6"],
    },
  },
  {
    id: "meadow",
    name: "草地",
    light: makeLightPalette({
      bg: "#fcfff9",
      sidebar: "#f2f6ee",
      card: "#fdfefb",
      popover: "#fdfefb",
      fg: "#212e1d",
      mutedFg: "#5f7058",
      primary: "#3f742c",
      primaryFg: "#f7fcf4",
      accent: "#468032",
      accentFg: "#2f5d1f",
      hoverTint: "#3f742c10",
      borderTint: "#3459271a",
      inputTint: "#34592722",
      ring: "#739c64",
      focus: "#46803266",
      selection: "#46803229",
      text3: "#899982",
      text4: "#bcc7b7",
      borderLight: "#34592712",
    }),
    dark: makeDarkPalette({
      bg: "#121711",
      sidebar: "#0e120d",
      card: "#181f16",
      popover: "#1d251b",
      fg: "#e9f2e6",
      mutedFg: "#8fa288",
      primary: "#7cb865",
      primaryFg: "#111a0e",
      accent: "#7cb865",
      accentFg: "#a5d492",
      hoverTint: "#a5d49212",
      borderTint: "#a5d49218",
      inputTint: "#a5d49222",
      ring: "#608e4e",
      focus: "#7cb86566",
      selection: "#7cb86533",
      text3: "#6f8268",
      text4: "#4b5946",
      borderLight: "#a5d49210",
    }),
    previewLight: {
      frameGradient: "linear-gradient(135deg, #dff0d5 0%, #f4efd8 100%)",
      surface: "#fcfdf9",
      ink: "#212e1d",
      chipBg: "#dcecd2",
      chipText: "#2f5d1f",
      accent: "#3f742c",
      ring: "#3f742c",
      dots: ["#212e1d", "#c45628", "#4d7c2b", "#8a7c18", "#4268a8", "#8f5194", "#287e6b", "#929c8e"],
    },
    previewDark: {
      frameGradient: "linear-gradient(135deg, #21361c 0%, #1a2417 100%)",
      surface: "#121711",
      ink: "#e9f2e6",
      chipBg: "#274021",
      chipText: "#a5d492",
      accent: "#7cb865",
      ring: "#7cb865",
      dots: ["#d8ebd2", "#e88459", "#83bf5a", "#c7b64a", "#729ee3", "#b87bbd", "#54b8a2", "#83917e"],
    },
  },
  {
    id: "dusk",
    name: "黄昏",
    light: makeLightPalette({
      bg: "#fcfaff",
      sidebar: "#f4f0f8",
      card: "#fdfbff",
      popover: "#fdfbff",
      fg: "#2d2138",
      mutedFg: "#726282",
      primary: "#7b4fa3",
      primaryFg: "#fcf8ff",
      accent: "#8455b0",
      accentFg: "#5f3982",
      hoverTint: "#7b4fa310",
      borderTint: "#5a3c781a",
      inputTint: "#5a3c7822",
      ring: "#9d7bc0",
      focus: "#8455b066",
      selection: "#8455b029",
      text3: "#9889a8",
      text4: "#c8bdd3",
      borderLight: "#5a3c7812",
    }),
    dark: makeDarkPalette({
      bg: "#16121b",
      sidebar: "#120e16",
      card: "#1d1724",
      popover: "#221b2b",
      fg: "#f0e9f7",
      mutedFg: "#9c8aad",
      primary: "#b58ee0",
      primaryFg: "#1a1024",
      accent: "#b58ee0",
      accentFg: "#d1b7ee",
      hoverTint: "#d1b7ee12",
      borderTint: "#d1b7ee18",
      inputTint: "#d1b7ee22",
      ring: "#8c69b2",
      focus: "#b58ee066",
      selection: "#b58ee033",
      text3: "#7a698a",
      text4: "#544760",
      borderLight: "#d1b7ee10",
    }),
    previewLight: {
      frameGradient: "linear-gradient(135deg, #ebd7fa 0%, #f9e1d8 100%)",
      surface: "#fdfbff",
      ink: "#2d2138",
      chipBg: "#eadcf6",
      chipText: "#5f3982",
      accent: "#7b4fa3",
      ring: "#7b4fa3",
      dots: ["#2d2138", "#b83f6a", "#3f7b6e", "#b57a1c", "#4d67c4", "#8a42b8", "#2d8394", "#988ea3"],
    },
    previewDark: {
      frameGradient: "linear-gradient(135deg, #322142 0%, #24192e 100%)",
      surface: "#16121b",
      ink: "#f0e9f7",
      chipBg: "#3d2952",
      chipText: "#d1b7ee",
      accent: "#b58ee0",
      ring: "#b58ee0",
      dots: ["#e5d9f2", "#e36d97", "#6ab5a4", "#e0a546", "#8098ea", "#bc7be6", "#58b5c7", "#8c7f99"],
    },
  },
  {
    id: "tide",
    name: "潮汐",
    light: makeLightPalette({
      bg: "#f9fdff",
      sidebar: "#edf5f8",
      card: "#fbfeff",
      popover: "#fbfeff",
      fg: "#182e36",
      mutedFg: "#54727c",
      primary: "#2a7c8c",
      primaryFg: "#f5fdff",
      accent: "#2d8799",
      accentFg: "#1f5f6b",
      hoverTint: "#2a7c8c10",
      borderTint: "#225a661a",
      inputTint: "#225a6622",
      ring: "#63a3b0",
      focus: "#2d879966",
      selection: "#2d879929",
      text3: "#7e9aa3",
      text4: "#b6cad0",
      borderLight: "#225a6612",
    }),
    dark: makeDarkPalette({
      bg: "#10171a",
      sidebar: "#0c1215",
      card: "#151f23",
      popover: "#1a262b",
      fg: "#e4f2f6",
      mutedFg: "#82a2ad",
      primary: "#5cb8c9",
      primaryFg: "#0b1a1e",
      accent: "#5cb8c9",
      accentFg: "#93d3df",
      hoverTint: "#93d3df12",
      borderTint: "#93d3df18",
      inputTint: "#93d3df22",
      ring: "#478f9c",
      focus: "#5cb8c966",
      selection: "#5cb8c933",
      text3: "#64838d",
      text4: "#435961",
      borderLight: "#93d3df10",
    }),
    previewLight: {
      frameGradient: "linear-gradient(135deg, #cdecf4 0%, #e7f4f4 100%)",
      surface: "#fbfeff",
      ink: "#182e36",
      chipBg: "#d3edf3",
      chipText: "#1f5f6b",
      accent: "#2a7c8c",
      ring: "#2a7c8c",
      dots: ["#182e36", "#c45646", "#3d8559", "#9e8b2c", "#3b75ab", "#7e5ca6", "#2a7c8c", "#8ea0a6"],
    },
    previewDark: {
      frameGradient: "linear-gradient(135deg, #19343b 0%, #142429 100%)",
      surface: "#10171a",
      ink: "#e4f2f6",
      chipBg: "#1f424a",
      chipText: "#93d3df",
      accent: "#5cb8c9",
      ring: "#5cb8c9",
      dots: ["#d0ebf2", "#e38172", "#67ba87", "#ccb954", "#6da4db", "#ab89d1", "#5cb8c9", "#789199"],
    },
  },
  {
    id: "apricot",
    name: "杏子",
    light: makeLightPalette({
      bg: "#fffcf9",
      sidebar: "#f7f1ec",
      card: "#fffdfa",
      popover: "#fffdfa",
      fg: "#332218",
      mutedFg: "#7d6455",
      primary: "#ab5a28",
      primaryFg: "#fff9f5",
      accent: "#ba632c",
      accentFg: "#874319",
      hoverTint: "#ab5a2810",
      borderTint: "#7a44231a",
      inputTint: "#7a442322",
      ring: "#c9855a",
      focus: "#ba632c66",
      selection: "#ba632c29",
      text3: "#a38c7e",
      text4: "#cfc0b6",
      borderLight: "#7a442312",
    }),
    dark: makeDarkPalette({
      bg: "#191410",
      sidebar: "#14100d",
      card: "#201914",
      popover: "#261e18",
      fg: "#f5ece5",
      mutedFg: "#a68e7e",
      primary: "#e0925e",
      primaryFg: "#241309",
      accent: "#e0925e",
      accentFg: "#f0b992",
      hoverTint: "#f0b99212",
      borderTint: "#f0b99218",
      inputTint: "#f0b99222",
      ring: "#b57449",
      focus: "#e0925e66",
      selection: "#e0925e33",
      text3: "#826c5e",
      text4: "#59493f",
      borderLight: "#f0b99210",
    }),
    previewLight: {
      frameGradient: "linear-gradient(135deg, #f9dfd0 0%, #f7edd9 100%)",
      surface: "#fffdfa",
      ink: "#332218",
      chipBg: "#f5e0d0",
      chipText: "#874319",
      accent: "#ab5a28",
      ring: "#ab5a28",
      dots: ["#332218", "#c94228", "#6b852d", "#ba7a14", "#486ca6", "#8c5c9c", "#2d8a7a", "#a39186"],
    },
    previewDark: {
      frameGradient: "linear-gradient(135deg, #3b2618 0%, #2a1d14 100%)",
      surface: "#191410",
      ink: "#f5ece5",
      chipBg: "#4a301e",
      chipText: "#f0b992",
      accent: "#e0925e",
      ring: "#e0925e",
      dots: ["#f0dfd2", "#e87058", "#9bc259", "#e6a742", "#7aa2e0", "#ba88ca", "#57baa9", "#948176"],
    },
  },
  {
    id: "aurora",
    name: "极光",
    light: makeLightPalette({
      bg: "#f9fffd",
      sidebar: "#eef6f4",
      card: "#fbfffd",
      popover: "#fbfffd",
      fg: "#182e2a",
      mutedFg: "#54736c",
      primary: "#2a7d6c",
      primaryFg: "#f4fffc",
      accent: "#2d8a77",
      accentFg: "#1e5e51",
      hoverTint: "#2a7d6c10",
      borderTint: "#205c501a",
      inputTint: "#205c5022",
      ring: "#61a697",
      focus: "#2d8a7766",
      selection: "#2d8a7729",
      text3: "#7e9c95",
      text4: "#b6cbc6",
      borderLight: "#205c5012",
    }),
    dark: makeDarkPalette({
      bg: "#101816",
      sidebar: "#0c1311",
      card: "#15201d",
      popover: "#1a2723",
      fg: "#e4f3ef",
      mutedFg: "#82a39b",
      primary: "#5bc4ad",
      primaryFg: "#0b1c18",
      accent: "#5bc4ad",
      accentFg: "#92dacb",
      hoverTint: "#92dacb12",
      borderTint: "#92dacb18",
      inputTint: "#92dacb22",
      ring: "#479988",
      focus: "#5bc4ad66",
      selection: "#5bc4ad33",
      text3: "#64857d",
      text4: "#435c56",
      borderLight: "#92dacb10",
    }),
    previewLight: {
      frameGradient: "linear-gradient(135deg, #cdeee6 0%, #eae2f8 100%)",
      surface: "#fcfffe",
      ink: "#182e2a",
      chipBg: "#d3eee7",
      chipText: "#1e5e51",
      accent: "#2a7d6c",
      ring: "#2a7d6c",
      dots: ["#182e2a", "#d64d28", "#2d915c", "#8e8824", "#3680cf", "#8e4ab8", "#2a7d6c", "#8ea19d"],
    },
    previewDark: {
      frameGradient: "linear-gradient(135deg, #183630 0%, #261e36 100%)",
      surface: "#101816",
      ink: "#e4f3ef",
      chipBg: "#1e453c",
      chipText: "#92dacb",
      accent: "#5bc4ad",
      ring: "#5bc4ad",
      dots: ["#d0ede6", "#f07c59", "#5bc48a", "#c4be4f", "#6aa8eb", "#bb7de0", "#5bc4ad", "#77918b"],
    },
  },
  {
    id: "dune",
    name: "沙丘",
    light: makeLightPalette({
      bg: "#fffdf9",
      sidebar: "#f6f2ea",
      card: "#fffefa",
      popover: "#fffefa",
      fg: "#2e271c",
      mutedFg: "#756a58",
      primary: "#8c6323",
      primaryFg: "#fffaf0",
      accent: "#996d26",
      accentFg: "#6e4c17",
      hoverTint: "#8c632310",
      borderTint: "#6b4e201a",
      inputTint: "#6b4e2022",
      ring: "#b59259",
      focus: "#996d2666",
      selection: "#996d2629",
      text3: "#9b9180",
      text4: "#cbc4b7",
      borderLight: "#6b4e2012",
    }),
    dark: makeDarkPalette({
      bg: "#17140f",
      sidebar: "#13100c",
      card: "#1e1a13",
      popover: "#241f17",
      fg: "#f2ece1",
      mutedFg: "#9f9480",
      primary: "#cfa255",
      primaryFg: "#211709",
      accent: "#cfa255",
      accentFg: "#e6c68a",
      hoverTint: "#e6c68a12",
      borderTint: "#e6c68a18",
      inputTint: "#e6c68a22",
      ring: "#a68142",
      focus: "#cfa25566",
      selection: "#cfa25533",
      text3: "#7c7260",
      text4: "#554e41",
      borderLight: "#e6c68a10",
    }),
    previewLight: {
      frameGradient: "linear-gradient(135deg, #f3e4cf 0%, #ede6d9 100%)",
      surface: "#fffefa",
      ink: "#2e271c",
      chipBg: "#efe1cb",
      chipText: "#6e4c17",
      accent: "#8c6323",
      ring: "#8c6323",
      dots: ["#2e271c", "#8f6246", "#5e7a4b", "#996d26", "#4f6f8c", "#7d5b7a", "#4f7a72", "#9c9488"],
    },
    previewDark: {
      frameGradient: "linear-gradient(135deg, #332919 0%, #262016 100%)",
      surface: "#17140f",
      ink: "#f2ece1",
      chipBg: "#42341f",
      chipText: "#e6c68a",
      accent: "#cfa255",
      ring: "#cfa255",
      dots: ["#ebe1cf", "#bd8d6e", "#87ab72", "#cfa255", "#7ea2c2", "#ae88ab", "#78aba2", "#8f8678"],
    },
  },
  {
    id: "cloud",
    name: "云岚",
    light: makeLightPalette({
      bg: "#fbfbff",
      sidebar: "#f2f3fa",
      card: "#fcfcff",
      popover: "#ffffff",
      fg: "#222436",
      mutedFg: "#636884",
      primary: "#4b63a8",
      primaryFg: "#f7f9ff",
      accent: "#536db8",
      accentFg: "#384c87",
      hoverTint: "#4b63a810",
      borderTint: "#3847751a",
      inputTint: "#38477522",
      ring: "#7d90c4",
      focus: "#536db866",
      selection: "#536db829",
      text3: "#8b90aa",
      text4: "#bfc3d4",
      borderLight: "#38477512",
    }),
    dark: makeDarkPalette({
      bg: "#12131b",
      sidebar: "#0e0f16",
      card: "#181a24",
      popover: "#1d202c",
      fg: "#eceef8",
      mutedFg: "#8d92ad",
      primary: "#7c95de",
      primaryFg: "#101626",
      accent: "#7c95de",
      accentFg: "#aebff0",
      hoverTint: "#aebff012",
      borderTint: "#aebff018",
      inputTint: "#aebff022",
      ring: "#5e74b2",
      focus: "#7c95de66",
      selection: "#7c95de33",
      text3: "#6e738c",
      text4: "#4a4e61",
      borderLight: "#aebff010",
    }),
    previewLight: {
      frameGradient: "linear-gradient(135deg, #e2e6fb 0%, #f0e8f8 100%)",
      surface: "#fcfcff",
      ink: "#222436",
      chipBg: "#e0e5f8",
      chipText: "#384c87",
      accent: "#4b63a8",
      ring: "#4b63a8",
      dots: ["#222436", "#b84f5c", "#427d63", "#9c7c28", "#4b63a8", "#7e4fb3", "#367d94", "#9296a8"],
    },
    previewDark: {
      frameGradient: "linear-gradient(135deg, #212540 0%, #1c1d30 100%)",
      surface: "#12131b",
      ink: "#eceef8",
      chipBg: "#282e52",
      chipText: "#aebff0",
      accent: "#7c95de",
      ring: "#7c95de",
      dots: ["#dce0f5", "#e07784", "#6ab392", "#cca94f", "#7c95de", "#ae7de6", "#5fb0c9", "#83879e"],
    },
  },
];

export function getThemePreset(id: string | undefined): ThemePreset {
  return CURIO_THEMES.find((t) => t.id === id) ?? CURIO_THEMES[0];
}

function stripLocalKeys(p: ThemePalette): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === "text3" || k === "text4" || k === "borderLight") continue;
    out[k] = v;
  }
  return out;
}

export function themeToJSON(preset: ThemePreset): string {
  return JSON.stringify({
    radius: 10,
    light: stripLocalKeys(preset.light),
    dark: stripLocalKeys(preset.dark),
  });
}
