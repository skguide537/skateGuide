import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { getUserFromRequest } from "@/lib/auth-helpers";

// GET user's favorites or public counts per spot
export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        const countsOnly = searchParams.get('counts') === 'true';

        const { db } = await connectToDatabase();
        if (!db) {
            return NextResponse.json({ error: "Database connection failed" }, { status: 500 });
        }

        if (countsOnly) {
            const spotIdsParam = searchParams.get('spotIds') || '';
            const spotIds = spotIdsParam.split(',').filter(Boolean);
            if (spotIds.length === 0) return NextResponse.json({ counts: {} });

            const pipeline = [
                { $project: { favorites: 1 } },
                { $unwind: '$favorites' },
                { $match: { favorites: { $in: spotIds.map(id => new ObjectId(id)) } } },
                { $group: { _id: '$favorites', count: { $sum: 1 } } }
            ];
            const results = await db.collection('users').aggregate(pipeline).toArray();
            const counts: Record<string, number> = {};
            for (const row of results) counts[row._id.toString()] = row.count;
            return NextResponse.json({ counts });
        }

        // Get authenticated user from JWT cookie
        const currentUser = await getUserFromRequest(request);
        if (!currentUser) {
            return NextResponse.json({ error: "Unauthorized - Please login" }, { status: 401 });
        }

        const user = await db.collection('users').findOne(
            { _id: new ObjectId(currentUser._id) },
            { projection: { favorites: 1 } }
        );

        if (!user) {
            return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        const favoritesArray = user.favorites || [];
        const favoritesStrings = favoritesArray.map((fav: any) => fav.toString());
        return NextResponse.json({ favorites: favoritesStrings });
    } catch (error: any) {
        // Log error in development only
        if (process.env.NODE_ENV === 'development') {
            console.error('Get favorites error:', error);
        }
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

// POST add/remove spot from favorites (toggle)
export async function POST(request: NextRequest) {
    try {
        // Get authenticated user from JWT cookie
        const currentUser = await getUserFromRequest(request);
        if (!currentUser) {
            return NextResponse.json({ error: "Unauthorized - Please login" }, { status: 401 });
        }

        const spotId = (await request.json().catch(() => null))?.spotId;
        if (!spotId) {
            return NextResponse.json({ error: "Spot ID is required" }, { status: 400 });
        }

        if (typeof spotId !== 'string' || !ObjectId.isValid(spotId)) {
            return NextResponse.json({ error: "Invalid spot ID" }, { status: 400 });
        }
        const spotObjectId = new ObjectId(spotId);
        const id = spotObjectId.toHexString();

        const { db } = await connectToDatabase();
        if (!db) {
            return NextResponse.json({ error: "Database connection failed" }, { status: 500 });
        }

        // Check if spot exists
        const spot = await db.collection('skateparks').findOne(
            { _id: spotObjectId },
            { projection: { _id: 1 } }
        );

        if (!spot) {
            return NextResponse.json({ error: "Spot not found" }, { status: 404 });
        }

        // Compute membership and toggle in one document update. Preserve order and
        // recognize both ObjectIds and their string form in existing lists.
        const users = db.collection('users');
        const current = { $ifNull: ['$favorites', []] };
        const withoutSpot = {
            $filter: {
                input: current,
                as: 'favorite',
                cond: { $ne: [{ $toString: '$$favorite' }, id] }
            }
        };
        const user = await users.findOneAndUpdate(
            { _id: new ObjectId(currentUser._id) },
            [{
                $set: {
                    favorites: {
                        $let: {
                            vars: { remaining: withoutSpot },
                            in: {
                                $cond: [
                                    { $eq: [{ $size: '$$remaining' }, { $size: current }] },
                                    { $concatArrays: [current, [spotObjectId]] },
                                    '$$remaining'
                                ]
                            }
                        }
                    }
                }
            }],
            { returnDocument: 'after', projection: { favorites: 1 }, includeResultMetadata: false }
        );

        if (!user) {
            return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        const favorites: string[] = user.favorites.map(String);
        const action = favorites.includes(id) ? 'added' : 'removed';
        // The public count is a separate read and can reflect subsequent toggles.
        const count = await users.countDocuments({ favorites: spotObjectId });

        return NextResponse.json({
            message: `Spot ${action} from favorites`,
            action,
            count,
            favorites
        });
    } catch (error: any) {
        // Log error in development only
        if (process.env.NODE_ENV === 'development') {
            console.error('Toggle favorite error:', error);
        }
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
