import { NextRequest, NextResponse } from "next/server";
import { skateparkService } from "@/services/skatepark.service";
import { getUserFromRequest } from "@/lib/auth-helpers";

export async function POST(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const { id } = await context.params;
    try {
        // Get authenticated user from JWT cookie
        const currentUser = await getUserFromRequest(request);
        if (!currentUser) {
            return NextResponse.json({ error: "Unauthorized - Please login" }, { status: 401 });
        }

        const body = await request.json().catch(() => null);
        const reason = body?.reason;
        if (typeof reason !== "string" || !reason.trim() || reason.length > 300) {
            return NextResponse.json({ error: "Report reason must be nonblank text up to 300 characters." }, { status: 400 });
        }
        const message = await skateparkService.reportSkatepark(
            id,
            currentUser._id.toString(),
            reason
        );

        return NextResponse.json({ message });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
} 