# EquiSplit

Split group expenses with friends: trips, dinners, shared houses. iOS and Android (React Native / Expo), backed by a small API on Vercel with Neon Postgres.

| Folder | What it is | Docs |
| --- | --- | --- |
| `mobile/` | The app (Expo SDK 58, React Native 0.88, expo-router). Version 2.x. | [mobile/README.md](mobile/README.md) |
| `server/` | The API and web pages (join links, password reset). Vercel + Neon. | [server/README.md](server/README.md) |
| `travel split/`, `EquiSplit.xcodeproj/`, `functions/` | The retired 1.x Swift app and its Firebase Cloud Functions. Kept so 1.x users can still be read and migrated. Don't build new features here. | [docs/legacy-swift/](docs/legacy-swift/) |
| `AppStore/` | Store screenshots and listing material. | |
| `PRIVACY_POLICY.md` | Privacy policy text. | |

## Quick start

```bash
cd mobile
npm install
npm test               # unit tests: splitting, currency, offline merge, receipt parsing
npx tsc --noEmit       # type check
npx expo run:ios       # dev build on a simulator (or: npx expo run:android)
```

The app talks to the production API (`https://equisplit-sigma.vercel.app`) by default. See `mobile/src/lib/api.ts`.

## Where things live

| I want to change… | Go to |
| --- | --- |
| A screen | `mobile/src/app/` (one file per route, see the route map in mobile/README.md) |
| Buttons, cards, inputs, animations | `mobile/src/ui/kit.tsx` |
| Colors, category emoji, radii | `mobile/src/lib/theme.ts` |
| Wording (English / Arabic) | `mobile/src/locales/en.ts`, `ar.ts` |
| How amounts are split | `mobile/src/lib/split.ts`, `balances.ts` |
| Currencies and exchange rates | `mobile/src/lib/currency.ts` |
| Receipt scanning | `mobile/src/lib/receipt/parse.ts` (rules), `mobile/modules/receipt-ocr` (on-device OCR), `mobile/src/app/group/[id]/receipt.tsx` (UI) |
| Sync, offline, conflicts | `mobile/src/lib/data.ts`, `merge.ts` |
| Accounts and sign-in | `mobile/src/lib/session.ts`, `server/api/index.ts`, `server/lib/auth.ts` |
| Push notifications | `server/lib/push.ts`, `server/lib/messages.ts` |
| Who may edit a group | `server/lib/rules.ts` |
| Database tables | `server/db/schema.sql` |

## Releasing

See "Builds and releases" in [mobile/README.md](mobile/README.md#builds-and-releases).
