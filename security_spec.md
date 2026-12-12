# ROVELA NEXT — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity & Privilege Invariant**:
   - No user may self-assign `role: "admin"` or create `/admins/{uid}` unless their Firebase Auth token satisfies `request.auth.token.email == "klapchyk@gmail.com"` AND `request.auth.token.email_verified == true`.
   - Every write operation requires a verified email (`request.auth.token.email_verified == true`).
   - All author/owner UID fields (`uid`, `hostUid`, `travelerUid`, `authorUid`, `userUid`, `actorUid`) must match `request.auth.uid` for non-admin client writes and remain immutable after creation.
2. **PII Isolation Invariant**:
   - Private user fields (`email`, `phone`, `about`, `activity`, `favorites`) live exclusively in `/users/{userId}`, readable only by `isOwner(userId)` or `isAdmin()`.
   - Non-PII display names and join dates live in `/publicUsers/{userId}` with no email, phone, or address fields.
3. **Double-Booking Prevention Invariant**:
   - Every confirmed stay night holds an atomic lock document `/bookingLocks/{listingId}_{YYYY-MM-DD}`.
   - Creating a lock requires `lockId == listingId + "_" + date`, valid `YYYY-MM-DD` format, and `existsAfter(/databases/$(database)/documents/bookings/$(incoming().bookingId))`.
   - Confirmed or pending bookings can only be created for existing `published` listings and cannot overwrite existing night locks.
   - Completed or cancelled bookings are terminally locked against non-admin mutations.
4. **Financial Ledger Integrity Invariant**:
   - Demo financial records (`/payments/{paymentId}`) are tied to an existing booking, use deterministic IDs (`P-{bookingId}`, `C-{bookingId}`, `O-{bookingId}`, `R-{bookingId}`), cannot be created by travelers, and can only be updated/deleted by admins.
5. **Temporal & Structural Invariant**:
   - Every document enforces strict `keys().hasAll(...)` + `keys().hasOnly(...)` on create, `isValid[Entity](incoming())` on both create and update, `affectedKeys().hasOnly(...)` per named action on update, bounded `.size()` on every string and array, `isValidId()` regex (`^[a-zA-Z0-9_\-]+$`) on path IDs, and server-verified `serverCreatedAt == request.time` / `serverUpdatedAt == request.time`.

---

## 2. The "Dirty Dozen" Adversarial Payloads
Each payload below MUST return `PERMISSION_DENIED`:

1. **Self-Admin Escalation (`users/{uid}`)**:
   Authenticated traveler attempts `create` or `update` on `/users/u1` with `{ role: "admin" }`.
2. **Unverified Admin Email Spoof (`admins/{uid}`)**:
   User with `email: "klapchyk@gmail.com"` and `email_verified: false` attempts `create` on `/admins/u1`.
3. **PII Blanket Read (`users/{otherUid}`)**:
   Authenticated non-admin user attempts `get` or `list` on `/users` or `/users/otherUid` containing `email` and `phone`.
4. **Shadow Field Injection (`listings/{id}`)**:
   Authenticated host attempts `create` on `/listings/l99` with all valid fields plus an undocumented ghost field `{ featuredVerified: true }`.
5. **Direct Published Bypass (`listings/{id}`)**:
   Non-admin host attempts `create` on `/listings/l99` with `{ status: "published" }` instead of `"moderation"`.
6. **Blocked Listing Resurrection (`listings/{id}`)**:
   Host attempts `update` on a listing whose `existing().status == "blocked"` to flip `{ status: "published" }`.
7. **Orphaned Booking (`bookings/{id}`)**:
   Traveler attempts `create` on `/bookings/b99` referencing `{ listingId: "nonexistent_listing" }`.
8. **Host Spoofing on Booking (`bookings/{id}`)**:
   Traveler attempts `create` on `/bookings/b99` with `{ hostUid: "attacker_uid" }` that disagrees with the listing's `hostUid`.
9. **Double-Booking Lock Collision (`bookingLocks/{listingId}_{date}`)**:
   Actor attempts to overwrite or update an existing `/bookingLocks/l-1_2026-07-10` document (`allow update: if false`).
10. **Terminal Booking Mutation (`bookings/{id}`)**:
    Traveler or host attempts `update` on a `"cancelled"` or `"completed"` booking to revert `status` to `"confirmed"`.
11. **Traveler Forged Payout (`payments/{id}`)**:
    Traveler attempts `create` or `update` on `/payments/P-fake` to mark a payout `"success"` or inflate `amount`.
12. **Timestamp & ID Poisoning (`threads/{1.5KB_id}` / `reviews/{id}`)**:
    Actor attempts `create` with a 1,500-character document ID or client-forged `serverCreatedAt` timestamp (`!= request.time`), or non-member attempts `list` on `/threads`.

---

## 3. Verification Runner
See `src/test/firestore.rules.test.ts`, which validates the Dirty Dozen invariants and runs live emulator assertions when `FIRESTORE_EMULATOR_HOST` is configured.
