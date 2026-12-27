import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { MongoClient, ObjectId } from 'mongodb';
import mongoose from 'mongoose';
import { POST } from '@/app/api/skateparks/[id]/report/route';
import { connectToDatabase } from '@/lib/mongodb';
import { createMockRequest } from '../../helpers/test-helpers';

jest.mock('@/lib/cloudinary', () => ({}));

const databaseName = `reports_${randomUUID()}`;
let cleanupClient: MongoClient | undefined;
const account = new ObjectId();
const other = new ObjectId();
const park = new ObjectId();
const secret = randomUUID();
const originalUri = process.env.MONGO_URI;
const originalSecret = process.env.JWT_SECRET;

function database() {
  const db = mongoose.connection.db;
  if (!db || db.databaseName !== databaseName) throw new Error('Expected isolated reports database');
  return db;
}

beforeAll(async () => {
  const uri = new URL(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017');
  if (uri.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost', '[::1]'].includes(uri.hostname)) {
    throw new Error('Report tests require disposable loopback MongoDB');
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
  await database().collection('skateparks').updateOne({ _id: park }, { $set: { reports: [] } });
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

function report(reason: unknown, voter: ObjectId | null = account, spot = park) {
  const id = spot.toHexString();
  const token = voter && jwt.sign({ userId: voter.toHexString() }, secret, { expiresIn: '5m' });
  return POST(createMockRequest(`/api/skateparks/${id}/report`, {
    method: 'POST',
    cookies: token ? { token } : {},
    body: { reason, userId: other.toHexString() },
  }), { params: Promise.resolve({ id }) });
}

async function readReports() {
  const doc = await database().collection('skateparks').findOne({ _id: park });
  if (!doc) throw new Error('Missing fixture');
  return doc.reports as { reportedBy: ObjectId; reason: string; createdAt: Date }[];
}

it('accepts exactly one concurrent report per cookie identity and keeps the winning reason', async () => {
  const reasons = ['first', 'second', 'third'];
  const responses = await Promise.all(reasons.map(reason => report(reason)));
  const winner = responses.findIndex(response => response.ok);
  expect(responses.filter(response => response.ok)).toHaveLength(1);
  for (const response of responses) {
    expect(await response.json()).toEqual(response.ok
      ? { message: 'Report submitted successfully.' }
      : { error: 'User already reported this park.' });
  }
  expect((await report('retry')).ok).toBe(false);
  const reports = await readReports();
  expect(reports).toHaveLength(1);
  expect(reports[0].reportedBy.equals(account)).toBe(true);
  expect(reports[0].reason).toBe(reasons[winner]);
});

it('keeps both distinct reporters and records real timestamps without parsing local dates', async () => {
  const start = Date.now();
  const locale = jest.spyOn(Date.prototype, 'toLocaleDateString').mockReturnValue('23/12/2025');
  try {
    const responses = await Promise.all([report('x'.repeat(300)), report('different', other)]);
    expect(responses.map(response => response.status)).toEqual([200, 200]);
  } finally {
    locale.mockRestore();
  }
  const reports = await readReports();
  expect(reports).toHaveLength(2);
  expect(reports.map(r => r.reportedBy.toHexString()).sort()).toEqual(
    [account.toHexString(), other.toHexString()].sort()
  );
  for (const entry of reports) {
    expect(entry.createdAt.getTime()).toBeGreaterThanOrEqual(start);
    expect(entry.createdAt.getTime()).toBeLessThanOrEqual(Date.now());
  }
});

it('rejects anonymous and invalid input and distinguishes a missing park', async () => {
  expect((await report('reason', null)).status).toBe(401);
  for (const input of [undefined, null, true, 123, {}, ['text'], '', '  ', 'x'.repeat(301)]) {
    expect((await report(input)).status).toBe(400);
  }
  const missing = new ObjectId();
  const response = await report('reason', account, missing);
  expect(response.ok).toBe(false);
  expect(await response.json()).toEqual({ error: `Skatepark with _id ${missing} not found.` });
  expect(await readReports()).toEqual([]);
});
