# SkateGuide

A Next.js application for finding and sharing skate spots.

See the [roadmap](docs/roadmap.md), [decision log](docs/decisions.md), and [contributor instructions](AGENTS.md).

## Features

- Interactive map with skate spot locations
- User authentication (login/register)
- Add and manage skate spots
- View spot details and information

## Tech Stack

- Next.js 16, React 19, and TypeScript
- MongoDB, React Leaflet, and MUI
- JWT authentication

## Local development

Use Node.js 24 LTS and a local, disposable MongoDB 7.0 server (the version used by CI). If you have Docker and nothing listening on port 27017, start one with:

```bash
docker run --rm --name skateguide-mongo -d -p 127.0.0.1:27017:27017 mongo:7.0
docker exec skateguide-mongo mongosh --quiet --eval 'db.adminCommand({ ping: 1 })'
```

Wait for the ping to return `ok: 1`. An existing local MongoDB server is fine if you use fresh databases.

```bash
git clone https://github.com/skguide537/skateGuide.git
cd skateGuide
npm ci
cp .env.example .env.local
npm run dev
```

Open [localhost:3000](http://localhost:3000). `MONGO_URI` points to the local development database. Replace the development-only `JWT_SECRET` before any shared or production deployment. Geoapify powers address autocomplete/reverse geocoding, and Cloudinary handles photo uploads; leave their values empty unless you need to test those features. Basic browsing and automated checks do not need their credentials.

## Verification

Stop the dev server before starting the Chromium suite; it starts its own built app on port 3000. Use the local MongoDB above. Never point either test suite at a production or development database.

```bash
npm run typecheck
npm run lint
NEXT_TELEMETRY_DISABLED=1 npm run build

MONGO_URI=mongodb://127.0.0.1:27017/skateguide_test \
  JWT_SECRET=local-test-only npm test

npx playwright install chromium
MONGO_URI=mongodb://127.0.0.1:27017/skateguide_playwright_test \
  JWT_SECRET=local-test-only npm run test:ui
```

Jest's dotenv setup reads `.env`, not `.env.local`; the command above explicitly supplies the test database. Playwright reads `MONGO_URI` from its process environment and rejects names other than the local `skateguide_playwright_test` database. Both suites write test records. On a Linux host missing Chromium libraries, use `npx playwright install --with-deps chromium`, as CI does.

If you started the disposable Docker container above, stop it when finished: `docker stop skateguide-mongo`.

## Framework compatibility

SkateGuide uses Next.js 16 and React 19. Next.js request APIs are asynchronous: route handler `params` are promises, and server code must await `cookies()`. The `next lint` command was removed in Next.js 16, so `npm run lint` invokes ESLint directly.

The application keeps its existing custom Webpack configuration and standalone server output. The development and production build scripts opt into Webpack explicitly because Next.js 16 otherwise defaults to Turbopack. Leaflet maps load through client-only dynamic imports to avoid server-side access to browser globals.

## Docker (Production)

1. Copy `.env.example` to `.env.docker`. Set `MONGO_URI` to a MongoDB server reachable **from the container** (the example's loopback address only works for local development), and set a production `JWT_SECRET`. Fill in Geoapify and Cloudinary values if you use those features.
2. Build the image:
   ```bash
   docker build -t skateguide:prod .
   ```
3. Run the container:
   ```bash
   docker run --rm -p 3500:3000 --env-file .env.docker skateguide:prod
   ```
   The app serves traffic at `http://localhost:3500`.
4. Or use Docker Compose:
   ```bash
   docker compose up --build
   ```

> MongoDB is expected to be reachable via Atlas or another external URI; no Mongo container is provided.

## Project Structure

```
src/
├── app/              # Next.js app router
│   ├── (auth)/      # Authentication routes
│   ├── (main)/      # Main application routes
│   └── api/         # API routes
├── components/       # React components
├── lib/             # Utility functions
├── models/          # Database models
└── services/        # Business logic
```

## Comments API

The Comments API allows users to post, edit, and delete comments on skateparks.

### Endpoints

#### GET /api/comments
List comments for a skatepark with pagination.

**Query Parameters:**
- `skateparkId` (required): The ID of the skatepark
- `page` (optional): Page number (default: 1)
- `limit` (optional): Comments per page (default: 20, max: 50)

**Response:**
```json
{
  "items": [
    {
      "id": "comment_id",
      "skateparkId": "skatepark_id", 
      "userId": "user_id",
      "body": "Comment text",
      "isDeleted": false,
      "createdAt": "2024-01-01T00:00:00.000Z",
      "updatedAt": "2024-01-01T00:00:00.000Z",
      "editedAt": "2024-01-01T00:00:00.000Z",
      "canEdit": true,
      "canDelete": true
    }
  ],
  "page": 1,
  "limit": 20,
  "total": 5
}
```

#### POST /api/comments
Create a new comment (requires authentication).

**Request Body:**
```json
{
  "skateparkId": "skatepark_id",
  "commentBody": "Comment text"
}
```

**Response:** CommentDTO object (same as above)

#### PATCH /api/comments/[id]
Edit a comment (requires authentication, owner or admin only).

**Request Body:**
```json
{
  "commentBody": "Updated comment text"
}
```

**Response:** CommentDTO object

#### DELETE /api/comments/[id]
Delete a comment (requires authentication, owner or admin only).

**Query Parameters:**
- `hard` (optional): Set to "true" for hard delete (admin only)

**Response:** 
- Soft delete: CommentDTO object with `isDeleted: true`
- Hard delete: `{ "success": true }`

### Validation Rules
- Comment body: 1-2000 characters
- Page: minimum 1
- Limit: 1-50 (clamped automatically)
- All IDs must be valid MongoDB ObjectIds

## Admin APIs

All admin endpoints require an authenticated user with the `admin` role. Non-admin requests return `403` and unauthenticated requests return `401`.

### Parks Moderation
- `GET /api/admin/parks/pending?page=&limit=` – Paginated queue of pending parks (`isApproved=false`). Returns `_id`, `title`, `thumbnail`, `createdBy`, `createdAt`, and canonical link (`/parks/[id]`). Defaults: `page=1`, `limit=20`, max `limit=100`.
- `PATCH /api/admin/parks/:id/approve` – Approves a park. Body `{ "approve": true }` (defaults to `true`). Idempotent and emits a `PARK_APPROVED` activity.

### Activity Feed
- `GET /api/admin/activity?type=&limit=&cursor=` – Cursor-based feed of activities (`PARK_CREATED`, `PARK_APPROVED`, `COMMENT_ADDED`, `USER_ROLE_CHANGED`, `USER_DELETED`). `limit` capped at 100, returns `nextCursor` for pagination.

### Statistics
- `GET /api/admin/stats/overview?newUsersDays=&topContributorsLimit=` – Aggregated snapshot for dashboard widgets (user totals, new users per day, park totals, breakdowns by type/size/level, top contributors, 0.25° geo bins). Defaults: `newUsersDays=30`, `topContributorsLimit=5`.

### User Administration
- `GET /api/admin/users?query=&role=&page=&limit=` – Search/filter users by name/email and role. Paginated (default `page=1`, `limit=20`, max `limit=100`).
- `PATCH /api/admin/users/:id/role` – Change a user’s role (`admin` | `user`). Prevents self-change and demoting the last admin.
- `DELETE /api/admin/users/:id` – Hard deletes the user while anonymising their parks/comments. Blocks self-deletion and last-admin removal.

### Monitoring
- `GET /api/admin/monitoring/auth-failures?from=&to=&page=&limit=` – Auth failure logs surfaced from admin guard.
- `GET /api/admin/monitoring/api-errors?from=&to=&page=&limit=` – Admin API error logs.
- `GET /api/admin/monitoring/rate-limit?from=&to=&page=&limit=` – Placeholder for future rate-limit integration (currently records TODOs). All endpoints support ISO timestamps for `from`/`to` and pagination options (`limit` max 100).

Each admin endpoint emits activity records and persists operational logs to the `activities` and `adminlogs` collections respectively, enabling the frontend admin panel to render approvals, activity timelines, stats dashboards, and monitoring tables.

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License.
