import { Platform } from "react-native";

export const ACCENT = "#5d5ff2";
export const GOOD = "#3ecf8e";
export const RECORD = "#f0435c";

export const mono = {
  fontFamily: Platform.select({
    ios: "Menlo",
    android: "monospace",
    default: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  }),
};

/** Pads a number to two digits: 7 → "07". */
export const pad = (value: number) => String(value).padStart(2, "0");
