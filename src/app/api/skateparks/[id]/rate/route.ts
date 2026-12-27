import { BadRequestError } from "@/types/error-models";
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
        const message = await skateparkService.rateSkatepark(
            id,
            currentUser._id.toString(),
            body?.rating
        );

        return NextResponse.json({ message });
    } catch (error: any) {
        if (error instanceof BadRequestError) {
            return NextResponse.json({ error: error.message }, { status: 400 });
        }
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
} 