/**
 * Security Rule Verification Scenarios (mirrors Dirty Dozen in security_spec.md).
 * Designed for verification against the Firebase Rules Emulator / security audit.
 */
export interface RuleTestCase {
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_TESTS: RuleTestCase[] = [
  {
    name: '01. Unauthenticated read denied',
    operation: 'get',
    path: '/planners/planner_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '02. Unverified email create denied',
    operation: 'create',
    path: '/planners/planner_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '03. Owner UID spoofing on create denied',
    operation: 'create',
    path: '/planners/planner_1',
    expected: 'PERMISSION_DENIED',
    payload: { ownerUid: 'victim_uid' },
  },
  {
    name: '04. Non-member get denied',
    operation: 'get',
    path: '/planners/planner_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '05. Co-manager modifying memberEmails denied',
    operation: 'update',
    path: '/planners/planner_1',
    expected: 'PERMISSION_DENIED',
    payload: { memberEmails: ['attacker@gmail.com'] },
  },
  {
    name: '06. Co-manager modifying ownerUid denied',
    operation: 'update',
    path: '/planners/planner_1',
    expected: 'PERMISSION_DENIED',
    payload: { ownerUid: 'attacker_uid' },
  },
  {
    name: '07. Shadow ghost field injection denied',
    operation: 'create',
    path: '/planners/planner_1/items/item_1',
    expected: 'PERMISSION_DENIED',
    payload: { ghostField: true },
  },
  {
    name: '08. Invalid document ID poisoning denied',
    operation: 'create',
    path: '/planners/planner_1/items/invalid$id',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '09. Client-forged timestamp denied',
    operation: 'create',
    path: '/planners/planner_1/items/item_1',
    expected: 'PERMISSION_DENIED',
    payload: { updatedAt: '2020-01-01T00:00:00Z' },
  },
  {
    name: '10. Negative cost / out-of-range installments denied',
    operation: 'create',
    path: '/planners/planner_1/items/item_1',
    expected: 'PERMISSION_DENIED',
    payload: { totalCost: -1000, installments: 99 },
  },
  {
    name: '11. Invalid paymentMethod enum denied',
    operation: 'create',
    path: '/planners/planner_1/items/item_1',
    expected: 'PERMISSION_DENIED',
    payload: { paymentMethod: 'crypto' },
  },
  {
    name: '12. Over-sized memberEmails array (>10) denied',
    operation: 'update',
    path: '/planners/planner_1',
    expected: 'PERMISSION_DENIED',
    payload: { memberEmails: Array.from({ length: 12 }, (_, i) => `u${i}@gmail.com`) },
  },
];
