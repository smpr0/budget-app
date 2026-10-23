/** @type {import('tailwindcss').Config} */
module.exports = {
  // "class" (not the default "media") so a manual Light/Dark/System toggle is possible later. On the phone it still
  // follows the system setting until the user picks one. The default "media" also crashes NativeWind's web runtime.
  darkMode: "class",
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        background: "#FFF8EF", foreground: "#20242A", card: "#FFFCF7",
        primary: "#B84F28", "primary-foreground": "#FFFFFF", "primary-hover": "#923D1E",
        muted: "#F3EDE3", "muted-foreground": "#70665C", border: "#DED3C6",
        success: "#34785C", "success-foreground": "#FFFFFF",
        dark: {
          background: "#20242A", foreground: "#FFF8EF", card: "#292E35",
          primary: "#F19A70", "primary-foreground": "#20242A", "primary-hover": "#FFB18A",
          muted: "#31363D", "muted-foreground": "#C1B7AC", border: "#50545A",
          success: "#82CCA5",
        },
      },
    },
  },
  plugins: [],
};
