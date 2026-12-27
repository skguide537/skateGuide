import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { MongoClient, ObjectId } from 'mongodb';
import mongoose from 'mongoose';
import { POST } from '@/app/api/skateparks/[id]/rate/route';
import { skateparkService } from '@/services/skatepark.service';
import { BadRequestError } from '@/types/error-models';
import { connectToDatabase } from '@/lib/mongodb';
import { createMockRequest } from '../../helpers/test-helpers';

jest.mock('@/lib/cloudinary', () => ({}));

const databaseName = `ratings_${randomUUID()}`;
let cleanupClient: MongoClient | undefined;
const account = new ObjectId();
const other = new ObjectId();
const park = new ObjectId();
const secret = randomUUID();
const originalUri = process.env.MONGO_URI;
const originalSecret = process.env.JWT_SECRET;

function database() {
  const db = mongoose.connection.db;
  if (!db || db.databaseName !== databaseName) throw new Error('Expected isolated ratings database');
  return db;
}

beforeAll(async () => {
  const uri = new URL(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017');
  if (uri.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost', '[::1]'].includes(uri.hostname)) {
    throw new Error('Rating tests require disposable loopback MongoDB');
  }
  uri.pathname = '/' + databaseName;
  uri.search = '?directConnection=true';
  process.env.MONGO_URI = uri.toString();
  process.env.JWT_SECRET = secret;
  await connectToDatabase(uri.toString());
  const db = database();
  cleanupClient = new MongoClient(uri.toString());
  await db.collection('users').insertMany([
    { _id: account, email: "one@example.invalid" },
    { _id: other, email: "two@example.invalid" },
  ]);
  await db.collection('skateparks').insertOne({ _id: park, isApproved: true });
});

beforeEach(async () => {
  await database().collection('skateparks').updateOne({ _id: park }, { $set: { rating: [], avgRating: 0 } });
});

afterAll(async () => {
  if (originalUri === undefined) delete process.env.MONGO_URI;
  else process.env.MONGO_URI = originalUri;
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

function rate(rating: unknown, voter: ObjectId | null = account) {
  const id = park.toHexString();
  const token = voter && jwt.sign({ userId: voter.toHexString() }, secret, { expiresIn: '5m' });
  return POST(createMockRequest(`/api/skateparks/${id}/rate`, {
    method: 'POST',
    cookies: token ? { token } : {},
    body: { rating, userId: other.toHexString() },
  }), { params: Promise.resolve({ id }) });
}

async function readPark() {
  const doc = await database().collection('skateparks').findOne({ _id: park });
  if (!doc) throw new Error('Missing fixture');
  return doc;
}

it('averages concurrent votes from distinct cookie identities and preserves fractional edits', async () => {
  const responses = await Promise.all([rate(1), rate(5, other)]);
  for (const response of responses) {
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ message: 'Skatepark rated successfully.' });
  }
  const initial = await readPark();
  expect(initial.rating).toHaveLength(2);
  expect(initial.avgRating).toBe(3);
  const first = initial.rating.find((r: { userId: ObjectId }) => r.userId.equals(account));
  expect(first.value).toBe(1);
  expect(first._id).toBeDefined();
  expect((await rate(2.75)).status).toBe(200);
  const updated = await readPark();
  expect(updated.rating).toHaveLength(2);
  expect(updated.rating).toEqual(expect.arrayContaining([
    expect.objectContaining({ _id: first._id, userId: account, value: 2.75 }),
    expect.objectContaining({ userId: other, value: 5 }),
  ]));
  expect(updated.avgRating).toBe(3.875);
});

it('keeps one vote and its matching average for concurrent votes by one user', async () => {
  const values = [2, 3.5, 4, 5];
  const responses = await Promise.all(values.map(value => rate(value)));
  expect(responses.map(response => response.status)).toEqual([200, 200, 200, 200]);
  const doc = await readPark();
  expect(doc.rating).toHaveLength(1);
  expect(doc.rating[0].userId.equals(account)).toBe(true);
  expect(values).toContain(doc.rating[0].value);
  expect(doc.avgRating).toBe(doc.rating[0].value);
});

it('rejects invalid input and anonymous votes without writing', async () => {
  expect((await rate(4, null)).status).toBe(401);
  for (const input of ['3', true, [3], {}, null, undefined, 0.99, 5.01]) {
    expect((await rate(input)).status).toBe(400);
  }
  // JSON serialization would turn these into null.
  for (const value of [NaN, Infinity, -Infinity]) {
    await expect(skateparkService.rateSkatepark(park.toHexString(), account.toHexString(), value))
      .rejects.toThrow(BadRequestError);
  }
  expect(await readPark()).toMatchObject({ rating: [], avgRating: 0 });
});
