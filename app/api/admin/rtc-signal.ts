import { NextRequest, NextResponse } from "next/server";

// In-memory WebRTC signaling store for active Conference Room sessions
const activeRooms = new Map<
  string,
  {
    offer?: RTCSessionDescriptionInit;
    answer?: RTCSessionDescriptionInit;
    candidates: RTCIceCandidateInit[];
    updatedAt: number;
  }
>();

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const roomId = searchParams.get("roomId") || "dg-boardroom-main";
  const room = activeRooms.get(roomId) || { candidates: [], updatedAt: Date.now() };
  return NextResponse.json({ roomId, ...room });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { roomId = "dg-boardroom-main", type, payload } = body;

    const existing = activeRooms.get(roomId) || {
      candidates: [],
      updatedAt: Date.now(),
    };

    if (type === "offer") {
      existing.offer = payload;
      existing.answer = undefined;
      existing.candidates = [];
    } else if (type === "answer") {
      existing.answer = payload;
    } else if (type === "candidate" && payload) {
      existing.candidates.push(payload);
    } else if (type === "reset") {
      activeRooms.delete(roomId);
      return NextResponse.json({ ok: true, reset: true });
    }

    existing.updatedAt = Date.now();
    activeRooms.set(roomId, existing);

    return NextResponse.json({ ok: true, roomId });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "WebRTC signaling error" },
      { status: 500 }
    );
  }
}
