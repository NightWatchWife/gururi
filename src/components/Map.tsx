"use client";

import { useEffect, useRef } from "react";
import maplibregl, { type Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

interface MapProps {
  center: { lat: number; lon: number } | null;
  route?: GeoJSON.LineString | null;
  waypoints?: Array<{ lat: number; lon: number }>;
  onCenterChange?: (center: { lat: number; lon: number }) => void;
}

// 開発用: OSMラスタータイル。本番では Protomaps + R2 に差し替える。
const DEV_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
      maxzoom: 19,
    },
  },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
};

export default function Map({ center, route, waypoints, onCenterChange }: MapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const wpMarkersRef = useRef<maplibregl.Marker[]>([]);

  const onCenterChangeRef = useRef(onCenterChange);
  useEffect(() => {
    onCenterChangeRef.current = onCenterChange;
  }, [onCenterChange]);

  // 初期化
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: DEV_STYLE,
      center: center ? [center.lon, center.lat] : [139.7671, 35.6812],
      zoom: 14,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    map.on("moveend", () => {
      if (onCenterChangeRef.current) {
        const c = map.getCenter();
        onCenterChangeRef.current({ lat: c.lat, lon: c.lng });
      }
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 中心とユーザーマーカー
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !center) return;

    const currentCenter = map.getCenter();
    const diffLat = Math.abs(currentCenter.lat - center.lat);
    const diffLon = Math.abs(currentCenter.lng - center.lon);

    if (diffLat > 0.0001 || diffLon > 0.0001) {
      map.flyTo({ center: [center.lon, center.lat], zoom: 15, duration: 600 });
    }

    if (!userMarkerRef.current) {
      const el = document.createElement("div");
      el.style.cssText =
        "width:18px;height:18px;border-radius:50%;background:#0a7a5f;border:3px solid #fff;box-shadow:0 0 0 2px #0a7a5f55;";
      userMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([center.lon, center.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([center.lon, center.lat]);
    }
  }, [center]);

  // ルート描画
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      // 既存ソース/レイヤを削除
      if (map.getLayer("route-arrows")) map.removeLayer("route-arrows");
      if (map.getLayer("route-line")) map.removeLayer("route-line");
      if (map.getLayer("route-line-casing")) map.removeLayer("route-line-casing");
      if (map.getSource("route")) map.removeSource("route");

      if (!route) return;

      // 矢印アイコンが登録されていなければCanvasで生成して追加
      if (!map.hasImage("arrow")) {
        const width = 16;
        const height = 16;
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(3, 2);
          ctx.lineTo(13, 8);
          ctx.lineTo(3, 14);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = "#0a7a5f";
          ctx.lineWidth = 1.5;
          ctx.stroke();

          const imgData = ctx.getImageData(0, 0, width, height);
          map.addImage("arrow", imgData);
        }
      }

      map.addSource("route", {
        type: "geojson",
        data: { type: "Feature", geometry: route, properties: {} },
      });
      map.addLayer({
        id: "route-line-casing",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#ffffff", "line-width": 8 },
      });
      map.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#0a7a5f", "line-width": 5 },
      });
      map.addLayer({
        id: "route-arrows",
        type: "symbol",
        source: "route",
        layout: {
          "symbol-placement": "line",
          "symbol-spacing": 60,
          "icon-image": "arrow",
          "icon-size": 0.8,
          "icon-rotation-alignment": "map",
        },
      });

      // フィット
      const coords = route.coordinates;
      let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
      for (const [lng, lat] of coords) {
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        { padding: 60, duration: 600 },
      );
    };

    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [route]);

  // waypointマーカー
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    wpMarkersRef.current.forEach((m) => m.remove());
    wpMarkersRef.current = [];

    if (!waypoints) return;
    waypoints.forEach((wp, i) => {
      const el = document.createElement("div");
      el.style.cssText =
        "width:22px;height:22px;border-radius:50%;background:#fff;border:2px solid #0a7a5f;color:#0a7a5f;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;";
      el.textContent = String(i + 1);
      const m = new maplibregl.Marker({ element: el }).setLngLat([wp.lon, wp.lat]).addTo(map);
      wpMarkersRef.current.push(m);
    });
  }, [waypoints]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      <div className="map-center-target">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--brand)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="10"></circle>
          <circle cx="12" cy="12" r="3" fill="var(--brand)"></circle>
          <line x1="12" y1="1" x2="12" y2="4"></line>
          <line x1="12" y1="20" x2="12" y2="23"></line>
          <line x1="1" y1="12" x2="4" y2="12"></line>
          <line x1="20" y1="12" x2="23" y2="12"></line>
        </svg>
      </div>
      <style>{`
        .map-center-target {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          pointer-events: none;
          z-index: 5;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(255, 255, 255, 0.8);
          padding: 6px;
          border-radius: 50%;
          box-shadow: 0 4px 12px rgba(0,0,0,0.15);
          border: 1.5px solid #ffffff;
        }
      `}</style>
    </div>
  );
}
