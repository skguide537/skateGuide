import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { GET } from '@/app/api/skateparks/route';
import { cache } from '@/lib/cache';
import { connectToDatabase } from '@/lib/mongodb';
import { SkateparkModel } from '@/models/skatepark.model';
import { Size, SkaterLevel, Tag } from '@/types/enums';
import { createMockRequest } from '../../helpers/test-helpers';

const listingPath = '/api/skateparks';

async function readListing(query = '') {
  const response = await GET(createMockRequest(listingPath + query));
  expect(response.status).toBe(200);
  return response.json();
}

async function seedListing() {
  const createdBy = new mongoose.Types.ObjectId();
  const fixtures = [
    { title: 'Synthetic Plaza', isPark: true, createdAt: new Date('2025-01-01T00:00:00Z') },
    { title: 'Synthetic Street Ledge', isPark: false, createdAt: new Date('2025-01-02T00:00:00Z') },
  ];

  return Promise.all(fixtures.map(async (fixture) => {
    const location = { type: 'Point', coordinates: [34.789, 32.073] };
    const fields = {
      title: fixture.title,
      isPark: fixture.isPark,
      isApproved: true,
      location,
      size: Size.Medium,
      levels: [SkaterLevel.Beginner],
      tags: [Tag.Ledge],
      photoNames: [],
      avgRating: 0,
    };
    const spot = await SkateparkModel.create({ ...fields, createdBy, createdAt: fixture.createdAt });
    return { _id: String(spot._id), ...fields };
  }));
}

describe('Public discovery listing', () => {
  let databaseName: string;

  beforeAll(async () => {
    const uri = new URL(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017');
    if (uri.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost', '[::1]'].includes(uri.hostname)) {
      throw new Error('Public discovery tests require a disposable loopback MongoDB instance.');
    }

    // A separate database keeps exact counts independent of other Jest suites.
    databaseName = `discovery_${randomUUID()}`;
    uri.pathname = `/${databaseName}`;
    await connectToDatabase(uri.toString());
  });

  afterEach(async () => {
    cache.clear();
    if (databaseName && mongoose.connection.name === databaseName) {
      await SkateparkModel.deleteMany({});
    }
  });

  afterAll(async () => {
    if (databaseName && mongoose.connection.name === databaseName) {
      await mongoose.connection.dropDatabase();
    }
  });

  it('returns the unpaginated park and street spot as a JSON array', async () => {
    const [park, streetSpot] = await seedListing();

    const data = await readListing();
    expect(data).toHaveLength(2);
    expect(data).toEqual(expect.arrayContaining([
      expect.objectContaining(park),
      expect.objectContaining(streetSpot),
    ]));
  });

  it('returns newest-first pages with a total count independent of the page', async () => {
    const [park, streetSpot] = await seedListing();

    await expect(readListing('?limit=1')).resolves.toEqual({
      data: [expect.objectContaining(streetSpot)],
      totalCount: 2,
    });
    await expect(readListing('?page=1&limit=1')).resolves.toEqual({
      data: [expect.objectContaining(streetSpot)],
      totalCount: 2,
    });
    await expect(readListing('?page=2&limit=1')).resolves.toEqual({
      data: [expect.objectContaining(park)],
      totalCount: 2,
    });
    await expect(readListing('?page=3&limit=1')).resolves.toEqual({
      data: [],
      totalCount: 2,
    });
  });

  it('returns the empty array and empty pagination envelope for an empty database', async () => {
    await expect(readListing()).resolves.toEqual([]);
    await expect(readListing('?page=1&limit=1')).resolves.toEqual({ data: [], totalCount: 0 });
  });
});
