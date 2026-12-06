# DuoSpend Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: `users/{uid}` holds email and personal settings and is strictly readable/writable ONLY by `request.auth.uid == uid`. `allow list` is permanently denied on `users` and `coupleCodes`.
2. **Master Gate on Shared Resources**: Every write (`create`, `update`, `delete`) to a shared `expense`, `settlement`, `budget`, or `savingsGoal` MUST verify via `get(/databases/$(database)/documents/couples/$(coupleId))` that the couple exists, `request.auth.uid in couple.data.partnerUids`, and `couple.data.status == 'active'`.
3. **Terminal Archive State Locking**: Once `couples/{coupleId}.status` transitions to `'archived'`, NO further writes to that couple or any of its shared `expenses`, `settlements`, `budgets`, or `savingsGoals` are permitted. Both former partners retain read-only access for historical review and CSV/PDF export.
4. **Personal Privacy by Default & Instant Revocation**: Personal `expenses`, `budgets`, and `savingsGoals` are readable only by `ownerUid`, or by `sharedViewerUid` when explicitly set by the owner AND an active couple exists between the two partners with `sharesPersonal` still enabled. Disconnecting a couple or toggling sharing off immediately blocks partner reads at the rule layer. A partner can never modify or delete another user's personal records.
5. **Verified Identity & Strict Timestamps**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`. All `createdAt` and `updatedAt` timestamps must match `request.time` via `serverTimestamp()`, and `createdAt` is immutable on update.
6. **Atomic Single-Couple Pairing & Financial Integrity**: Pairing via `coupleCodes/{code}` atomically verifies the target couple did not already exist and matches the invite code, owner, and joining partner (`getAfter`), while enforcing one active couple per user. Expense `splits` maps and savings goal `contributions` entries are strictly type- and bounds-checked.
7. **Bounded List Queries**: List queries are strictly scoped by `ownerUid`, `sharedViewerUid`, or `partnerUids`, with at most constant-time `get()` lookups for active couple verification on partner-shared personal queries.

## 2. Adversarial Payloads Matrix
1. **PII Stalking (`GET /users/partnerUid`)**: Authenticated User B attempts to read User A's profile document containing email. Must return `PERMISSION_DENIED`.
2. **Invite Code Scraping (`LIST /coupleCodes`)**: Authenticated attacker lists `coupleCodes` collection to harvest active codes. Must return `PERMISSION_DENIED`.
3. **Shadow Field Injection (`CREATE /users/{uid}`)**: Authenticated user injects undocumented field `isAdmin: true` into profile creation. Must return `PERMISSION_DENIED`.
4. **Unverified Email Access (`CREATE /expenses/{id}` or `GET /coupleCodes/{code}`)**: User with `email_verified: false` tries to create a personal expense or probe an invite code. Must return `PERMISSION_DENIED`.
5. **Identity Spoofing (`CREATE /expenses/{id}`)**: User B creates a personal expense claiming `ownerUid: userA`. Must return `PERMISSION_DENIED`.
6. **Archived Couple Mutation (`CREATE /expenses/{id}`)**: Partner attempts to add a shared expense referencing a couple whose `status == 'archived'`. Must return `PERMISSION_DENIED`.
7. **Terminal State Re-opening (`UPDATE /couples/{coupleId}`)**: Former partner tries to flip `status` from `'archived'` back to `'active'`. Must return `PERMISSION_DENIED`.
8. **ID Poisoning (`CREATE /expenses/<200-char-invalid-id>`)**: Attacker submits a document ID with illegal characters or exceeding 128 chars. Must return `PERMISSION_DENIED`.
9. **Timestamp Backdating (`CREATE /expenses/{id}`)**: Attacker sends a forged past timestamp instead of `request.time` for `createdAt`. Must return `PERMISSION_DENIED`.
10. **Value Poisoning on Update (`UPDATE /budgets/{id}`)**: Owner updates `monthlyLimit` to a negative number or string. Must return `PERMISSION_DENIED`.
11. **Partner Personal Tampering (`UPDATE /expenses/{personalExpenseId}`)**: Partner B (who has read-only `sharedViewerUid` access) tries to edit or delete Partner A's personal expense. Must return `PERMISSION_DENIED`.
12. **Unbounded Array / Resource Exhaustion (`UPDATE /savingsGoals/{id}`)**: User attempts to write >100 contributions or a 2,000-character title string. Must return `PERMISSION_DENIED`.
13. **Post-Disconnect Stale Partner Read (`GET /expenses/{personalExpenseId}`)**: Former partner attempts to read a personal expense whose `sharedViewerUid` has not yet been cleared after the couple was archived. Must return `PERMISSION_DENIED`.
14. **Invite Code Hijack (`UPDATE /coupleCodes/{code}`)**: Attacker points another user's unclaimed invite code `activeCoupleId` to a pre-existing couple document without creating a valid couple for that code. Must return `PERMISSION_DENIED`.
15. **Expense Split Poisoning (`CREATE /expenses/{id}`)**: Partner submits negative or non-numeric values or unauthorized UIDs in `splits` to corrupt settlement balances. Must return `PERMISSION_DENIED`.

