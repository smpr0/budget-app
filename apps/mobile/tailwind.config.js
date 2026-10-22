/** @type {import('tailwindcss').Config} */
module.exports = {
  // "class" (not the default "media") so a manual Light/Dark/System toggle is possible later. On the phone it still
  // follows the system setting until the user picks one. The default "media" also crashes NativeWind's web runtime.
  darkMode: "class",
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: { extend: {} },
  plugins: [],
};
