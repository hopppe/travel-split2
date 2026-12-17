# EquiSplit API (2.0 backend)

Vercel project `equisplit` (team ethan-hoppes-projects), Neon Postgres `equisplit-db` via the Vercel Marketplace.
Production: https://equisplit-sigma.vercel.app (API under `/api`, join pages under `/join/<code>`).

Replaces Firebase (Firestore, Cloud Functions, FCM) for the React Native app in `../mobile`.
The 1.x Swift app still uses Firebase until users update.

## Layout
- `api/index.ts`: every route (one function; `vercel.json` rewrites `/api/<path>` to it).
- `lib/rules.ts`: group-doc validation, who may write (non-members may only join/claim), legacy merge. Tests: `npm test`.
- `lib/groups.ts`: storage with optimistic concurrency (`version`; a stale `baseVersion` returns 409 with the current group).
- `lib/firebase.ts`: read-only bridge to 1.x. Verifies a user's Firebase ID token (public keys, no admin creds), then reads their Firestore groups over REST with that token.
- `lib/push.ts`: activity notifications via Expo push (ported from `functions/index.js`), sent after the response with `waitUntil`. Text in `lib/messages.ts` (en/ar).
- `lib/mail.ts`: email through Resend (password reset).
- `lib/auth.ts`: tokens and password hashing.
- `public/`: the website: landing page, `/join/<code>` (opens the app or the store), `/reset/` (password reset form), and `apple-app-site-association` for universal links.

## Routes (all under `/api`)
| Method | Path | |
| --- | --- | --- |
| POST | `auth/guest`, `auth/firebase`, `auth/register`, `auth/login`, `auth/social`, `auth/logout` | Sign-in (see Accounts) |
| POST | `auth/reset`, `auth/reset/confirm` | Password reset |
| GET / PATCH / DELETE | `me` | Profile; DELETE removes the account |
| POST / DELETE | `push-token` | Register a device for push |
| GET | `groups`, `groups/:id` | The user's groups |
| PUT | `groups/:id` | Create or update a group doc (send `baseVersion`; 409 on a stale version) |
| DELETE | `groups/:id` | Delete a group |
| POST | `groups/:id/remind` | Push a payment reminder (throttled; returns `delivered`) |
| GET | `invites/:code` | Group preview for a join link |
| GET | `health` | |
- `db/schema.sql`: tables `users`, `sessions`, `groups` (doc jsonb + version), `group_users`, `push_tokens`. Apply with `npm run migrate` (idempotent).

## Accounts
- Guest: `POST /api/auth/guest` returns a bearer token (stored in the app's secure storage; only its sha256 is in the DB).
- 1.x users: `POST /api/auth/firebase {idToken}` keeps the Firebase uid as the user id and imports their groups (union merge: missing expenses/members are added, claims applied; edits made in 2.0 win). The app calls it again at each launch while the old Firebase sign-in is on the phone, so edits made in 1.x keep flowing in.
- Email: `register` (adds email + scrypt password to the current account), `login` (local password, else 1.x password checked through Firebase Auth REST, then stored locally). Guest groups on the phone move to the account on login.
- Apple / Google: `auth/social {provider, token, name?, code?}` verifies the identity token against Apple's / Google's public keys (`lib/social.ts`). Account lookup: provider id, then verified email (links it), then the current guest (upgraded in place), else a new account. Guest groups on the phone move over. Apple's `code` is traded for a refresh token so deleting the account revokes Sign in with Apple (needs `APPLE_SIWA_KEY_ID` + `APPLE_SIWA_PRIVATE_KEY`; skipped without them).
- Password reset: 1.x accounts get Firebase's reset email. Accounts created in 2.0 get a link by email through Resend (`lib/mail.ts`) to the page in `public/reset/`, which calls `auth/reset/confirm`.

## Env (Vercel)
`DATABASE_URL` (Neon integration), `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY` (public web key from GoogleService-Info.plist), `RESEND_API_KEY`, `RESEND_FROM`, `PUBLIC_URL` (base for links in emails), optional `EXPO_ACCESS_TOKEN` (if push security is turned on in Expo), `GOOGLE_CLIENT_IDS` (comma list of OAuth client ids accepted as the Google token audience: web + iOS), optional `APPLE_AUDIENCES` (default the bundle id), `APPLE_SIWA_KEY_ID` / `APPLE_SIWA_PRIVATE_KEY` (Sign in with Apple key, for revocation). Local copy: `vercel env pull .env.local` (never commit it).

## Deploy
```bash
vercel deploy --prod --scope ethan-hoppes-projects
```
Smoke test script used during setup: create two guests, create a group, join/claim via invite, stale-write conflict, non-member edit rejected, delete.
