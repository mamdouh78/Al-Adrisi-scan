# Security Specification — Al-Idrisi Scan Firestore Rules

## 1. Data Invariants
1. Every document under `/users/{userId}` contains private PII (`email`, `displayName`, `photoURL`) and may ONLY be read, created, updated, or deleted when `request.auth != null`, `request.auth.uid == userId`, and `request.auth.token.email_verified == true`.
2. Every document under `/users/{userId}/syncedDocs/{docId}` belongs strictly to the parent user `/users/{userId}` (`exists(/databases/$(database)/documents/users/$(userId))`), and its `ownerId` MUST match `request.auth.uid`.
3. `createdAt` and `updatedAt` timestamps MUST equal `request.time` on creation, and `createdAt` + `uid` + `ownerId` MUST remain immutable on updates.
4. All IDs (`userId`, `docId`, `uid`, `ownerId`) MUST match `^[a-zA-Z0-9_\\-]+$` and stay `<= 128` characters.

## 2. Dirty Dozen Attack Payloads (Must All Yield PERMISSION_DENIED)
1. Unauthenticated read of `/users/{userId}`.
2. Unauthenticated write to `/users/{userId}/syncedDocs/{docId}`.
3. User A reading User B's `/users/{userB}` profile (PII leak).
4. User A listing User B's `/users/{userB}/syncedDocs`.
5. Unverified email account (`email_verified == false`) attempting profile creation.
6. Spoofed `uid` or `ownerId` inside incoming payload (`uid != request.auth.uid`).
7. Shadow field injection (`isAdmin: true` or `role: 'admin'`) during create or update.
8. Oversized string DoS (`displayName` > 160 chars or `name` > 255 chars).
9. Invalid format/status enum (`format: 'exe'`).
10. Backdated/forged `createdAt` or `updatedAt` (`createdAt != request.time`).
11. Mutating immutable `createdAt` or `ownerId` during `update`.
12. Creating a `/users/{userId}/syncedDocs/{docId}` record with invalid `docId` characters (`../hack`) or >128 chars.
