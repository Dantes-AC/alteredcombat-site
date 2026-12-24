import { Saira } from "next/font/google";

/**
 * Saira, the Altered Combat brand font. The account pages use it now; the site restyle can reuse it
 * by adding `saira.variable` and `brandFontCls` to any wrapper.
 */
export const saira = Saira({ subsets: ["latin"], variable: "--font-saira", display: "swap" });
export const brandFontCls = "font-[family-name:var(--font-saira)]";
