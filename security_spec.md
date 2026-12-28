# Cadence Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}` and its subcollections (`presets`, `categories`, `tasks`, `sessions`) is readable and writable exclusively by the authenticated, email-verified user whose `request.auth.uid == userId` and `data.ownerId == request.auth.uid`.
2. **Master Gate Parent Existence**: No subcollection document (`presets`, `categories`, `tasks`, `sessions`) may be created unless the parent `/users/{userId}` document already exists.
3. **Zero PII Exposure**: `/users/{userId}` stores only timer preferences (no email, phone, or address) and is strictly restricted to `isOwner(userId)` — never blanket `isSignedIn()`.
4. **Immutable Temporal & Identity Fields**: `ownerId` and `createdAt` can never be altered after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create/update.
5. **Terminal State Locking**: Once a `FocusTask` transitions to `status: 'completed'`, it cannot be updated further (completed tasks are locked records; they may only be read or deleted). `FocusSession` documents are append-only (`allow update: if false`).
6. **Strict Schema & Size Guards**: Every string is bounded by `maxLength` and every numeric range is bounded to prevent resource exhaustion or shadow fields (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Create**: User `alice` tries to create `/users/alice/tasks/t1` with `ownerId: "bob"`.
2. **Cross-Tenant Read/List**: User `alice` tries to `get` or `list` `/users/bob/sessions`.
3. **Shadow Field Injection on Create**: User `alice` creates `/users/alice/presets/p1` including an undeclared ghost field `isAdmin: true`.
4. **Shadow Update / Field Escalation**: User `alice` updates `/users/alice/tasks/t1` attempting to mutate `ownerId` or add `role: "admin"`.
5. **Unverified Email Write**: Authenticated user with `email_verified: false` tries to create `/users/alice`.
6. **ID Poisoning**: User `alice` creates `/users/alice/tasks/bad..id$with%chars` or a 200-char document ID.
7. **Terminal State Violation**: User `alice` attempts to update a task whose `existing().status == 'completed'`.
8. **Session History Tampering**: User `alice` attempts to `update` an already-logged `/users/alice/sessions/s1` to inflate `durationMinutes`.
9. **Client Timestamp Forgery**: User `alice` creates `/users/alice/sessions/s1` with a backdated `createdAt` timestamp instead of `serverTimestamp()`.
10. **Value Poisoning (Out-of-Bounds Duration)**: User `alice` updates `/users/alice` with `focusMinutes: 99999` or `focusMinutes: "twenty"`.
11. **String Overflow (Denial of Wallet)**: User `alice` creates `/users/alice/tasks/t2` with a 5,000-character `title` or `notes` field.
12. **Orphaned Subcollection Write (Master Gate Bypass)**: User `alice` tries to create `/users/alice/tasks/t3` before parent `/users/alice` exists.
