import { NextResponse } from "next/server";
import { generateLoop } from "@/lib/loopRoute";

export const runtime = "edge";

interface LoopRequestBody {
  lat: number;
  lon: number;
  targetKm: number;
  waypointCount?: number;
}

export async function POST(req: Request) {
  let body: LoopRequestBody;
  try {
    body = (await req.json()) as LoopRequestBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const { lat, lon, targetKm, waypointCount } = body;
  if (
    typeof lat !== "number" ||
    typeof lon !== "number" ||
    typeof targetKm !== "number" ||
    !isFinite(lat) ||
    !isFinite(lon) ||
    !isFinite(targetKm)
  ) {
    return NextResponse.json({ error: "invalid_params" }, { status: 400 });
  }
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json({ error: "invalid_coords" }, { status: 400 });
  }
  if (targetKm < 0.3 || targetKm > 20) {
    return NextResponse.json({ error: "target_km_out_of_range" }, { status: 400 });
  }

  try {
    const result = await generateLoop(
      { lat, lon },
      targetKm,
      waypointCount ? { waypointCount } : {},
    );
    return NextResponse.json(result);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown_error";
    return NextResponse.json({ error: "upstream_failed", detail: msg }, { status: 502 });
  }
}
