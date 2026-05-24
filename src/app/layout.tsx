import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://gururi.pages.dev"),
  title: "ぐるり — 散歩ループ作成 | 周回ルート自動生成ツール",
  description: "現在地から指定距離で、ぐるっと一周して同じ場所に戻る散歩・ランニング用のループルートを自動生成する無料Webアプリです。",
  keywords: ["散歩", "ランニング", "ルート作成", "ウォーキング", "周回コース", "散歩コース", "GPS", "地図"],
  authors: [{ name: "gururi" }],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "ぐるり — 散歩ループ作成 | 周回ルート自動生成ツール",
    description: "現在地から指定距離でぐるっと一周する散歩ルートを作ります。散歩やジョギング、ランニングのコース作成に。",
    url: "./",
    siteName: "ぐるり",
    locale: "ja_JP",
    type: "website",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "ぐるり — 散歩ループ作成",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ぐるり — 散歩ループ作成 | 周回ルート自動生成ツール",
    description: "現在地から指定距離でぐるっと一周する散歩ルートを作ります。散歩やジョギング、ランニングのコース作成に。",
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0a7a5f",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
