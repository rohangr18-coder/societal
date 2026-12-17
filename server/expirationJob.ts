import { getMessaging } from 'firebase-admin/messaging';
import { getAdminApp, adminDb, isCredentialOrPermissionError } from './firebaseAdmin.js';
import { deleteCloudinaryDonationImageByUrl } from './cloudinaryUpload.js';
import { isDonationExpired } from '../src/utils/foodSafety.js';

export interface ExpirationScanResult {
  success: boolean;
  scannedCount: number;
  expiredCount: number;
  expiredDonationIds: string[];
  purgedCount: number;
  purgedDonationIds: string[];
  timestamp: string;
  durationMs: number;
  error?: string;
}

export interface ExpirationJobStatus {
  isRunning: boolean;
  intervalMs: number;
  lastRunAt: string | null;
  lastScannedCount: number;
  lastExpiredCount: number;
  totalExpiredCount: number;
  totalPurgedCount: number;
  lastError: string | null;
}

let cronIntervalHandle: NodeJS.Timeout | null = null;
let currentIntervalMs = 60 * 1000; // Default: scan every 60 seconds (1 minute)
let lastRunTimestamp: string | null = null;
let lastScannedCount = 0;
let lastExpiredCount = 0;
let totalExpiredCount = 0;
let totalPurgedCount = 0;
let lastError: string | null = null;

/**
 * Deletes all stored records associated with an expired donation:
 * - donations/{donationId}/private/* subcollection (pickupAddress, donorPhone)
 * - verifications/{donationId}
 * - trackingSessions/{donationId}
 * - stale collection/assignment notifications for this donationId
 * - Cloudinary image asset (best effort)
 * - donations/{donationId} document itself
 */
export async function purgeExpiredDonationRecords(
  firestore: FirebaseFirestore.Firestore,
  docSnap: FirebaseFirestore.DocumentSnapshot,
  expirationCheck: ReturnType<typeof isDonationExpired>,
  nowIso: string,
  options?: { notifyParticipants?: boolean }
): Promise<void> {
  const data = docSnap.data() || {};
  const donationId = docSnap.id;
  const shouldNotify = options?.notifyParticipants !== false && data.status !== 'expired';

  // 1. Release volunteer active assignment if courier was assigned
  if (data.assignedVolunteerId) {
    try {
      const volRef = firestore.collection('volunteerProfiles').doc(data.assignedVolunteerId);
      const volSnap = await volRef.get();
      if (volSnap.exists && volSnap.data()?.activeAssignmentId === donationId) {
        await volRef.update({
          activeAssignmentId: '',
          isAvailable: true,
          updatedAt: nowIso,
        });
      }
    } catch (volErr) {
      console.warn(`[Expiration Job] Could not release volunteer assignment ${data.assignedVolunteerId}:`, volErr);
    }
  }

  // 2. Notify original donor, assigned NGO, and assigned volunteer before purging stored food data
  if (shouldNotify && data.donorId) {
    try {
      const donorNotifRef = firestore.collection('notifications').doc();
      const thresholdFormatted = new Date(expirationCheck.effectiveSafeUntilMs).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });

      const donorNotif = {
        id: donorNotifRef.id,
        userId: data.donorId,
        recipientUserId: data.donorId,
        title: '⚠️ Food Safety Notice: Donation Expired',
        message: `Your donation "${data.foodName}" has passed its safe consumption threshold (${thresholdFormatted}). To protect food safety and privacy, its stored listing data has been removed.`,
        type: 'alert',
        link: '/dashboard',
        donationId,
        deadline: expirationCheck.effectiveSafeUntilIso,
        deliveryStatus: 'delivered',
        read: false,
        createdAt: nowIso,
      };

      await donorNotifRef.set(donorNotif);

      // Dispatch FCM Push Notification to Donor if configured
      try {
        const donorUserDoc = await firestore.collection('users').doc(data.donorId).get();
        if (donorUserDoc.exists) {
          const donorData = donorUserDoc.data();
          if (donorData?.pushNotificationsEnabled && (donorData?.fcmToken || Array.isArray(donorData?.fcmTokens))) {
            const tokens = donorData.fcmTokens || [donorData.fcmToken];
            const validTokens = tokens.filter((t: any) => typeof t === 'string' && t.length > 0);
            if (validTokens.length > 0) {
              await getMessaging(getAdminApp()).sendEachForMulticast({
                tokens: validTokens,
                notification: {
                  title: '⚠️ Food Safety: Donation Expired',
                  body: `"${data.foodName}" passed its safe consumption threshold and its listing was removed.`,
                },
                data: {
                  donationId,
                  url: '/dashboard',
                  type: 'donation_expired',
                },
              });
            }
          }
        }
      } catch (fcmErr) {
        console.warn(`[Expiration Job] FCM push notice to donor ${data.donorId}:`, fcmErr);
      }
    } catch (donorNotifErr) {
      console.warn(`[Expiration Job] Donor notification warning:`, donorNotifErr);
    }
  }

  if (shouldNotify && data.assignedNgoId) {
    try {
      const ngoNotifRef = firestore.collection('notifications').doc();
      await ngoNotifRef.set({
        id: ngoNotifRef.id,
        userId: data.assignedNgoId,
        recipientUserId: data.assignedNgoId,
        title: 'Donation Expired Before Pickup',
        message: `The food listing "${data.foodName}" reached its safe consumption threshold and its stored listing was removed.`,
        type: 'alert',
        link: '/dashboard',
        donationId,
        deliveryStatus: 'delivered',
        read: false,
        createdAt: nowIso,
      });
    } catch (ngoNotifErr) {
      console.warn(`[Expiration Job] NGO notification warning:`, ngoNotifErr);
    }
  }

  if (shouldNotify && data.assignedVolunteerId) {
    try {
      const volNotifRef = firestore.collection('notifications').doc();
      await volNotifRef.set({
        id: volNotifRef.id,
        userId: data.assignedVolunteerId,
        recipientUserId: data.assignedVolunteerId,
        title: 'Collection Assignment Cancelled',
        message: `Collection for "${data.foodName}" was cancelled and removed because the food reached its safe consumption deadline.`,
        type: 'alert',
        link: '/volunteer',
        donationId,
        deliveryStatus: 'delivered',
        read: false,
        createdAt: nowIso,
      });
    } catch (volNotifErr) {
      console.warn(`[Expiration Job] Volunteer notification warning:`, volNotifErr);
    }
  }

  // 3. Delete private contact subcollection docs (pickupAddress, donorPhone)
  try {
    const privateSnaps = await docSnap.ref.collection('private').get();
    for (const privDoc of privateSnaps.docs) {
      await privDoc.ref.delete();
    }
  } catch (privErr) {
    console.warn(`[Expiration Job] Could not delete private subcollection for ${donationId}:`, privErr);
  }

  // 4. Delete verification & live tracking docs for this expired donation
  await Promise.all([
    firestore.collection('verifications').doc(donationId).delete().catch(() => {}),
    firestore.collection('trackingSessions').doc(donationId).delete().catch(() => {}),
  ]);

  // 5. Remove stale collection/request/assignment notifications tied to the expired listing
  try {
    const staleNotifSnaps = await firestore
      .collection('notifications')
      .where('donationId', '==', donationId)
      .get();
    for (const notifDoc of staleNotifSnaps.docs) {
      const nData = notifDoc.data();
      if (['collection_request', 'request', 'assignment'].includes(String(nData?.type || ''))) {
        await notifDoc.ref.delete().catch(() => {});
      }
    }
  } catch (notifCleanErr) {
    console.warn(`[Expiration Job] Could not clean stale notifications for ${donationId}:`, notifCleanErr);
  }

  // 6. Best-effort cleanup of uploaded food image asset in Cloudinary
  if (data.imageUrl) {
    await deleteCloudinaryDonationImageByUrl(data.imageUrl);
  }

  // 7. Delete the expired donation document itself so stored data is completely removed
  await docSnap.ref.delete();

  // 8. Write minimal Server-Side Audit Log (without retaining contact/image/address payloads)
  try {
    const auditRef = firestore.collection('auditLogs').doc();
    await auditRef.set({
      id: auditRef.id,
      action: 'DONATION_EXPIRED_SCHEDULED',
      performedBy: 'system',
      targetId: donationId,
      details: `Scheduled food safety job expired and removed stored data for donation "${data.foodName || donationId}" (${donationId}). Reason: ${expirationCheck.reason}. SafeUntil: ${expirationCheck.effectiveSafeUntilIso}.`,
      timestamp: nowIso,
    });
  } catch (auditErr) {
    console.warn(`[Expiration Job] Audit log error for ${donationId}:`, auditErr);
  }
}

/**
 * Core scanning and expiration logic.
 * Periodically scans active donations (and any legacy 'expired' documents),
 * evaluates safeUntil threshold, notifies participants, and removes expired stored data.
 */
export async function scanAndExpireOverdueDonations(nowMs: number = Date.now()): Promise<ExpirationScanResult> {
  const startTime = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiredDonationIds: string[] = [];
  const purgedDonationIds: string[] = [];
  let scannedCount = 0;

  try {
    const firestore = adminDb();

    // Query active uncollected donations: available, requested, accepted, scheduled
    const activeStatuses = ['available', 'requested', 'accepted', 'scheduled'];
    const [activeSnaps, legacyExpiredSnaps] = await Promise.all([
      firestore.collection('donations').where('status', 'in', activeStatuses).get(),
      firestore.collection('donations').where('status', '==', 'expired').get(),
    ]);

    scannedCount = activeSnaps.size + legacyExpiredSnaps.size;

    for (const docSnap of activeSnaps.docs) {
      const data = docSnap.data();
      const donationId = docSnap.id;

      // Evaluate food safety expiration rule
      const expirationCheck = isDonationExpired(data as any, nowMs);

      if (expirationCheck.isExpired) {
        expiredDonationIds.push(donationId);
        await purgeExpiredDonationRecords(firestore, docSnap, expirationCheck, nowIso, {
          notifyParticipants: true,
        });
        purgedDonationIds.push(donationId);
      }
    }

    // Purge any legacy documents already sitting in 'expired' status
    for (const expSnap of legacyExpiredSnaps.docs) {
      const donationId = expSnap.id;
      if (!purgedDonationIds.includes(donationId)) {
        const expirationCheck = isDonationExpired(expSnap.data() as any, nowMs);
        await purgeExpiredDonationRecords(firestore, expSnap, expirationCheck, nowIso, {
          notifyParticipants: false,
        });
        purgedDonationIds.push(donationId);
      }
    }

    lastRunTimestamp = nowIso;
    lastScannedCount = scannedCount;
    lastExpiredCount = expiredDonationIds.length;
    totalExpiredCount += expiredDonationIds.length;
    totalPurgedCount += purgedDonationIds.length;
    lastError = null;

    if (purgedDonationIds.length > 0) {
      console.info(
        `[Expiration Job] Scanned ${scannedCount} donations. Expired and removed stored data for ${purgedDonationIds.length} items: ${purgedDonationIds.join(', ')}.`
      );
    }

    return {
      success: true,
      scannedCount,
      expiredCount: expiredDonationIds.length,
      expiredDonationIds,
      purgedCount: purgedDonationIds.length,
      purgedDonationIds,
      timestamp: nowIso,
      durationMs: Date.now() - startTime,
    };
  } catch (err: any) {
    const errorMsg = err?.message || String(err);
    if (isCredentialOrPermissionError(err)) {
      console.warn('[Expiration Job] Admin Firestore access unavailable; background purge paused until Admin credentials/IAM are configured.');
    } else {
      console.warn('[Expiration Job] Scan status notice:', errorMsg);
    }
    lastError = errorMsg;
    return {
      success: false,
      scannedCount,
      expiredCount: expiredDonationIds.length,
      expiredDonationIds,
      purgedCount: purgedDonationIds.length,
      purgedDonationIds,
      timestamp: nowIso,
      durationMs: Date.now() - startTime,
      error: errorMsg,
    };
  }
}

/**
 * Starts the periodic background cron job scanning active donations.
 */
export function startExpirationCron(intervalMs?: number): void {
  if (intervalMs && intervalMs >= 5000) {
    currentIntervalMs = intervalMs;
  }

  if (cronIntervalHandle) {
    clearInterval(cronIntervalHandle);
    cronIntervalHandle = null;
  }

  console.info(`[Expiration Job] Starting background food safety monitor (interval: ${currentIntervalMs / 1000}s)`);

  // Run initial scan promptly
  scanAndExpireOverdueDonations().catch((err) => {
    console.warn('[Expiration Job] Initial scan warning:', err?.message || err);
  });

  // Schedule recurring interval
  cronIntervalHandle = setInterval(() => {
    scanAndExpireOverdueDonations().catch((err) => {
      console.warn('[Expiration Job] Recurring scan warning:', err?.message || err);
    });
  }, currentIntervalMs);
}

/**
 * Stops the periodic cron job.
 */
export function stopExpirationCron(): void {
  if (cronIntervalHandle) {
    clearInterval(cronIntervalHandle);
    cronIntervalHandle = null;
    console.info('[Expiration Job] Background monitor stopped.');
  }
}

/**
 * Returns current health and execution statistics for the expiration job.
 */
export function getExpirationJobStatus(): ExpirationJobStatus {
  return {
    isRunning: cronIntervalHandle !== null,
    intervalMs: currentIntervalMs,
    lastRunAt: lastRunTimestamp,
    lastScannedCount,
    lastExpiredCount,
    totalExpiredCount,
    totalPurgedCount,
    lastError,
  };
}
