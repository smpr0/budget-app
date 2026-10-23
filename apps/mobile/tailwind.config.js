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
        background: "#F8FAF8", foreground: "#27332B", card: "#FFFFFF",
        primary: "#356B4B", "primary-foreground": "#FFFFFF", "primary-hover": "#3D6547",
        muted: "#F3F6F3", "muted-foreground": "#657169", border: "#DDE5DE",
        success: "#4D7759", "success-foreground": "#FFFFFF",
        spending: "#B47C45", warning: "#8B651C", destructive: "#B42332",
        dark: {
          background: "#191E1C", foreground: "#F2F5F2", card: "#252B27",
          primary: "#A3C8AC", "primary-foreground": "#191E1C", "primary-hover": "#CBDDCF",
          muted: "#2D342F", "muted-foreground": "#BDC7BF", border: "#49534C",
          success: "#A0C4A8", spending: "#D8AE7B", warning: "#D8B775", destructive: "#F19C9D",
        },
      },
    },
  },
  plugins: [],
};
