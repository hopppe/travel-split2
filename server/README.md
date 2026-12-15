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
- `lib/push.ts`: activity notifications via Expo push (ported from `functions/index.js`), sent after the response with `waitUntil`.
- `db/schema.sql`: tables `users`, `sessions`, `groups` (doc jsonb + version), `group_users`, `push_tokens`. Apply with `npm run migrate` (idempotent).

## Accounts
- Guest: `POST /api/auth/guest` returns a bearer token (stored in the app's secure storage; only its sha256 is in the DB).
- 1.x users: `POST /api/auth/firebase {idToken}` keeps the Firebase uid as the user id and imports their groups (union merge: missing expenses/members are added, claims applied; edits made in 2.0 win). The app calls it again at each launch while the old Firebase sign-in is on the phone, so edits made in 1.x keep flowing in.
- Email: `register` (adds email + scrypt password to the current account), `login` (local password, else 1.x password checked through Firebase Auth REST, then stored locally). Guest groups on the phone move to the account on login.
- Password reset: 1.x accounts get Firebase's reset email. Accounts created in 2.0 need an email sender (Resend) - not wired yet; returns `reset_unavailable`.

## Env (Vercel)
`DATABASE_URL` (Neon integration), `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY` (public web key from GoogleService-Info.plist), optional `EXPO_ACCESS_TOKEN` (if push security is turned on in Expo).

## Deploy
```bash
vercel deploy --prod --scope ethan-hoppes-projects
```
Smoke test script used during setup: create two guests, create a group, join/claim via invite, stale-write conflict, non-member edit rejected, delete.
