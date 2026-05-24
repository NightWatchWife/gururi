"use client";

import { useState } from "react";

interface Props {
  targetKm: number;
  setTargetKm: (v: number) => void;
  onGenerate: () => void;
  loading: boolean;
  hasLocation: boolean;
  resultText?: string | null;
  errorText?: string | null;
}

export default function LoopControls(props: Props) {
  const { targetKm, setTargetKm, onGenerate, loading, hasLocation, resultText, errorText } = props;

  const [selectValue, setSelectValue] = useState<string>(() => {
    if ([1, 2, 3, 5, 10].includes(targetKm)) {
      return String(targetKm);
    }
    return "custom";
  });

  const handleSelectChange = (val: string) => {
    setSelectValue(val);
    if (val !== "custom") {
      setTargetKm(parseFloat(val));
    }
  };

  const isCustom = selectValue === "custom";

  return (
    <div className="controls">
      <style>{`
        .controls {
          background: var(--panel);
          padding: 14px 16px 16px;
          border-top: 1px solid var(--border);
          box-shadow: 0 -4px 16px rgba(0,0,0,0.05);
        }
        .row { display: flex; gap: 8px; align-items: center; }
        .label { font-size: 12px; color: var(--muted); margin-bottom: 6px; }
        
        .select-row { margin-bottom: 12px; }
        .select-input {
          width: 100%;
          padding: 10px 12px;
          border-radius: 8px;
          border: 1px solid var(--border);
          background: #fff;
          color: var(--text);
          font-size: 15px;
          outline: none;
          cursor: pointer;
          appearance: none;
          -webkit-appearance: none;
          background-image: url("data:image/svg+xml;utf8,<svg fill='%230a7a5f' height='24' viewBox='0 0 24 24' width='24' xmlns='http://www.w3.org/2000/svg'><path d='M7 10l5 5 5-5z'/><path d='M0 0h24v24H0z' fill='none'/></svg>");
          background-repeat: no-repeat;
          background-position: right 12px center;
          background-size: 20px;
        }
        .select-input:focus {
          border-color: var(--brand);
          box-shadow: 0 0 0 2px rgba(10, 122, 95, 0.15);
        }
        
        .slider-wrapper {
          overflow: hidden;
          max-height: 0;
          transition: max-height 0.25s ease-out, margin 0.25s ease-out;
          margin-bottom: 0;
        }
        .slider-wrapper.open {
          max-height: 80px;
          margin-bottom: 12px;
        }

        .slider-row { display: flex; gap: 12px; align-items: center; padding: 4px 0; }
        .slider-row input[type=range] { flex: 1; }
        .kmnum {
          width: 56px; padding: 6px 8px; border: 1px solid var(--border);
          border-radius: 6px; text-align: right; font-variant-numeric: tabular-nums;
        }
        .go {
          width: 100%; padding: 14px; border-radius: 12px; border: none;
          background: var(--brand); color: #fff; font-size: 16px; font-weight: 600;
        }
        .go:disabled { background: #aaa; cursor: not-allowed; }
        .status {
          margin-top: 10px; font-size: 13px; color: var(--muted); min-height: 1.2em;
        }
        .status.error { color: var(--error); }
        .legend {
          display: flex;
          gap: 14px;
          margin-top: 12px;
          font-size: 11px;
          color: var(--muted);
          justify-content: center;
          border-top: 1px dashed var(--border);
          padding-top: 10px;
        }
        .legend-item {
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .dot {
          display: inline-block;
          border-radius: 50%;
          text-align: center;
        }
        .dot.start {
          width: 10px;
          height: 10px;
          background: #0a7a5f;
          border: 1.5px solid #fff;
          box-shadow: 0 0 0 1px #0a7a5f55;
        }
        .dot.wp {
          width: 14px;
          height: 14px;
          background: #fff;
          border: 1px solid #0a7a5f;
          color: #0a7a5f;
          font-size: 9px;
          font-weight: bold;
          line-height: 12px;
        }
        .arrow-icon {
          color: #0a7a5f;
          font-size: 9px;
        }
      `}</style>

      <div className="label">距離(目安)</div>
      <div className="select-row">
        <select
          className="select-input"
          value={selectValue}
          onChange={(e) => handleSelectChange(e.target.value)}
        >
          <option value="1">1 km (徒歩 約15分)</option>
          <option value="2">2 km (徒歩 約30分)</option>
          <option value="3">3 km (徒歩 約45分)</option>
          <option value="5">5 km (徒歩 約75分)</option>
          <option value="10">10 km (徒歩 約150分)</option>
          <option value="custom">カスタム (微調整)</option>
        </select>
      </div>

      <div className={`slider-wrapper ${isCustom ? "open" : ""}`}>
        <div className="slider-row">
          <input
            type="range"
            min={0.5}
            max={15}
            step={0.5}
            value={targetKm}
            onChange={(e) => setTargetKm(parseFloat(e.target.value))}
          />
          <input
            className="kmnum"
            type="number"
            min={0.5}
            max={20}
            step={0.5}
            value={targetKm}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (isFinite(v)) setTargetKm(v);
            }}
          />
          <span style={{ fontSize: 12, color: "var(--muted)" }}>km</span>
        </div>
      </div>

      <button className="go" onClick={onGenerate} disabled={!hasLocation || loading} type="button">
        {loading ? "ルート作成中…" : hasLocation ? "ルートを作る" : "位置情報を取得中…"}
      </button>

      <div className={`status ${errorText ? "error" : ""}`}>
        {errorText ?? resultText ?? ""}
      </div>

      {resultText && (
        <div className="legend">
          <div className="legend-item">
            <span className="dot start"></span>
            <span>現在地(スタート)</span>
          </div>
          <div className="legend-item">
            <span className="dot wp">1</span>
            <span>経由地</span>
          </div>
          <div className="legend-item">
            <span className="arrow-icon">▶</span>
            <span>進む方向</span>
          </div>
        </div>
      )}
    </div>
  );
}
