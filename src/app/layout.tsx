import "@fontsource-variable/bricolage-grotesque/index.css";
import "@fontsource-variable/figtree/index.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { appUrl } from "@/server/env";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: { default: "AI Talent Africa: jobs and recruitment", template: "%s | AI Talent Africa" },
  description: "Find work, or find the right person, across Africa. Every match shows its reasons.",
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f7f9f8" }, { media: "(prefers-color-scheme: dark)", color: "#0d1413" }] };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2">Skip to content</a>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>{children}<Toaster position="top-center" richColors closeButton /></ThemeProvider>
      </body>
    </html>
  );
}
