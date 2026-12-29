import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CashflowSettings,
  PayerType,
  PaymentMethod,
  WeddingCategory,
  WeddingExpenseItem,
} from '../types/wedding';
import { DEFAULT_SETTINGS } from '../data/initialData';
import { migrateCategoryBudgets, migrateLegacyCategory } from '../utils/calculations';

export function sanitizePayer(val: unknown): PayerType {
  return val === 'groom' || val === 'bride' || val === 'joint' ? val : 'joint';
}

export function sanitizePaymentMethod(val: unknown): PaymentMethod {
  if (val === 'cash' || val === 'point' || val === 'service' || val === 'gift' || val === 'card') {
    return val;
  }
  return 'card';
}

export interface CloudPlannerDoc extends CashflowSettings {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  memberEmails: string[];
}

export function sortExpenseItems(list: WeddingExpenseItem[]): WeddingExpenseItem[] {
  const getOrderKey = (id: string): [number, number, string] => {
    const templateMatch = /^w-(\d+)$/.exec(id);
    if (templateMatch) {
      return [0, Number(templateMatch[1]), id];
    }
    const createdMatch = /^w-(\d+)-/.exec(id);
    if (createdMatch) {
      return [1, Number(createdMatch[1]), id];
    }
    return [2, 0, id];
  };

  return [...list].sort((a, b) => {
    const aHasOrder = typeof a.sortOrder === 'number' && Number.isFinite(a.sortOrder);
    const bHasOrder = typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder);
    if (aHasOrder && bHasOrder && a.sortOrder !== b.sortOrder) {
      return (a.sortOrder as number) - (b.sortOrder as number);
    }
    if (aHasOrder !== bHasOrder) {
      return aHasOrder ? -1 : 1;
    }
    const ka = getOrderKey(a.id);
    const kb = getOrderKey(b.id);
    if (ka[0] !== kb[0]) return ka[0] - kb[0];
    if (ka[1] !== kb[1]) return ka[1] - kb[1];
    return ka[2].localeCompare(kb[2]);
  });
}

function sanitizeCategoryBudgets(
  budgets: Partial<Record<string, number>> | undefined
): Record<WeddingCategory, number> {
  return migrateCategoryBudgets(
    budgets as Record<string, unknown> | undefined,
    DEFAULT_SETTINGS.categoryBudgets
  );
}

function sanitizePlannerSettings(settings: CashflowSettings) {
  return {
    coupleTitle: (settings.coupleTitle || '우리의 결혼 준비').trim().slice(0, 100) || '우리의 결혼 준비',
    weddingDate: /^\d{4}-\d{2}-\d{2}$/.test(settings.weddingDate || '')
      ? settings.weddingDate
      : '',
    timelineStart: /^\d{4}-\d{2}$/.test(settings.timelineStart || '')
      ? settings.timelineStart
      : DEFAULT_SETTINGS.timelineStart,
    timelineEnd: /^\d{4}-\d{2}$/.test(settings.timelineEnd || '')
      ? settings.timelineEnd
      : DEFAULT_SETTINGS.timelineEnd,
    initialSavings: Math.max(0, Math.round(Number(settings.initialSavings) || 0)),
    monthlyLivingExpense: Math.max(0, Math.round(Number(settings.monthlyLivingExpense) || 0)),
    husbandSalary: Math.max(0, Math.round(Number(settings.husbandSalary) || 0)),
    husbandOtherIncome: Math.max(0, Math.round(Number(settings.husbandOtherIncome) || 0)),
    wifeSalary: Math.max(0, Math.round(Number(settings.wifeSalary) || 0)),
    wifeOtherIncome: Math.max(0, Math.round(Number(settings.wifeOtherIncome) || 0)),
    weddingGiftAmount: Math.max(0, Math.round(Number(settings.weddingGiftAmount) || 0)),
    weddingGiftMonth: /^\d{4}-\d{2}$/.test(settings.weddingGiftMonth || '')
      ? settings.weddingGiftMonth
      : '',
    weddingGiftInstallments: Math.max(
      1,
      Math.min(12, Math.round(Number(settings.weddingGiftInstallments) || 1))
    ),
    categoryBudgets: sanitizeCategoryBudgets(settings.categoryBudgets),
  };
}

function sanitizeExpenseItem(item: WeddingExpenseItem, userUid: string) {
  const cleanOverrides: Record<string, number> = {};
  if (item.monthlyOverrides && typeof item.monthlyOverrides === 'object') {
    Object.entries(item.monthlyOverrides)
      .slice(0, 60)
      .forEach(([k, v]) => {
        if (/^\d{4}-\d{2}$/.test(k)) {
          cleanOverrides[k] = Math.max(
            -1000000000,
            Math.min(10000000000, Math.round(Number(v) || 0))
          );
        }
      });
  }

  const basePayload: Record<string, unknown> = {
    name: (item.name || '항목').trim().slice(0, 100) || '항목',
    category: migrateLegacyCategory(item.category, item.name, item.groupName),
    paymentMethod: sanitizePaymentMethod(item.paymentMethod),
    isInstallment: item.paymentMethod === 'card' ? Boolean(item.isInstallment) : false,
    installments:
      item.paymentMethod === 'card' && item.isInstallment
        ? Math.max(2, Math.min(36, Math.round(Number(item.installments) || 2)))
        : 1,
    cashReceipt: item.paymentMethod === 'cash' ? Boolean(item.cashReceipt) : false,
    totalCost: Math.max(
      -1000000000,
      Math.min(10000000000, Math.round(Number(item.totalCost) || 0))
    ),
    startMonth: /^\d{4}-\d{2}$/.test(item.startMonth || '') ? item.startMonth : '',
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate || '') ? item.dueDate : '',
    completed: Boolean(item.completed),
    notes: (item.notes || '').trim().slice(0, 500),
    groupName: (item.groupName || '').trim().slice(0, 40),
    payer: sanitizePayer(item.payer),
    updatedBy: userUid,
    updatedAt: serverTimestamp(),
  };

  if (typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder)) {
    basePayload.sortOrder = Math.max(0, Math.min(100000, Math.round(item.sortOrder)));
  }

  if (Object.keys(cleanOverrides).length > 0) {
    basePayload.monthlyOverrides = cleanOverrides;
  }

  return basePayload;
}

export function subscribeUserPlanners(
  userEmail: string,
  onPlanners: (planners: CloudPlannerDoc[]) => void,
  onError?: (err: Error) => void
) {
  const normalized = userEmail.trim().toLowerCase();
  const path = 'planners';
  const q = query(collection(db, path), where('memberEmails', 'array-contains', normalized));

  return onSnapshot(
    q,
    (snap) => {
      const list: CloudPlannerDoc[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerUid: String(data.ownerUid || ''),
          ownerEmail: String(data.ownerEmail || ''),
          memberEmails: Array.isArray(data.memberEmails) ? data.memberEmails : [],
          coupleTitle: String(data.coupleTitle || DEFAULT_SETTINGS.coupleTitle),
          weddingDate: String(data.weddingDate || ''),
          timelineStart: String(data.timelineStart || DEFAULT_SETTINGS.timelineStart),
          timelineEnd: String(data.timelineEnd || DEFAULT_SETTINGS.timelineEnd),
          initialSavings: Number(data.initialSavings || 0),
          monthlyLivingExpense: Number(data.monthlyLivingExpense || 0),
          husbandSalary: Number(data.husbandSalary || 0),
          husbandOtherIncome: Number(data.husbandOtherIncome || 0),
          wifeSalary: Number(data.wifeSalary || 0),
          wifeOtherIncome: Number(data.wifeOtherIncome || 0),
          weddingGiftAmount: Number(data.weddingGiftAmount || 0),
          weddingGiftMonth: String(data.weddingGiftMonth || ''),
          weddingGiftInstallments: Number(data.weddingGiftInstallments || 1),
          categoryBudgets: sanitizeCategoryBudgets(data.categoryBudgets),
        };
      });
      onPlanners(list);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribePlannerItems(
  plannerId: string,
  onItems: (items: WeddingExpenseItem[]) => void,
  onError?: (err: Error) => void
) {
  const path = `planners/${plannerId}/items`;
  return onSnapshot(
    collection(db, path),
    (snap) => {
      const list: WeddingExpenseItem[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          category: migrateLegacyCategory(
            data.category,
            String(data.name || ''),
            typeof data.groupName === 'string' ? data.groupName : ''
          ),
          paymentMethod: sanitizePaymentMethod(data.paymentMethod),
          isInstallment: Boolean(data.isInstallment),
          installments: Math.max(1, Number(data.installments) || 1),
          cashReceipt: Boolean(data.cashReceipt),
          totalCost: Number(data.totalCost || 0),
          startMonth: String(data.startMonth || ''),
          monthlyOverrides:
            data.monthlyOverrides && typeof data.monthlyOverrides === 'object'
              ? data.monthlyOverrides
              : undefined,
          dueDate: String(data.dueDate || ''),
          completed: Boolean(data.completed),
          notes: String(data.notes || ''),
          groupName: typeof data.groupName === 'string' ? data.groupName : '',
          sortOrder:
            typeof data.sortOrder === 'number' && Number.isFinite(data.sortOrder)
              ? data.sortOrder
              : undefined,
          payer: sanitizePayer(data.payer),
        };
      });
      onItems(sortExpenseItems(list));
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createPersonalPlanner(
  user: User,
  seedSettings: CashflowSettings,
  seedItems: WeddingExpenseItem[]
): Promise<string> {
  const email = (user.email || '').trim().toLowerCase();
  if (!email) throw new Error('Verified Google email is required');

  const plannerId = `planner_${user.uid}`;
  const plannerPath = `planners/${plannerId}`;
  try {
    const plannerRef = doc(db, 'planners', plannerId);

    // Create the parent planner document first so subcollection security rules
    // checking exists(/planners/$(plannerId)) pass when seeding items.
    await setDoc(plannerRef, {
      ownerUid: user.uid,
      ownerEmail: email,
      memberEmails: [email],
      ...sanitizePlannerSettings(seedSettings),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (seedItems.length > 0) {
      const batch = writeBatch(db);
      seedItems.forEach((item, index) => {
        const safeId = /^[a-zA-Z0-9_-]+$/.test(item.id)
          ? item.id
          : `w-${Date.now()}-${index}`;
        const itemRef = doc(db, 'planners', plannerId, 'items', safeId);
        batch.set(itemRef, sanitizeExpenseItem(item, user.uid));
      });
      await batch.commit();
    }

    return plannerId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, plannerPath);
  }
}

export async function updatePlannerSettings(
  plannerId: string,
  settings: CashflowSettings
): Promise<void> {
  const path = `planners/${plannerId}`;
  try {
    await updateDoc(doc(db, 'planners', plannerId), {
      ...sanitizePlannerSettings(settings),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePlannerCoManagers(
  plannerId: string,
  ownerEmail: string,
  coManagerEmails: string[]
): Promise<void> {
  const path = `planners/${plannerId}`;
  const normalizedOwner = ownerEmail.trim().toLowerCase();
  const unique = Array.from(
    new Set([
      normalizedOwner,
      ...coManagerEmails
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e && e !== normalizedOwner),
    ])
  ).slice(0, 10);

  try {
    await updateDoc(doc(db, 'planners', plannerId), {
      memberEmails: unique,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertPlannerItem(
  plannerId: string,
  item: WeddingExpenseItem,
  userUid: string
): Promise<void> {
  const safeId = /^[a-zA-Z0-9_-]+$/.test(item.id)
    ? item.id
    : `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const path = `planners/${plannerId}/items/${safeId}`;
  try {
    await setDoc(doc(db, 'planners', plannerId, 'items', safeId), sanitizeExpenseItem(item, userUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePlannerItemFromCloud(
  plannerId: string,
  itemId: string
): Promise<void> {
  const path = `planners/${plannerId}/items/${itemId}`;
  try {
    await deleteDoc(doc(db, 'planners', plannerId, 'items', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function replacePlannerItemsBatch(
  plannerId: string,
  nextItems: WeddingExpenseItem[],
  userUid: string
): Promise<void> {
  const path = `planners/${plannerId}/items`;
  try {
    const existingSnap = await getDocs(collection(db, path));
    const prepared = nextItems.map((item, idx) => {
      const safeId = /^[a-zA-Z0-9_-]+$/.test(item.id)
        ? item.id
        : `w-${Date.now()}-${idx}`;
      return { safeId, payload: sanitizeExpenseItem(item, userUid) };
    });

    const nextIdSet = new Set(prepared.map((p) => p.safeId));
    const ops: Array<() => { type: 'delete'; ref: ReturnType<typeof doc> } | { type: 'set'; ref: ReturnType<typeof doc>; payload: Record<string, unknown> }> = [];

    // Only delete documents not present in nextItems; existing IDs are overwritten in-place via set()
    // because Firestore WriteBatch forbids deleting and setting the same document path in one batch.
    existingSnap.docs.forEach((d) => {
      if (!nextIdSet.has(d.id)) {
        ops.push(() => ({ type: 'delete', ref: d.ref }));
      }
    });

    prepared.forEach(({ safeId, payload }) => {
      ops.push(() => ({ type: 'set', ref: doc(db, path, safeId), payload }));
    });

    const CHUNK_SIZE = 450;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const slice = ops.slice(i, i + CHUNK_SIZE);
      slice.forEach((makeOp) => {
        const op = makeOp();
        if (op.type === 'delete') {
          batch.delete(op.ref);
        } else {
          batch.set(op.ref, op.payload);
        }
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function zeroPlannerItemAmountsBatch(
  plannerId: string,
  zeroedItems: WeddingExpenseItem[],
  userUid: string
): Promise<void> {
  return updatePlannerItemsBatch(plannerId, zeroedItems, userUid);
}

export async function updatePlannerItemsBatch(
  plannerId: string,
  nextItems: WeddingExpenseItem[],
  userUid: string
): Promise<void> {
  const path = `planners/${plannerId}/items`;
  try {
    const CHUNK_SIZE = 450;
    for (let i = 0; i < nextItems.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const slice = nextItems.slice(i, i + CHUNK_SIZE);
      slice.forEach((item, idx) => {
        const safeId = /^[a-zA-Z0-9_-]+$/.test(item.id)
          ? item.id
          : `w-${Date.now()}-${i + idx}`;
        batch.set(doc(db, path, safeId), sanitizeExpenseItem(item, userUid));
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
