import { NextResponse } from "next/server";
import { getStateSnapshot } from "@/lib/store";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  const snapshot = getStateSnapshot();
  return NextResponse.json(snapshot, { status: 200, headers: CORS_HEADERS });
}
