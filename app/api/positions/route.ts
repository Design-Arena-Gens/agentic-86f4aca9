import { NextResponse } from "next/server";
import { getMetaApiConnection } from "@/lib/metaapi";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const connection = await getMetaApiConnection();
    const positions = await connection.getPositions();
    return NextResponse.json({ positions });
  } catch (error) {
    console.error("Positions route error", error);
    return NextResponse.json(
      { error: (error as Error).message ?? "Failed to fetch positions" },
      { status: 500 }
    );
  }
}
