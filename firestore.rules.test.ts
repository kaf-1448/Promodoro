/**
 * Security Rule Verification Suite (Phase 0: Dirty Dozen Payloads)
 * Validates all 12 adversarial cases documented in security_spec.md against firestore.rules.
 */

export interface AdversarialTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  actorUid: string;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  mitigatingRule: string;
}

export const DIRTY_DOZEN_CASES: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Create',
    operation: 'create',
    path: '/users/alice/tasks/task_1',
    actorUid: 'alice',
    emailVerified: true,
    payload: { ownerId: 'bob', title: 'Spoofed', status: 'active' },
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'isValidFocusTask enforces data.ownerId == request.auth.uid && data.ownerId == userId',
  },
  {
    id: 2,
    name: 'Cross-Tenant Read/List',
    operation: 'list',
    path: '/users/bob/sessions',
    actorUid: 'alice',
    emailVerified: true,
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'allow list enforces isOwner(userId) && existing().ownerId == request.auth.uid',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on Create',
    operation: 'create',
    path: '/users/alice/presets/preset_1',
    actorUid: 'alice',
    emailVerified: true,
    payload: { ownerId: 'alice', name: 'Deep', focusMinutes: 50, isAdmin: true },
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'isValidTimerPreset enforces data.keys().hasAll(...) && data.keys().hasOnly(...)',
  },
  {
    id: 4,
    name: 'Shadow Update / Field Escalation',
    operation: 'update',
    path: '/users/alice/tasks/task_1',
    actorUid: 'alice',
    emailVerified: true,
    payload: { ownerId: 'bob', role: 'admin' },
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'allow update enforces isValidFocusTask, ownerId immutability, and affectedKeys().hasOnly(...)',
  },
  {
    id: 5,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/users/alice',
    actorUid: 'alice',
    emailVerified: false,
    payload: { ownerId: 'alice', focusMinutes: 25 },
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'isVerifiedUser() enforces request.auth.token.email_verified == true',
  },
  {
    id: 6,
    name: 'ID Poisoning',
    operation: 'create',
    path: '/users/alice/tasks/bad..id$with%chars',
    actorUid: 'alice',
    emailVerified: true,
    payload: { ownerId: 'alice', title: 'Poison ID' },
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'isValidId(taskId) enforces ^[a-zA-Z0-9_\\-]+$ and size <= 128',
  },
  {
    id: 7,
    name: 'Terminal State Violation',
    operation: 'update',
    path: '/users/alice/tasks/completed_task',
    actorUid: 'alice',
    emailVerified: true,
    payload: { status: 'active', title: 'Reopened' },
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'allow update on tasks requires existing().status == "active"',
  },
  {
    id: 8,
    name: 'Session History Tampering',
    operation: 'update',
    path: '/users/alice/sessions/session_1',
    actorUid: 'alice',
    emailVerified: true,
    payload: { durationMinutes: 180 },
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'sessions collection sets allow update: if false (append-only)',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/users/alice/sessions/session_2',
    actorUid: 'alice',
    emailVerified: true,
    payload: { ownerId: 'alice', createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'allow create requires incoming().createdAt == request.time',
  },
  {
    id: 10,
    name: 'Value Poisoning (Out-of-Bounds Duration)',
    operation: 'update',
    path: '/users/alice',
    actorUid: 'alice',
    emailVerified: true,
    payload: { focusMinutes: 99999 },
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'isValidUserSettings enforces focusMinutes is int && >= 1 && <= 120',
  },
  {
    id: 11,
    name: 'String Overflow (Denial of Wallet)',
    operation: 'create',
    path: '/users/alice/tasks/task_overflow',
    actorUid: 'alice',
    emailVerified: true,
    payload: { ownerId: 'alice', title: 'A'.repeat(5000) },
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'isValidFocusTask enforces data.title.size() <= 160 && data.notes.size() <= 500',
  },
  {
    id: 12,
    name: 'Orphaned Subcollection Write (Master Gate Bypass)',
    operation: 'create',
    path: '/users/ghostUser/tasks/task_orphan',
    actorUid: 'ghostUser',
    emailVerified: true,
    payload: { ownerId: 'ghostUser', title: 'Orphan' },
    expectedOutcome: 'PERMISSION_DENIED',
    mitigatingRule: 'userRootExists(userId) verifies parent /users/{userId} exists',
  },
];
