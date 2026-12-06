import { BootstrapProvider } from "@/config/BootstrapProvider";
import "@/config/env"; // Server-side bootstrap
import RootFontSizeSync from "@/features/common/components/RootFontSizeSync";
import { PWAProvider } from "@/features/pwa/components";
import { rootFontSizeBootstrapScript } from "@/utils/rootFontSize";
import { Toaster, TooltipProvider } from "@carlonicora/nextjs-jsonapi/components";
import { cn } from "@carlonicora/nextjs-jsonapi/core";
import { Provider } from "jotai";
import "react-horizontal-scrolling-menu/dist/styles.css";

import { routing } from "@/i18n/routing";
import type { Metadata, Viewport } from "next";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { ThemeProvider } from "next-themes";
import { Inter } from "next/font/google";
import { notFound } from "next/navigation";
import "../globals.css";
import { BootScript } from "./_components/BootScript";

// No `weight` list: Inter is a variable font, so next/font serves the full 100–900
// range in one file (a static-cut list misses 500, which `font-medium` asks for,
// and the browser synthesises it). `--font-inter` is consumed by `--font-sans` in globals.css.
const fontSans = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Makes the software keyboard resize the LAYOUT viewport, not just the visual
  // one, so iOS does not leave the page scrolled after the keyboard closes.
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    // "default", never "black-translucent": black-translucent shifts the document
    // up under the status bar while 100svh/100dvh keep the shorter height, which
    // leaves a dead band at the bottom of the screen.
    statusBarStyle: "default",
    title: "{{name}}",
    startupImage: [
      {
        url: "/splash/apple-splash-640x1136.png",
        media: "(device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2)",
      },
      {
        url: "/splash/apple-splash-750x1334.png",
        media: "(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2)",
      },
      {
        url: "/splash/apple-splash-1242x2208.png",
        media: "(device-width: 414px) and (device-height: 736px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/splash/apple-splash-1125x2436.png",
        media: "(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/splash/apple-splash-1284x2778.png",
        media: "(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3)",
      },
    ],
  },
  // Stops iOS auto-linking digit runs into tappable phone links.
  formatDetection: { telephone: false },
  other: {
    // `appleWebApp.capable` emits only the unprefixed mobile-web-app-capable tag;
    // iOS Safari reads only the apple-prefixed one, without which a home-screen
    // launch opens in a Safari view instead of standalone.
    "apple-mobile-web-app-capable": "yes",
  },
  icons: {
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function RootLayout(props: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const params = await props.params;

  const { locale } = params;
  const { children } = props;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html suppressHydrationWarning lang={locale}>
      <body className={cn("bg-background top-0! min-h-dvh font-sans antialiased", fontSans.variable)}>
        {/* Applies the stored root font size before the first paint. React cannot
            do this without a visible reflow after hydration, so it is a blocking
            inline script at the top of <body>. BootScript, not a bare <script>:
            see _components/BootScript.tsx. */}
        <BootScript html={rootFontSizeBootstrapScript()} />
        <Provider>
          <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
            <NextIntlClientProvider messages={messages}>
              <RootFontSizeSync />
              <BootstrapProvider>
                <TooltipProvider>
                  <Toaster closeButton />
                  <PWAProvider>{children}</PWAProvider>
                </TooltipProvider>
              </BootstrapProvider>
            </NextIntlClientProvider>
          </ThemeProvider>
        </Provider>
      </body>
    </html>
  );
}
