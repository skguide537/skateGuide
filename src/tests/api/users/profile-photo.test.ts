import { ObjectId } from 'mongodb';
import { NextRequest } from 'next/server';
import { PUT } from '@/app/api/users/[id]/photo/route';
import { getUserFromRequest } from '@/lib/auth-helpers';
import { userService } from '@/services/user.service';

jest.mock('@/lib/auth-helpers', () => ({
  getUserFromRequest: jest.fn(),
}));
jest.mock('@/services/user.service', () => ({
  userService: { updateProfilePhoto: jest.fn() },
}));

const authenticate = jest.mocked(getUserFromRequest);
const updateProfilePhoto = jest.mocked(userService.updateProfilePhoto);
const ownerId = new ObjectId('66a000000000000000000001');
const id = ownerId.toString();
const context = { params: Promise.resolve({ id }) };

// A synthetic 1×1 PNG.
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);

function photoRequest(photo?: string | Blob) {
  const body = new FormData();
  if (typeof photo === 'string') {
    body.set('photo', photo);
  } else if (photo) {
    body.set('photo', photo, 'photo.png');
  } else {
    body.set('description', 'Synthetic profile photo form');
  }
  return new NextRequest(`http://localhost/api/users/${id}/photo`, { method: 'PUT', body });
}

describe('PUT /api/users/[id]/photo', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    authenticate.mockResolvedValue({ _id: ownerId, role: 'user' });
  });

  it('passes the owner’s PNG to the service and returns its photo fields', async () => {
    const photo = { photoId: 'synthetic-photo', photoUrl: 'https://example.invalid/photo.png' };
    updateProfilePhoto.mockResolvedValue(photo);

    const response = await PUT(photoRequest(new Blob([new Uint8Array(png)], { type: 'image/png' })), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(photo);
    expect(updateProfilePhoto).toHaveBeenCalledTimes(1);
    expect(updateProfilePhoto).toHaveBeenCalledWith(id, expect.objectContaining({
      name: 'photo.png',
      mimetype: 'image/png',
      size: png.length,
      data: png,
    }));
  });

  it.each([
    ['a missing photo', undefined, 'No photo provided'],
    ['an empty photo file', new Blob([], { type: 'image/png' }), 'No photo provided'],
    ['a text photo field', 'photo.png', 'File must be an image'],
  ])('returns 400 for %s', async (_case, photo, error) => {
    const response = await PUT(photoRequest(photo), context);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
    expect(updateProfilePhoto).not.toHaveBeenCalled();
  });

  it('returns 400 when the multipart form cannot be read', async () => {
    const request = photoRequest();
    jest.spyOn(request, 'formData').mockRejectedValueOnce(new TypeError('Unable to parse form data'));

    const response = await PUT(request, context);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Invalid photo form data' });
    expect(updateProfilePhoto).not.toHaveBeenCalled();
  });

  it.each([
    ['signed-out', null, 401, 'Unauthorized - Please login'],
    ['non-owner', { _id: new ObjectId('66a000000000000000000002'), role: 'user' }, 403,
      'Forbidden - Only owner can update photo'],
  ])('denies a %s request before reading the form', async (_case, user, status, error) => {
    authenticate.mockResolvedValue(user);
    const request = photoRequest(new Blob([new Uint8Array(png)], { type: 'image/png' }));
    const readForm = jest.spyOn(request, 'formData');

    const response = await PUT(request, context);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(readForm).not.toHaveBeenCalled();
    expect(updateProfilePhoto).not.toHaveBeenCalled();
  });
});
