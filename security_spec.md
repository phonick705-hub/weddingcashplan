# Security Specification (Phase 0)

## 1. Data Invariants
1. Every `WeddingPlanner` document must be owned by an authenticated, email-verified user (`ownerUid == request.auth.uid`, `ownerEmail == request.auth.token.email.lower()`), and `ownerEmail` must always remain inside `memberEmails`.
2. `memberEmails` is strictly bounded to at most 10 entries to avoid unbounded array growth, and only the `ownerUid` can add or remove co-managers or delete the planner.
3. Co-managers (`request.auth.token.email.lower() in resource.data.memberEmails`) may update planner financial settings (`coupleTitle`, `weddingDate`, `timelineStart`, `timelineEnd`, `initialSavings`, `monthlyLivingExpense`, `husbandSalary`, `husbandOtherIncome`, `wifeSalary`, `wifeOtherIncome`, `weddingGiftAmount`, `weddingGiftMonth`, `weddingGiftInstallments`, `categoryBudgets`, `updatedAt`), but may never alter `ownerUid`, `ownerEmail`, `memberEmails`, or `createdAt`.
4. Every `WeddingExpenseItem` in `/planners/{plannerId}/items/{itemId}` inherits access strictly from its parent `/planners/{plannerId}` via `get()` (Master Gate). Removing a co-manager from `memberEmails` immediately revokes subcollection read/write access.
5. All string fields enforce explicit `.size()` bounds; all IDs match `^[a-zA-Z0-9_\-]+$`; all server timestamps (`createdAt`, `updatedAt`) must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Read/Write**: Attempt `get`/`create` on `/planners/{plannerId}` without auth (`request.auth == null`) -> `PERMISSION_DENIED`.
2. **Unverified Email Spoofing**: Authenticated user with `email_verified: false` tries to create or read a planner -> `PERMISSION_DENIED`.
3. **Owner UID Spoofing on Create**: User A creates `/planners/p1` with `ownerUid: "userB"` -> `PERMISSION_DENIED`.
4. **Non-Member List / Get Scraping**: User C (not in `memberEmails`) queries `/planners` or reads `/planners/p1` -> `PERMISSION_DENIED`.
5. **Co-Manager Privilege Escalation (Member Hijack)**: Co-manager updates `memberEmails` to remove the owner or add strangers -> `PERMISSION_DENIED`.
6. **Co-Manager Owner Transfer**: Co-manager attempts to overwrite `ownerUid` or `ownerEmail` -> `PERMISSION_DENIED`.
7. **Shadow Ghost Field Injection**: Member writes `isAdmin: true` or `ghostField: 123` on `WeddingPlanner` or `WeddingExpenseItem` -> `PERMISSION_DENIED`.
8. **Path ID Poisoning**: Member creates `/planners/bad..id/items/item1` or >128 char ID -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Member creates item with `updatedAt` in the past instead of `request.time` -> `PERMISSION_DENIED`.
10. **Negative Cost / Oversized Installment**: Member creates item with `totalCost: -5000` or `installments: 999` -> `PERMISSION_DENIED`.
11. **Type Poisoning on Item Category/PaymentMethod**: Member sets `paymentMethod: "crypto"` or `name` length 500 chars -> `PERMISSION_DENIED`.
12. **Unbounded `memberEmails` Array**: Owner tries to push 15 emails into `memberEmails` -> `PERMISSION_DENIED`.
