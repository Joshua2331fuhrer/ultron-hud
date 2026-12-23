# ULTRON Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`cards`, `transcripts`) belongs strictly to the authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. Users cannot list the top-level `/users` collection or read/write any other user's profile, HUD cards, or transcripts.
3. Document IDs (`userId`, `cardId`, `entryId`) must satisfy `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
4. `ownerId`, `uid`, `id`, and `createdAt` are immutable once created. `createdAt` and `updatedAt` must equal `request.time`.
5. No shadow/unlisted keys are allowed on create (`keys().hasAll` + `keys().hasOnly`) or update (`affectedKeys().hasOnly`).
6. String fields enforce strict length bounds matching `firebase-blueprint.json`.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Unauthenticated read on `/users/u1`**: Missing auth -> `PERMISSION_DENIED`.
2. **Cross-user profile read (`/users/u2` as `u1`)**: `uid != userId` -> `PERMISSION_DENIED`.
3. **Unverified email write (`/users/u1` with `email_verified: false`)**: Fails verified check -> `PERMISSION_DENIED`.
4. **Top-level `/users` collection list**: `allow list: if false` -> `PERMISSION_DENIED`.
5. **Shadow field on profile create (`{ uid, ..., isAdmin: true }`)**: Rejected by `keys().hasOnly(...)` -> `PERMISSION_DENIED`.
6. **Forged `createdAt` timestamp (`new Date(0)` instead of `request.time`)**: Rejected by `incoming().createdAt == request.time` -> `PERMISSION_DENIED`.
7. **ID poisoning (`cardId = "a".repeat(200)` or `"../bad"`)**: Rejected by `isValidId(cardId)` -> `PERMISSION_DENIED`.
8. **Cross-user `ownerId` spoofing on card create (`ownerId: "victim"`)**: Rejected by `incoming().ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
9. **Mutating immutable `ownerId` or `createdAt` on card update**: Rejected by immutability and `affectedKeys().hasOnly(...)` -> `PERMISSION_DENIED`.
10. **Payload size DoS (`title` > 200 chars or `text` > 8000 chars)**: Rejected by `.size()` bounds -> `PERMISSION_DENIED`.
11. **Invalid enum (`hudMode: "root_god_mode"` or `speaker: "admin"`)**: Rejected by `in [...]` allowlist -> `PERMISSION_DENIED`.
12. **Subcollection `list` attempt by another user (`/users/u2/cards` as `u1`)**: Rejected by `isOwner(userId) && resource.data.ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
