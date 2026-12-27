import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { MongoClient, ObjectId } from 'mongodb';
import mongoose from 'mongoose';
import { POST } from '@/app/api/favorites/route';
import { connectToDatabase } from '@/lib/mongodb';
import { createMockRequest } from '../../helpers/test-helpers';

const databaseName = `favorites_${randomUUID()}`;
let cleanupClient: MongoClient | undefined;
const account = new ObjectId();
const other = new ObjectId();
const saved = new ObjectId();
const first = new ObjectId();
const second = new ObjectId();
const secret = randomUUID();
const originalSecret = process.env.JWT_SECRET;
const token = jwt.sign({ userId: account.toHexString() }, secret, { expiresIn: '5m' });

function database() {
  const db = mongoose.connection.db;
  if (!db || db.databaseName !== databaseName) throw new Error('Expected isolated favorites database');
  return db;
}

beforeAll(async () => {
  const uri = new URL(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017');
  if (uri.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost', '[::1]'].includes(uri.hostname)) {
    throw new Error('Favorites tests require disposable loopback MongoDB');
  }
  uri.pathname = '/' + databaseName;
  uri.search = '?directConnection=true';
  process.env.JWT_SECRET = secret;
  await connectToDatabase(uri.toString());
  const db = database();
  cleanupClient = new MongoClient(uri.toString());
  await db.collection('skateparks').insertMany([saved, first, second].map(_id => ({ _id })));
  await db.collection('users').insertMany([
    { _id: account, favorites: [saved] },
    { _id: other, favorites: [first] },
  ]);
});

beforeEach(async () => {
  await database().collection('users').updateOne({ _id: account }, { $set: { favorites: [saved] } });
});

afterAll(async () => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
  // Shared teardown can disconnect Mongoose first. The cleanup client uses the
  // validated setup URI and is allocated before any fixtures can be written.
  if (!cleanupClient) return;
  try {
    await cleanupClient.connect();
    const db = cleanupClient.db();
    if (db.databaseName !== databaseName) throw new Error('Refusing to drop an unexpected database');
    await db.dropDatabase();
  } finally {
    await cleanupClient.close();
  }
});

function toggle(spotId: unknown, signedIn = true) {
  return POST(createMockRequest('/api/favorites', {
    method: 'POST',
    cookies: signedIn ? { token } : {},
    body: { spotId, userId: other.toHexString() },
  }));
}

async function stored(_id = account) {
  const user = await database().collection('users').findOne({ _id });
  return user?.favorites.map(String);
}

it('retains both parallel additions, preserves prior favorites and uses only the cookie account', async () => {
  const ids = [first, second].map(String);
  const responses = await Promise.all(ids.map(id => toggle(id)));
  const results = await Promise.all(responses.map(response => {
    expect(response.status).toBe(200);
    return response.json();
  }));
  results.forEach((result, index) => {
    expect(result).toMatchObject({ action: 'added', count: index === 0 ? 2 : 1 });
    expect(result.favorites).toEqual(expect.arrayContaining([String(saved), ids[index]]));
  });
  expect(results.map(result => result.favorites.length).sort()).toEqual([2, 3]);
  expect((await stored()).sort()).toEqual([String(saved), ...ids].sort());
  expect(await stored(other)).toEqual([String(first)]);
});

it('returns each toggle’s own list when two requests target the same spot', async () => {
  const id = String(first);
  const responses = await Promise.all([toggle(id), toggle(id)]);
  const results = await Promise.all(responses.map(response => {
    expect(response.status).toBe(200);
    return response.json();
  }));
  expect(results).toEqual(expect.arrayContaining([
    expect.objectContaining({ action: 'added', favorites: [String(saved), id] }),
    expect.objectContaining({ action: 'removed', favorites: [String(saved)] }),
  ]));
  expect(await stored()).toEqual([String(saved)]);
});

it('handles missing lists and removes duplicate string and ObjectId representations', async () => {
  const users = database().collection('users');
  await users.updateOne({ _id: account }, { $unset: { favorites: '' } });
  const id = String(first);
  expect(await (await toggle(id.toUpperCase())).json()).toMatchObject({ action: 'added', count: 2, favorites: [id] });
  await users.updateOne({ _id: account }, { $set: { favorites: [first, saved, id] } });
  expect(await (await toggle(id)).json()).toMatchObject({ action: 'removed', count: 1, favorites: [String(saved)] });
});

it('rejects unauthenticated, invalid and unknown targets without changing membership', async () => {
  expect((await toggle(String(first), false)).status).toBe(401);
  expect((await toggle(null)).status).toBe(400);
  expect((await toggle('invalid')).status).toBe(400);
  expect((await toggle([String(first)])).status).toBe(400);
  expect((await toggle(String(new ObjectId()))).status).toBe(404);
  expect(await stored()).toEqual([String(saved)]);
});
