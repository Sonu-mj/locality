# Locality — Local Event & Festival Information Aggregator

Minimal, classy, database-driven web app for discovering verified local events in
Bengaluru (Sahakarnagar, Yelahanka, Jakkur) and Maddur.

**No custom backend server.** Frontend (React + TypeScript + Vite) talks directly to
Firebase managed services only:

- **Firebase Authentication** — email/password login, logout, registration
- **Cloud Firestore** — users, events, bookmarks, RSVPs, notifications (persistent)
- **Firebase Storage** — event poster uploads
- **Firestore / Storage security rules** — server-side role enforcement
  (resident / organizer / admin; organizers cannot self-approve events or self-verify)
- **Leaflet + OpenStreetMap** — interactive maps, venue pin picker, Haversine
  distance with 2 / 5 / 10 km radius filters, GPS + manual locality
- **Firebase Hosting** — deployment target (`firebase.json` included)

## Demo accounts (login screen has one-tap buttons)

| Role | Email | Password |
|---|---|---|
| Resident | resident@locality.demo | Locality@123 |
| Organizer (verified) | organizer@locality.demo | Locality@123 |
| Administrator | admin@locality.demo | Locality@123 |

Created by `npm run seed` in your own isolated demo Firebase project.
Log out from the top bar. Sample events are clearly labelled “Sample”.

## Billing / limits — read before enabling

- Auth, Firestore and Hosting work on the free **Spark** plan within quotas.
- **Cloud Functions are NOT used** (no custom backend), so no Blaze plan is
  required for functions.
- Firebase **Storage** on new projects may require the Blaze (pay-as-you-go)
  plan. Poster upload uses Storage when configured; a poster image URL field
  is always available as a no-cost fallback. Do not enable Blaze without
  understanding charges — set a budget alert if you do.
- Browser push (FCM) needs a VAPID key + service worker; in-app notifications
  are persistent in Firestore and work without it. The Profile screen can
  request browser notification permission.

## Setup (5 minutes)

1. Create a Firebase project at console.firebase.google.com.
2. Enable **Authentication → Email/Password** and **Cloud Firestore**.
3. Add a Web app, copy its config into `.env` (see `.env.example`).
4. `npm install && npm run seed` — creates the three demo accounts.
   Run this **before** deploying rules (rules block self-made admins by design).
5. `npm i -g firebase-tools && firebase login && firebase use <project-id>`
6. `npm run build && firebase deploy --only firestore:rules,storage,hosting`
7. Open the Hosting URL, log in as admin, click **Seed labelled sample events**.

## Firestore schema

- `users/{uid}` — name, email, role, organizerStatus, locality, interests, createdAt
- `events/{id}` — title, titleKey, description, category, venue, locality, lat, lng,
  startAt, endAt, fee, posterUrl, organizerId, organizerName,
  moderation (pending/approved/rejected — separate from lifecycle),
  lifecycleOverride (''/rescheduled/cancelled), rsvpCount, sample, createdAt
- `bookmarks/{uid_eventId}` — uid, eventId, createdAt
- `rsvps/{uid_eventId}` — uid, eventId, status (confirmed/cancelled), createdAt
- `notifications/{id}` — uid, title, body, type, read, createdAt

Lifecycle (Upcoming/Ongoing/Completed/Rescheduled/Cancelled) is computed from
actual start/end times; moderation status is stored separately.

## Workflow

Organizer registers → requests verification → admin verifies → organizer submits
event (map pin + poster, duplicate title+date blocked) → admin approves/rejects →
event appears on public feed → residents bookmark / RSVP → reschedule or cancel
notifies confirmed participants. Unapproved events never appear publicly
(enforced in `firestore.rules`, not just hidden in UI).

## Local development

```bash
npm install
cp .env.example .env   # fill Firebase web config
npm run dev
```

Without Firebase config the app shows a labelled sample preview and disables
login/database actions instead of simulating a backend.
