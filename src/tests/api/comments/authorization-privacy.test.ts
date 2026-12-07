import { DELETE } from '@/app/api/comments/[id]/route';
import { GET } from '@/app/api/comments/route';
import { CommentModel } from '@/models/comment.model';
import { SkateparkModel } from '@/models/skatepark.model';
import User from '@/models/User';
import {
  createAuthenticatedRequest,
  createAuthenticatedTestUser,
  createMockRequest,
  createTestSkatepark,
  extractJsonResponse,
} from '../../helpers';

const originalBody = 'Synthetic comment';
const authorName = 'Synthetic comment author';
const authorPhotoUrl = '/synthetic-author.png';

const actors = [
  { actor: 'anonymous', canEdit: false, canDelete: false, deleteStatus: 401 },
  { actor: 'owner', canEdit: true, canDelete: true, deleteStatus: 200 },
  { actor: 'other user', canEdit: false, canDelete: false, deleteStatus: 400 },
  { actor: 'admin', canEdit: false, canDelete: true, deleteStatus: 200 },
] as const;

type Actor = (typeof actors)[number]['actor'];

describe('Comments API authorization and privacy', () => {
  const userIds: string[] = [];
  const tokens: Partial<Record<Actor, string>> = {};
  let ownerId: string;
  let parkId: string;
  let commentId: string;

  beforeAll(async () => {
    const owner = await createAuthenticatedTestUser({
      name: authorName,
      photoUrl: authorPhotoUrl,
      photoId: 'synthetic-internal-photo-id',
    });
    ownerId = owner.user._id.toString();
    userIds.push(ownerId);
    tokens.owner = owner.token;

    const other = await createAuthenticatedTestUser();
    userIds.push(other.user._id.toString());
    tokens['other user'] = other.token;

    const admin = await createAuthenticatedTestUser({ role: 'admin' });
    userIds.push(admin.user._id.toString());
    tokens.admin = admin.token;

    const park = await createTestSkatepark({ createdBy: ownerId, isApproved: true });
    parkId = park._id.toString();
  });

  beforeEach(async () => {
    const comment = await CommentModel.create({
      skateparkId: parkId,
      userId: ownerId,
      body: originalBody,
    });
    commentId = comment._id.toString();
  });

  afterEach(async () => {
    if (commentId) {
      await CommentModel.deleteOne({ _id: commentId });
    }
  });

  afterAll(async () => {
    if (parkId) {
      await SkateparkModel.deleteOne({ _id: parkId });
    }
    await User.deleteMany({ _id: { $in: userIds } });
  });

  function request(actor: Actor, path: string, method = 'GET') {
    const token = tokens[actor];
    return token
      ? createAuthenticatedRequest(path, token, { method })
      : createMockRequest(path, { method });
  }

  it.each(actors)('returns only public comment fields for $actor', async ({ actor, canEdit, canDelete }) => {
    const response = await GET(request(actor, `/api/comments?skateparkId=${parkId}`));
    const { status, data } = await extractJsonResponse(response);

    expect(status).toBe(200);
    // Match the full JSON shape so a private field at any level fails the test.
    expect(data).toEqual({
      items: [{
        id: commentId,
        skateparkId: parkId,
        userId: ownerId,
        userName: authorName,
        userPhotoUrl: authorPhotoUrl,
        userRole: 'user',
        body: originalBody,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
        canEdit,
        canDelete,
      }],
      page: 1,
      limit: 20,
      total: 1,
    });
  });

  it.each(actors)('enforces comment deletion permissions for $actor', async ({ actor, canDelete, deleteStatus }) => {
    const response = await DELETE(request(actor, `/api/comments/${commentId}`, 'DELETE'), {
      params: Promise.resolve({ id: commentId }),
    });
    expect(response.status).toBe(deleteStatus);

    if (canDelete) {
      expect(await response.json()).toMatchObject({ success: true });
    } else {
      const comment = await CommentModel.findById(commentId);
      expect(comment).toMatchObject({ body: originalBody });
    }

    const listing = await GET(request('anonymous', `/api/comments?skateparkId=${parkId}`));
    expect(listing.status).toBe(200);
    const { items, total } = await listing.json();
    expect(total).toBe(canDelete ? 0 : 1);
    expect(items.map((item: { id: string }) => item.id)).toEqual(canDelete ? [] : [commentId]);
  });
});
