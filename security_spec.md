# DuoSpend Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: `users/{uid}` holds email and personal settings and is strictly readable/writable ONLY by `request.auth.uid == uid`. `allow list` is permanently denied on `users` and `coupleCodes`.
2. **Master Gate on Shared Resources**: Every write (`create`, `update`, `delete`) to a shared `expense`, `settlement`, `budget`, or `savingsGoal` MUST verify via `get(/databases/$(database)/documents/couples/$(coupleId))` that the couple exists, `request.auth.uid in couple.data.partnerUids`, and `couple.data.status == 'active'`.
3. **Terminal Archive State Locking**: Once `couples/{coupleId}.status` transitions to `'archived'`, NO further writes to that couple or any of its shared `expenses`, `settlements`, `budgets`, or `savingsGoals` are permitted. Both former partners retain read-only access for historical review and CSV/PDF export.
4. **Personal Privacy by Default**: Personal `expenses`, `budgets`, and `savingsGoals` are readable only by `ownerUid`, or by `sharedViewerUid` when explicitly set by the owner. A partner can never modify or delete another user's personal records.
5. **Verified Identity & Strict Timestamps**: All writes require `request.auth != null && request.auth.token.email_verified == true`. All `createdAt` and `updatedAt` timestamps must match `request.time` via `serverTimestamp()`, and `createdAt` is immutable on update.
6. **Zero `get()` in `allow list`**: List queries are strictly bounded by evaluating `resource.data` (`ownerUid`, `sharedViewerUid`, or `partnerUids`) without per-document `get()` lookups.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **PII Stalking (`GET /users/partnerUid`)**: Authenticated User B attempts to read User A's profile document containing email. Must return `PERMISSION_DENIED`.
2. **Invite Code Scraping (`LIST /coupleCodes`)**: Authenticated attacker lists `coupleCodes` collection to harvest active codes. Must return `PERMISSION_DENIED`.
3. **Shadow Field Injection (`CREATE /users/{uid}`)**: Authenticated user injects undocumented field `isAdmin: true` into profile creation. Must return `PERMISSION_DENIED`.
4. **Unverified Email Write (`CREATE /expenses/{id}`)**: User with `email_verified: false` tries to create a personal expense. Must return `PERMISSION_DENIED`.
5. **Identity Spoofing (`CREATE /expenses/{id}`)**: User B creates a personal expense claiming `ownerUid: userA`. Must return `PERMISSION_DENIED`.
6. **Archived Couple Mutation (`CREATE /expenses/{id}`)**: Partner attempts to add a shared expense referencing a couple whose `status == 'archived'`. Must return `PERMISSION_DENIED`.
7. **Terminal State Re-opening (`UPDATE /couples/{coupleId}`)**: Former partner tries to flip `status` from `'archived'` back to `'active'`. Must return `PERMISSION_DENIED`.
8. **ID Poisoning (`CREATE /expenses/<200-char-invalid-id>`)**: Attacker submits a document ID with illegal characters or exceeding 128 chars. Must return `PERMISSION_DENIED`.
9. **Timestamp Backdating (`CREATE /expenses/{id}`)**: Attacker sends a forged past timestamp instead of `request.time` for `createdAt`. Must return `PERMISSION_DENIED`.
10. **Value Poisoning on Update (`UPDATE /budgets/{id}`)**: Owner updates `monthlyLimit` to a negative number or string. Must return `PERMISSION_DENIED`.
11. **Partner Personal Tampering (`UPDATE /expenses/{personalExpenseId}`)**: Partner B (who has read-only `sharedViewerUid` access) tries to edit or delete Partner A's personal expense. Must return `PERMISSION_DENIED`.
12. **Unbounded Array / Resource Exhaustion (`UPDATE /savingsGoals/{id}`)**: User attempts to write >100 contributions or a 2,000-character title string. Must return `PERMISSION_DENIED`.
