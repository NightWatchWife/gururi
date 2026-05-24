/**
 * scripts/out/ 配下の各 *.geojson を読み込み、
 * Leaflet + OSMタイルで地図表示する単一HTMLファイルを生成する。
 * file:// で直接ブラウザで開ける(タイルはOSMから取得するためネット必須)。
 *
 * 出力: scripts/out/viewer.html
 */

import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, "out");

async function main() {
  const files = (await readdir(outDir)).filter(
    (f) => f.endsWith(".geojson") && f !== "routes.geojson",
  );

  const datasets: { label: string; data: any }[] = [];
  for (const f of files) {
    const data = JSON.parse(await readFile(join(outDir, f), "utf-8"));
    datasets.push({ label: f.replace(/\.geojson$/, ""), data });
  }

  // ラベルを「km×Nattempt」順にソート
  datasets.sort((a, b) => a.label.localeCompare(b.label));

  const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<title>gururi — ループルート検証ビューワ</title>
<meta name="viewport" content="width=device-width,initial-scale=1" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html, body { margin: 0; height: 100%; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  #app { display: flex; height: 100vh; }
  #sidebar { width: 320px; overflow-y: auto; border-right: 1px solid #ddd; padding: 12px; box-sizing: border-box; background: #fafafa; }
  #map { flex: 1; }
  h1 { font-size: 16px; margin: 0 0 12px; }
  .item { padding: 8px; margin-bottom: 4px; cursor: pointer; border-radius: 4px; font-size: 12px; line-height: 1.4; border: 1px solid transparent; }
  .item:hover { background: #eef; }
  .item.active { background: #ddf; border-color: #99c; }
  .err-good { color: #197; }
  .err-warn { color: #c80; }
  .err-bad  { color: #c33; }
  .meta { color: #666; font-size: 11px; }
</style>
</head>
<body>
<div id="app">
  <aside id="sidebar">
    <h1>検証ルート (${datasets.length})</h1>
    <div id="list"></div>
  </aside>
  <div id="map"></div>
</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
const DATASETS = ${JSON.stringify(datasets)};

const map = L.map('map').setView([35.6812, 139.7671], 15);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap'
}).addTo(map);

let currentLayer = null;

function classifyErr(pct) {
  const a = Math.abs(pct);
  if (a <= 15) return 'err-good';
  if (a <= 30) return 'err-warn';
  return 'err-bad';
}

function render(idx) {
  if (currentLayer) map.removeLayer(currentLayer);
  const ds = DATASETS[idx];
  currentLayer = L.geoJSON(ds.data, {
    style: f => f.geometry.type === 'LineString'
      ? { color: '#06c', weight: 4, opacity: 0.85 }
      : {},
    pointToLayer: (f, latlng) => {
      const role = f.properties && f.properties.role;
      if (role === 'start') {
        return L.circleMarker(latlng, { radius: 8, color: '#c33', weight: 3, fillColor: '#fff', fillOpacity: 1 });
      }
      return L.circleMarker(latlng, { radius: 5, color: '#06c', weight: 2, fillColor: '#9cf', fillOpacity: 1 });
    },
    onEachFeature: (f, layer) => {
      const p = f.properties || {};
      if (p.role) {
        layer.bindTooltip(p.role === 'start' ? '起点' : 'WP' + p.index);
      } else if (p.targetKm) {
        layer.bindPopup(\`目標 \${p.targetKm}km / 実際 \${p.actualKm.toFixed(2)}km<br>誤差 \${p.errorPct.toFixed(1)}% / N=\${p.waypointCount} / リトライ=\${p.retries}\`);
      }
    },
  }).addTo(map);
  map.fitBounds(currentLayer.getBounds(), { padding: [30, 30] });

  document.querySelectorAll('.item').forEach((el, i) => el.classList.toggle('active', i === idx));
}

const list = document.getElementById('list');
DATASETS.forEach((ds, idx) => {
  const route = ds.data.features.find(f => f.geometry.type === 'LineString');
  const p = route ? route.properties : {};
  const errCls = p.errorPct != null ? classifyErr(p.errorPct) : '';
  const el = document.createElement('div');
  el.className = 'item';
  el.innerHTML = \`
    <div><strong>\${ds.label}</strong></div>
    <div class="meta">
      実距離 <span class="\${errCls}">\${p.actualKm ? p.actualKm.toFixed(2) : '?'}km</span>
      (目標\${p.targetKm}km, 誤差\${p.errorPct != null ? p.errorPct.toFixed(1) : '?'}%)
    </div>
    <div class="meta">N=\${p.waypointCount} / retries=\${p.retries} / api=\${p.apiCalls}</div>
  \`;
  el.onclick = () => render(idx);
  list.appendChild(el);
});

if (DATASETS.length > 0) render(0);
</script>
</body>
</html>
`;

  const outPath = join(outDir, "viewer.html");
  await writeFile(outPath, html);
  console.log(`Wrote ${outPath}`);
  console.log(`Open in browser:  file:///${outPath.replace(/\\/g, "/")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
