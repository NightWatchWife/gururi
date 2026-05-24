"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import LoopControls from "@/components/LoopControls";
import SearchBar from "@/components/SearchBar";

// MapLibre は SSR で動かないので動的import
const Map = dynamic(() => import("@/components/Map"), { ssr: false });

type LatLon = { lat: number; lon: number };

interface LoopResponse {
  status: "ok" | "fallback_straight";
  geometry?: GeoJSON.LineString;
  start?: LatLon;
  waypoints?: Array<LatLon & { snapDistanceM: number }>;
  targetKm?: number;
  actualKm?: number;
  durationMin?: number;
  errorRatio?: number;
  message?: string;
  reason?: string;
}

// 東京駅 (位置情報拒否/未対応時のフォールバック)
const DEFAULT_LOCATION: LatLon = { lat: 35.6812, lon: 139.7671 };
const DEFAULT_LOCATION_NAME = "東京駅";

export default function Home() {
  const [location, setLocation] = useState<LatLon | null>(null);
  const [locationName, setLocationName] = useState<string>("位置情報を取得中…");
  const [usingDefault, setUsingDefault] = useState(false);
  const [targetKm, setTargetKm] = useState(3);
  const [route, setRoute] = useState<GeoJSON.LineString | null>(null);
  const [waypoints, setWaypoints] = useState<LatLon[] | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [resultText, setResultText] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  // 位置情報取得
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocation(DEFAULT_LOCATION);
      setLocationName(`${DEFAULT_LOCATION_NAME} (位置情報オフ)`);
      setUsingDefault(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setLocationName("現在地");
      },
      () => {
        setLocation(DEFAULT_LOCATION);
        setLocationName(`${DEFAULT_LOCATION_NAME} (取得失敗)`);
        setUsingDefault(true);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  }, []);

  const onSelectLocation = useCallback((lat: number, lon: number, name: string) => {
    setLocation({ lat, lon });
    setLocationName(name);
    setUsingDefault(false);
  }, []);

  const onMapCenterChange = useCallback((center: LatLon) => {
    setLocation(center);
    setLocationName("地図の指定位置");
    setUsingDefault(false);
  }, []);

  const onGenerate = useCallback(async () => {
    if (!location) return;
    setLoading(true);
    setErrorText(null);
    setResultText(null);
    setRoute(null);
    setWaypoints(undefined);
    try {
      const res = await fetch("/api/route/loop", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lat: location.lat, lon: location.lon, targetKm }),
      });
      const data = (await res.json()) as LoopResponse;
      if (!res.ok) {
        setErrorText(`エラー: ${(data as any).error ?? res.status}`);
        return;
      }
      if (data.status === "ok" && data.geometry) {
        setRoute(data.geometry);
        setWaypoints(data.waypoints?.map((w) => ({ lat: w.lat, lon: w.lon })));
        const errPct = data.errorRatio != null ? ` (誤差 ${(data.errorRatio * 100).toFixed(0)}%)` : "";
        const dur = data.durationMin ? ` / 約${Math.round(data.durationMin)}分` : "";
        setResultText(`実距離 ${data.actualKm?.toFixed(2)} km${errPct}${dur}`);
      } else if (data.status === "fallback_straight") {
        setErrorText(data.message ?? "ループルートを生成できませんでした。");
      }
    } catch (e) {
      setErrorText(`通信エラー: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, [location, targetKm]);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    "name": "ぐるり",
    "url": "https://gururi.pages.dev",
    "description": "現在地から指定距離で、ぐるっと一周して同じ場所に戻る散歩・ランニング用のループルートを自動生成する無料Webアプリです。",
    "applicationCategory": "TravelApplication",
    "operatingSystem": "All",
    "browserRequirements": "Requires JavaScript. Requires HTML5.",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100dvh" }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <header
        style={{
          background: "var(--brand)",
          color: "#fff",
          padding: "10px 16px",
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>ぐるり</h1>
        <span style={{ fontSize: 12, opacity: 0.8 }}>散歩ループ作成</span>
        <span
          style={{
            marginLeft: "auto",
            fontSize: 11,
            background: "rgba(255,255,255,0.15)",
            padding: "4px 10px",
            borderRadius: 999,
            maxWidth: "50%",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
          title={locationName}
        >
          📍 {locationName}
        </span>
      </header>

      <main style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, position: "relative" }}>
        <div style={{ flex: 1, position: "relative", minHeight: 0 }}>
          <SearchBar onSelectLocation={onSelectLocation} />
          <Map
            center={location}
            route={route}
            waypoints={waypoints}
            onCenterChange={onMapCenterChange}
          />
        </div>

        <LoopControls
          targetKm={targetKm}
          setTargetKm={setTargetKm}
          onGenerate={onGenerate}
          loading={loading}
          hasLocation={!!location}
          resultText={resultText}
          errorText={errorText}
        />
      </main>
    </div>
  );
}
