"use client";

import { useState, useRef, useEffect } from "react";

interface SearchBarProps {
  onSelectLocation: (lat: number, lon: number, name: string) => void;
}

interface SearchResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

export default function SearchBar({ onSelectLocation }: SearchBarProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // 外部クリックで検索候補を閉じる
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setIsOpen(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        query
      )}&format=json&accept-language=ja&limit=5`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "gururi-app/1.0",
        },
      });
      if (res.ok) {
        const data = (await res.json()) as SearchResult[];
        setResults(data);
      }
    } catch (err) {
      console.error("Geocoding error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleSelect = (r: SearchResult) => {
    const lat = parseFloat(r.lat);
    const lon = parseFloat(r.lon);
    if (!isNaN(lat) && !isNaN(lon)) {
      // 日本語の住所表示では、地名が最初ではなく最後の方に配置されることが多いため調整
      // Nominatimの display_name はカンマ区切りのため、見やすい部分的な地名を取り出す
      const parts = r.display_name.split(",");
      const shortName = parts[0]?.trim() || r.display_name;
      onSelectLocation(lat, lon, shortName);
      setQuery(shortName);
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="search-container">
      <style>{`
        .search-container {
          position: absolute;
          top: 16px;
          left: 16px;
          right: 16px;
          z-index: 10;
          max-width: 480px;
          margin: 0 auto;
        }
        .search-form {
          display: flex;
          background: rgba(255, 255, 255, 0.85);
          backdrop-filter: blur(12px) saturate(180%);
          -webkit-backdrop-filter: blur(12px) saturate(180%);
          border: 1px solid rgba(255, 255, 255, 0.4);
          border-radius: 12px;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
          overflow: hidden;
          transition: all 0.2s ease;
        }
        .search-form:focus-within {
          background: #ffffff;
          box-shadow: 0 6px 24px rgba(10, 122, 95, 0.15);
          border-color: rgba(10, 122, 95, 0.4);
        }
        .search-input {
          flex: 1;
          border: none;
          background: transparent;
          padding: 12px 16px;
          font-size: 14px;
          outline: none;
          color: var(--text);
        }
        .search-btn {
          border: none;
          background: transparent;
          padding: 0 16px;
          color: var(--brand);
          display: flex;
          align-items: center;
          justify-content: center;
          transition: opacity 0.2s;
        }
        .search-btn:active {
          opacity: 0.6;
        }
        .results-list {
          position: absolute;
          top: 100%;
          left: 0;
          right: 0;
          margin-top: 8px;
          background: rgba(255, 255, 255, 0.95);
          backdrop-filter: blur(12px);
          border-radius: 12px;
          border: 1px solid var(--border);
          box-shadow: 0 8px 30px rgba(0, 0, 0, 0.1);
          overflow: hidden;
          max-height: 240px;
          overflow-y: auto;
        }
        .result-item {
          padding: 12px 16px;
          font-size: 13px;
          cursor: pointer;
          border-bottom: 1px solid var(--border);
          transition: background 0.2s;
          text-align: left;
          color: var(--text);
        }
        .result-item:last-child {
          border-bottom: none;
        }
        .result-item:hover {
          background: rgba(10, 122, 95, 0.05);
        }
        .status-msg {
          padding: 12px 16px;
          font-size: 13px;
          color: var(--muted);
          text-align: center;
        }
      `}</style>

      <form onSubmit={handleSearch} className="search-form">
        <input
          type="text"
          placeholder="場所、駅名、住所を検索…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setIsOpen(true)}
          className="search-input"
        />
        <button type="submit" className="search-btn" aria-label="検索">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
        </button>
      </form>

      {isOpen && (query.trim() || loading || results.length > 0) && (
        <div className="results-list">
          {loading ? (
            <div className="status-msg">検索中…</div>
          ) : results.length > 0 ? (
            results.map((r) => (
              <div key={r.place_id} onClick={() => handleSelect(r)} className="result-item">
                {r.display_name}
              </div>
            ))
          ) : (
            query.trim() && <div className="status-msg">見つかりませんでした</div>
          )}
        </div>
      )}
    </div>
  );
}
