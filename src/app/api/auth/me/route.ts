import { connectToDatabase } from '@/lib/mongodb';
import jwt from 'jsonwebtoken';
import { getSessionSigningSecret } from '@/lib/session-config.server';
import { ObjectId } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
    try {
        const { db } = await connectToDatabase();
        if (!db) return NextResponse.json({ error: 'Database connection failed' }, { status: 500 });
        
        const token = req.cookies.get('token')?.value;
        if (!token)  return NextResponse.json({ error: 'No token provided' }, { status: 401 });
        
        const secret = getSessionSigningSecret();
        const decoded = jwt.verify(token, secret) as { userId: string };

        const user = await db.collection('users').findOne(
            { _id: new ObjectId(decoded.userId) },
            { projection: { password: 0 } }
        );

        if (!user) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        return NextResponse.json({
            _id: user._id,
            name: user.name,
            photoUrl: user.photoUrl,
            role: user.role // Add role to response for admin checking
        });
    } catch (err) {
        // Log error in development only
        if (process.env.NODE_ENV === 'development') {
            console.error('GET /api/auth/me error:', err);
        }
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
}