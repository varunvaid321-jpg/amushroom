import { GA_ID, CF_BEACON } from "@/lib/analytics-config";
import { ConsentBanner } from "@/components/layout/consent-banner";
import { RouteTracker } from "@/components/layout/route-tracker";
import type { Metadata, Viewport } from "next";
import { Manrope, Sora } from "next/font/google";
import { AuthProvider } from "@/hooks/use-auth";
import { UpgradeProvider } from "@/hooks/use-upgrade";
import { UpgradeModal } from "@/components/upgrade/upgrade-modal";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
});

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Content may extend under the iPhone status bar / home indicator; the header and bottom bars
  // pad themselves with env(safe-area-inset-*). Pinch-zoom stays allowed (accessibility).
  viewportFit: "cover",
};

const ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID;

export const metadata: Metadata = {
  title: {
    default: "Orangutany Mushroom ID — Identify Mushrooms From a Photo",
    template: "%s | Orangutany Mushroom ID",
  },
  description:
    "We love mushrooms as much as you do. Orangutany helps you identify wild species from photos — with edibility info, look-alike warnings, distribution maps, and real foraging knowledge. Engineered in Canada with world-class precision.",
  keywords: [
    "mushroom identifier",
    "mushroom identification app",
    "identify mushrooms from photo",
    "foraging app",
    "wild mushroom identifier",
    "Orangutany",
    "orangutany mushroom",
    "orangutany mushroom ID",
    "orangutany mushroom identifier",
    "orangutany mushroom app",
    "orangutany mushroom scanner",
    "orangutany foraging",
    "orangutany mushroom guide",
    "mushroom scanner",
    "is this mushroom edible",
  ],
  metadataBase: new URL("https://orangutany.com"),
  alternates: {},
  openGraph: {
    title: "Orangutany Mushroom ID — Identify Mushrooms From a Photo",
    description:
      "We love mushrooms as much as you do. Identify wild species from photos — edibility info, look-alike warnings, and real foraging knowledge. Engineered in Canada with world-class precision.",
    siteName: "Orangutany",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/images/appicon.png",
        width: 512,
        height: 512,
        alt: "Orangutany — Mushroom Identification",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "Orangutany Mushroom ID — Identify Mushrooms From a Photo",
    description:
      "We love mushrooms as much as you do. Identify species from photos with edibility info, look-alikes, and foraging knowledge. Engineered in Canada.",
    images: ["/images/appicon.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${manrope.variable} ${sora.variable}`}>
      <head>
        {/* Consent defaults run FIRST, then this same script injects the Google tags (Analytics,
            Ads, AdSense). Never render them as <script async> tags: React hoists those above
            inline scripts, so they could run before the consent defaults (Doof finding, Dec 20 2026).
            AdSense is skipped inside the iOS/Android apps: AdSense is not allowed in app web views. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;
gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',region:['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IS','IE','IT','LV','LI','LT','LU','MT','NL','NO','PL','PT','RO','SK','SI','ES','SE','GB','CH']});
gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'granted'});
try{var c=localStorage.getItem('orangutany_consent');if(c)gtag('consent','update',{analytics_storage:c});}catch(e){}
gtag('js',new Date());
${GA_ID ? `gtag('config','${GA_ID}',/(^|; )orangutany_internal=1/.test(document.cookie)?{traffic_type:'internal'}:{});` : ""}
${ADS_ID ? `gtag('config','${ADS_ID}');` : ""}
[${GA_ID || ADS_ID ? `['https://www.googletagmanager.com/gtag/js?id=${GA_ID || ADS_ID}',0],` : ""}['https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5592460485592025',1]].forEach(function(t){if(t[1]&&/OrangutanyApp\\//.test(navigator.userAgent))return;var e=document.createElement('script');e.async=true;e.src=t[0];if(t[1])e.crossOrigin='anonymous';document.head.appendChild(e);});`,
          }}
        />
        {CF_BEACON && (
          <script
            defer
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: CF_BEACON })}
          />
        )}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "Organization",
                  "@id": "https://orangutany.com/#organization",
                  name: "Orangutany",
                  alternateName: [
                    "Orangutany Mushroom ID",
                    "Orangutany Mushroom",
                    "Orangutany Mushroom App",
                    "Orangutany Mushroom Identifier",
                    "Orangutany Mushroom Scanner",
                    "Orangutany Foraging",
                    "Orangutany Mushroom Guide",
                    "Orangutany ID",
                  ],
                  url: "https://orangutany.com",
                  logo: {
                    "@type": "ImageObject",
                    url: "https://orangutany.com/images/appicon.png",
                    width: 512,
                    height: 512,
                  },
                  description:
                    "Mushroom identification for people who love mushrooms. Species matches, edibility info, distribution maps, look-alike warnings, and foraging guides. Precision-engineered in Canada.",
                  sameAs: ["https://orangutany.com", "https://guide.orangutany.com"],
                  contactPoint: {
                    "@type": "ContactPoint",
                    email: "support@orangutany.com",
                    contactType: "customer support",
                  },
                },
                {
                  "@type": "WebSite",
                  "@id": "https://orangutany.com/#website",
                  url: "https://orangutany.com",
                  name: "Orangutany",
                  alternateName: [
                    "Orangutany Mushroom Identifier",
                    "Orangutany Mushroom ID",
                    "Orangutany Mushroom App",
                    "Orangutany Foraging Guide",
                  ],
                  publisher: {
                    "@id": "https://orangutany.com/#organization",
                  },
                  description:
                    "We love mushrooms as much as you do. Identify wild species from photos, learn what's edible and what's deadly, and explore foraging guides — precision-engineered in Canada.",
                  potentialAction: {
                    "@type": "SearchAction",
                    target: "https://orangutany.com/learn?q={search_term_string}",
                    "query-input": "required name=search_term_string",
                  },
                },
              ],
            }),
          }}
        />
      </head>
      <body className="min-h-screen font-[family-name:var(--font-manrope)] antialiased">
        <AuthProvider>
          <UpgradeProvider>
            <Header />
            <main>{children}</main>
            <Footer />
            <UpgradeModal />
          </UpgradeProvider>
        </AuthProvider>
        <ConsentBanner />
        <RouteTracker />
      </body>
    </html>
  );
}
