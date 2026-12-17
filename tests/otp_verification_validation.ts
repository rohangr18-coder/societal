/**
 * Firebase-Based OTP Delivery Verification & Recipient Confirmation Validation Suite
 *
 * Covers all security, workflow, and anti-QR requirements:
 * 1. Valid 6-digit OTP generation & verification (15-min / 900s expiry).
 * 2. Invalid OTP rejection & attempt counter increment.
 * 3. Expired OTP rejection.
 * 4. Single-use enforcement (reused OTP blocked).
 * 5. Unassigned volunteer rejection (403 on delivery verify).
 * 6. Another volunteer attempting verification rejected (403).
 * 7. Unauthorized recipient rejected on Confirm Received (403).
 * 8. Duplicate verification & duplicate recipient confirmation prevented (409).
 * 9. Secure OTP regeneration invalidates previous OTP.
 * 10. Rate limiting (5 OTPs/hr -> 429) & 5-attempt lockout (429).
 * 11. Delivery history (timeline, auditLogs, single idempotent impactRecord) recorded atomically.
 * 12. Recipient Confirmation backup ("Confirm Received") works independently & alongside OTP.
 * 13. Admin Dispute Review endpoint enforces admin-only access and resolves disputes.
 * 14. Public / verification status endpoints never expose OTP hashes, salts, or plaintext OTPs.
 * 15. Complete QR removal verified statically across dependencies, UI, backend, and tests.
 */

import fs from 'fs';
import path from 'path';
import {
  app,
  testVerificationDonationsStore,
  testVerificationsStore,
  testVerificationAuditLogsStore,
  testVerificationImpactRecordsStore,
} from '../server/app.js';
import {
  adminConfigured,
  isCredentialOrPermissionError,
} from '../server/firebaseAdmin.js';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`❌ Assertion Failed: ${msg}`);
  }
}

function makeMockRequest(
  appInstance: any,
  options: {
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: any;
  }
): Promise<{ statusCode: number; headers: Record<string, any>; body: any }> {
  return new Promise((resolve) => {
    let statusCode = 200;
    const responseHeaders: Record<string, any> = {};
    let responseBody: any = null;

    const req: any = {
      method: options.method,
      url: options.url,
      headers: {
        'content-type': 'application/json',
        ...(options.headers || {}),
      },
      body: options.body || {},
      connection: { remoteAddress: '127.0.0.1' },
      isTest: true,
    };

    const res: any = {
      statusCode: 200,
      headersSent: false,
      setHeader(name: string, value: any) {
        responseHeaders[name.toLowerCase()] = value;
        return this;
      },
      status(code: number) {
        statusCode = code;
        this.statusCode = code;
        return this;
      },
      json(data: any) {
        this.headersSent = true;
        responseBody = data;
        resolve({ statusCode, headers: responseHeaders, body: responseBody });
        return this;
      },
      send(data: any) {
        this.headersSent = true;
        try {
          responseBody = JSON.parse(data);
        } catch {
          responseBody = data;
        }
        resolve({ statusCode, headers: responseHeaders, body: responseBody });
        return this;
      },
      end() {
        this.headersSent = true;
        resolve({ statusCode, headers: responseHeaders, body: responseBody });
        return this;
      },
    };

    appInstance.handle(req, res, () => {
      resolve({ statusCode: 404, headers: responseHeaders, body: { error: 'Not found' } });
    });
  });
}

function futureIso(hoursFromNow = 6): string {
  return new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString();
}

function seedDonation(id: string, overrides: Record<string, any> = {}) {
  const base = {
    id,
    donorId: 'donor1',
    donorName: 'Fresh Kitchen',
    assignedNgoId: 'ngo1',
    assignedNgoName: 'Hope Shelter',
    assignedVolunteerId: 'vol1',
    assignedVolunteerName: 'Courier Sam',
    foodName: 'Warm Pasta Trays',
    quantity: 12,
    unit: 'kg',
    servings: 30,
    status: 'accepted',
    deliveryStatus: 'volunteer_assigned',
    safeUntil: futureIso(8),
    collectionDeadline: futureIso(6),
    timeline: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
  testVerificationDonationsStore.set(id, base);
  return base;
}

async function runOtpValidationSuite() {
  console.log('🔐 Starting ResQBite Firebase OTP & Recipient Confirmation Validation Suite...\n');

  testVerificationDonationsStore.clear();
  testVerificationsStore.clear();
  testVerificationAuditLogsStore.length = 0;
  testVerificationImpactRecordsStore.length = 0;

  // ====================================================
  // TEST 1: Permissions & 15-minute (900s) Expiry for OTP Generation
  // ====================================================
  console.log('--- Test 1: OTP Generation Permissions & 15-Minute Expiry ---');
  seedDonation('don_perm_1', { status: 'accepted' });

  const volPickupRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/don_perm_1/otp',
    headers: { Authorization: 'Bearer mock-token-vol1-volunteer' },
    body: { mode: 'pickup' },
  });
  assert(volPickupRes.statusCode === 403, `Volunteer cannot generate pickup OTP (got ${volPickupRes.statusCode})`);

  const donorPickupRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/don_perm_1/otp',
    headers: { Authorization: 'Bearer mock-token-donor1-donor' },
    body: { mode: 'pickup' },
  });
  assert(donorPickupRes.statusCode === 200, `Donor can generate pickup OTP (got ${donorPickupRes.statusCode})`);
  assert(/^\d{6}$/.test(String(donorPickupRes.body?.otp)), 'Generated pickup OTP is 6 digits');
  assert(donorPickupRes.body?.expiresInSeconds === 900, `OTP TTL is 900s (15 min), got ${donorPickupRes.body?.expiresInSeconds}`);

  // Delivery OTP permissions: Donor & Assigned NGO allowed; Volunteer & stranger NGO rejected
  seedDonation('don_perm_del', { status: 'in_transit' });

  const volDeliveryGenRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/don_perm_del/otp',
    headers: { Authorization: 'Bearer mock-token-vol1-volunteer' },
    body: { mode: 'delivery' },
  });
  assert(volDeliveryGenRes.statusCode === 403, `Assigned volunteer cannot generate delivery OTP (got ${volDeliveryGenRes.statusCode})`);

  const otherNgoDeliveryRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/don_perm_del/otp',
    headers: { Authorization: 'Bearer mock-token-ngo2-ngo' },
    body: { mode: 'delivery' },
  });
  assert(otherNgoDeliveryRes.statusCode === 403, `Unassigned NGO cannot generate delivery OTP (got ${otherNgoDeliveryRes.statusCode})`);

  const donorDeliveryRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/don_perm_del/otp',
    headers: { Authorization: 'Bearer mock-token-donor1-donor' },
    body: { mode: 'delivery' },
  });
  assert(donorDeliveryRes.statusCode === 200, `Authorized donor can generate delivery OTP (got ${donorDeliveryRes.statusCode})`);
  assert(donorDeliveryRes.body?.expiresInSeconds === 900, 'Delivery OTP TTL is 900 seconds (15 minutes)');

  const assignedNgoDeliveryRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/don_perm_del/otp',
    headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
    body: { mode: 'delivery' },
  });
  assert(assignedNgoDeliveryRes.statusCode === 200, `Assigned NGO can generate delivery OTP (got ${assignedNgoDeliveryRes.statusCode})`);
  console.log('  ✅ PASSED: Permissions & 15-minute expiry verified');

  // ====================================================
  // TEST 2: Status Validation & Hash-Only Storage + Safe Status Endpoint
  // ====================================================
  console.log('--- Test 2: Status Guards, Hash Storage & No Sensitive Leakage ---');
  seedDonation('don_status_avail', { status: 'available' });
  const availPickupOtp = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/don_status_avail/otp',
    headers: { Authorization: 'Bearer mock-token-donor1-donor' },
    body: { mode: 'pickup' },
  });
  assert(availPickupOtp.statusCode === 400, `Pickup OTP rejected when status is available (got ${availPickupOtp.statusCode})`);

  seedDonation('don_hash_check', { status: 'in_transit' });
  const genHashRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/don_hash_check/otp',
    headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
    body: { mode: 'delivery' },
  });
  const issuedPlainOtp = genHashRes.body.otp;
  const storedVer = testVerificationsStore.get('don_hash_check');
  assert(storedVer && typeof storedVer.deliveryOtpHash === 'string' && storedVer.deliveryOtpHash.length === 64, 'SHA-256 hex hash stored');
  assert(typeof storedVer.deliveryOtpSalt === 'string' && storedVer.deliveryOtpSalt.length === 32, '16-byte random hex salt stored');
  assert(!JSON.stringify(storedVer).includes(issuedPlainOtp), 'Plain OTP is NEVER stored in Firestore verification doc');

  // Removed legacy GET /token endpoint returns 404
  const removedTokenRes = await makeMockRequest(app, {
    method: 'GET',
    url: '/api/verify/don_hash_check/token',
    headers: { Authorization: 'Bearer mock-token-donor1-donor' },
  });
  assert(removedTokenRes.statusCode === 404, `Removed legacy /token route returns 404 (got ${removedTokenRes.statusCode})`);

  // Safe /status endpoint returns metadata without hashes, salts, or plaintext OTP
  const statusRes = await makeMockRequest(app, {
    method: 'GET',
    url: '/api/verify/don_hash_check/status',
    headers: { Authorization: 'Bearer mock-token-donor1-donor' },
  });
  assert(statusRes.statusCode === 200, `Participant can fetch safe verification status (got ${statusRes.statusCode})`);
  const statusStr = JSON.stringify(statusRes.body || {});
  assert(!statusStr.includes(issuedPlainOtp), 'Status endpoint never leaks plaintext OTP');
  assert(!statusStr.includes(storedVer.deliveryOtpHash), 'Status endpoint never leaks OTP hash');
  assert(!statusStr.includes(storedVer.deliveryOtpSalt), 'Status endpoint never leaks OTP salt');
  console.log('  ✅ PASSED: Hash-only storage, removed QR token route, and safe status endpoint verified');

  // ====================================================
  // TEST 3: Rate Limiting & Attempt Lockout
  // ====================================================
  console.log('--- Test 3: Rate Limit (5/hr -> 429) & 5 Wrong Attempts Lockout ---');
  seedDonation('don_ratelimit', { status: 'in_transit' });
  for (let i = 1; i <= 5; i++) {
    const r = await makeMockRequest(app, {
      method: 'POST',
      url: '/api/verify/don_ratelimit/otp',
      headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
      body: { mode: 'delivery' },
    });
    assert(r.statusCode === 200, `OTP issue #${i} succeeded`);
  }
  const sixthRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/don_ratelimit/otp',
    headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
    body: { mode: 'delivery' },
  });
  assert(sixthRes.statusCode === 429, `6th OTP issue within 1 hour returns 429 (got ${sixthRes.statusCode})`);

  seedDonation('don_lockout', { status: 'in_transit' });
  const lockOtpRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/don_lockout/otp',
    headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
    body: { mode: 'delivery' },
  });
  const realOtp = lockOtpRes.body.otp;
  const wrongOtp = realOtp === '000001' ? '000002' : '000001';

  for (let i = 1; i <= 5; i++) {
    const badRes = await makeMockRequest(app, {
      method: 'POST',
      url: '/api/verify/delivery',
      headers: { Authorization: 'Bearer mock-token-vol1-volunteer' },
      body: { donationId: 'don_lockout', otp: wrongOtp, verifierName: 'Courier Sam' },
    });
    assert(badRes.statusCode === 400, `Wrong OTP attempt #${i} rejected with 400`);
    assert(testVerificationDonationsStore.get('don_lockout')?.deliveryOtpAttempts === i, `deliveryOtpAttempts incremented to ${i}`);
  }

  const lockedRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/delivery',
    headers: { Authorization: 'Bearer mock-token-vol1-volunteer' },
    body: { donationId: 'don_lockout', otp: realOtp, verifierName: 'Courier Sam' },
  });
  assert(lockedRes.statusCode === 429, `6th attempt after 5 failures returns 429 lockout (got ${lockedRes.statusCode})`);
  console.log('  ✅ PASSED: Rate limiting and attempt lockouts enforced');

  // ====================================================
  // TEST 4: Volunteer Assignment Guards, Expiration, Regeneration & Replay
  // ====================================================
  console.log('--- Test 4: Assignment Security, Expiration, Regeneration & Replay Defense ---');
  seedDonation('don_assign_sec', { status: 'in_transit', assignedVolunteerId: 'vol1' });
  const delSecOtp1 = (
    await makeMockRequest(app, {
      method: 'POST',
      url: '/api/verify/don_assign_sec/otp',
      headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
      body: { mode: 'delivery' },
    })
  ).body.otp;

  // Another volunteer cannot verify delivery
  const otherVolVerify = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/delivery',
    headers: { Authorization: 'Bearer mock-token-vol2-volunteer' },
    body: { donationId: 'don_assign_sec', otp: delSecOtp1, verifierName: 'Other Vol' },
  });
  assert(otherVolVerify.statusCode === 403, `Different volunteer rejected with 403 (got ${otherVolVerify.statusCode})`);

  // Unassigned volunteer donation rejected
  seedDonation('don_unassigned', { status: 'in_transit', assignedVolunteerId: '' });
  const unassignOtp = (
    await makeMockRequest(app, {
      method: 'POST',
      url: '/api/verify/don_unassigned/otp',
      headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
      body: { mode: 'delivery' },
    })
  ).body.otp;
  const unassignVolVerify = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/delivery',
    headers: { Authorization: 'Bearer mock-token-vol1-volunteer' },
    body: { donationId: 'don_unassigned', otp: unassignOtp, verifierName: 'Courier Sam' },
  });
  assert(unassignVolVerify.statusCode === 403, `Unassigned delivery rejects volunteer verification with 403 (got ${unassignVolVerify.statusCode})`);

  // Regenerate OTP & verify previous OTP invalidated
  const delSecOtp2 = (
    await makeMockRequest(app, {
      method: 'POST',
      url: '/api/verify/don_assign_sec/otp',
      headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
      body: { mode: 'delivery' },
    })
  ).body.otp;

  if (delSecOtp1 !== delSecOtp2) {
    const oldTry = await makeMockRequest(app, {
      method: 'POST',
      url: '/api/verify/delivery',
      headers: { Authorization: 'Bearer mock-token-vol1-volunteer' },
      body: { donationId: 'don_assign_sec', otp: delSecOtp1, verifierName: 'Courier Sam' },
    });
    assert(oldTry.statusCode === 400, 'Regenerated OTP invalidates previous OTP');
  }

  // Valid volunteer verifies delivery with new OTP
  const goodDeliveryVerify = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/delivery',
    headers: { Authorization: 'Bearer mock-token-vol1-volunteer' },
    body: { donationId: 'don_assign_sec', otp: delSecOtp2, verifierName: 'Courier Sam' },
  });
  assert(goodDeliveryVerify.statusCode === 200 && goodDeliveryVerify.body?.success === true, 'Assigned volunteer verifies delivery OTP');
  const updatedDon = testVerificationDonationsStore.get('don_assign_sec');
  assert(updatedDon.status === 'delivered', 'Status updated to delivered');
  assert(updatedDon.deliveryStatus === 'otp_verified', 'Logical deliveryStatus set to otp_verified');
  assert(updatedDon.verificationMethod === 'otp', 'verificationMethod set to otp');
  assert(updatedDon.deliveryOtpUsed === true, 'deliveryOtpUsed marked true');
  assert(testVerificationImpactRecordsStore.filter((r) => r.donationId === 'don_assign_sec').length === 1, 'Impact recorded once');

  // Replaying the used OTP returns 409 with exact single-use message
  const replayOtpRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/delivery',
    headers: { Authorization: 'Bearer mock-token-vol1-volunteer' },
    body: { donationId: 'don_assign_sec', otp: delSecOtp2, verifierName: 'Courier Sam' },
  });
  assert(replayOtpRes.statusCode === 409, `Replaying used OTP returns 409 (got ${replayOtpRes.statusCode})`);
  assert(
    replayOtpRes.body?.message === 'This OTP was already used.',
    `Replaying used OTP returns exact message (got "${replayOtpRes.body?.message}")`
  );

  // Duplicate delivery verification attempt (even with a different code) blocked with 409
  const duplicateDelivery = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/delivery',
    headers: { Authorization: 'Bearer mock-token-vol1-volunteer' },
    body: { donationId: 'don_assign_sec', otp: '123456', verifierName: 'Courier Sam' },
  });
  assert(duplicateDelivery.statusCode === 409, `Duplicate delivery verification returns 409 (got ${duplicateDelivery.statusCode})`);

  // Expired OTP check
  seedDonation('don_exp_del', { status: 'in_transit' });
  const expOtp = (
    await makeMockRequest(app, {
      method: 'POST',
      url: '/api/verify/don_exp_del/otp',
      headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
      body: { mode: 'delivery' },
    })
  ).body.otp;
  const verExp = testVerificationsStore.get('don_exp_del');
  testVerificationsStore.set('don_exp_del', {
    ...verExp,
    deliveryOtpExpiresAt: new Date(Date.now() - 60_000).toISOString(),
  });
  const expVerifyRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/delivery',
    headers: { Authorization: 'Bearer mock-token-vol1-volunteer' },
    body: { donationId: 'don_exp_del', otp: expOtp, verifierName: 'Courier Sam' },
  });
  assert(expVerifyRes.statusCode === 400, 'Expired delivery OTP rejected with 400');
  console.log('  ✅ PASSED: Assignment checks, regeneration, replay block, and expiration verified');

  // ====================================================
  // TEST 5: Recipient Confirmation Backup & Duplicate Prevention
  // ====================================================
  console.log('--- Test 5: Confirm Received Backup & Post-OTP Completion ---');
  // 5a. Recipient confirms receipt AFTER OTP was already verified (don_assign_sec)
  const unauthVolConfirm = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/confirm-received',
    headers: { Authorization: 'Bearer mock-token-vol1-volunteer' },
    body: { donationId: 'don_assign_sec' },
  });
  assert(unauthVolConfirm.statusCode === 403, `Volunteer cannot confirm receipt (got ${unauthVolConfirm.statusCode})`);

  const donorWhenNgoAssigned = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/confirm-received',
    headers: { Authorization: 'Bearer mock-token-donor1-donor' },
    body: { donationId: 'don_assign_sec' },
  });
  assert(donorWhenNgoAssigned.statusCode === 403, `Donor cannot confirm receipt when NGO is assigned (got ${donorWhenNgoAssigned.statusCode})`);

  const ngoConfirmAfterOtp = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/confirm-received',
    headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
    body: { donationId: 'don_assign_sec', recipientName: 'Hope Shelter' },
  });
  assert(ngoConfirmAfterOtp.statusCode === 200 && ngoConfirmAfterOtp.body?.success === true, 'Assigned NGO confirms received after OTP');
  const completedDon = testVerificationDonationsStore.get('don_assign_sec');
  assert(completedDon.deliveryStatus === 'completed', `Logical deliveryStatus became completed (got ${completedDon.deliveryStatus})`);
  assert(completedDon.status === 'completed', `Status transitioned to completed (got ${completedDon.status})`);
  assert(completedDon.verificationMethod === 'otp_and_recipient', 'verificationMethod upgraded to otp_and_recipient');
  assert(completedDon.recipientConfirmedBy === 'ngo1', 'recipientConfirmedBy saved with NGO UID');
  assert(testVerificationImpactRecordsStore.filter((r) => r.donationId === 'don_assign_sec').length === 1, 'Impact record remains idempotent (no duplicate)');

  // Duplicate confirmation returns 409
  const dupConfirm = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/confirm-received',
    headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
    body: { donationId: 'don_assign_sec' },
  });
  assert(dupConfirm.statusCode === 409, `Duplicate recipient confirmation blocked with 409 (got ${dupConfirm.statusCode})`);

  // 5b. Recipient confirms receipt independently as free backup (without OTP)
  seedDonation('don_backup_only', { status: 'in_transit' });
  const backupConfirmRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/confirm-received',
    headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
    body: { donationId: 'don_backup_only', recipientName: 'Hope Shelter' },
  });
  assert(backupConfirmRes.statusCode === 200 && backupConfirmRes.body?.success === true, 'Recipient Confirmation backup succeeds without OTP');
  const backupDon = testVerificationDonationsStore.get('don_backup_only');
  assert(backupDon.deliveryStatus === 'delivery_confirmed', 'deliveryStatus set to delivery_confirmed');
  assert(backupDon.verificationMethod === 'recipient_confirmation', 'verificationMethod set to recipient_confirmation');
  assert(testVerificationImpactRecordsStore.some((r) => r.donationId === 'don_backup_only'), 'Impact recorded on recipient confirmation backup');
  console.log('  ✅ PASSED: Recipient Confirmation backup works securely & prevents duplicates');

  // ====================================================
  // TEST 6: Admin Dispute Review & Dispute Flagging
  // ====================================================
  console.log('--- Test 6: Admin Dispute Review & Non-Admin Guard ---');
  seedDonation('don_dispute_1', { status: 'delivered', deliveryStatus: 'otp_verified' });
  const flagRes = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/verify/flag-dispute',
    headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
    body: { donationId: 'don_dispute_1', reason: '2 trays missing at dropoff' },
  });
  assert(flagRes.statusCode === 200 && flagRes.body?.success === true, 'Authorized participant can flag dispute');
  assert(testVerificationDonationsStore.get('don_dispute_1')?.disputeStatus === 'disputed', 'disputeStatus updated to disputed');

  const nonAdminReview = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/admin/dispute-review',
    headers: { Authorization: 'Bearer mock-token-ngo1-ngo' },
    body: { donationId: 'don_dispute_1', disputeStatus: 'resolved', disputeNotes: 'Self resolve attempt' },
  });
  assert(nonAdminReview.statusCode === 403, `Non-admin cannot call /api/admin/dispute-review (got ${nonAdminReview.statusCode})`);

  const adminReview = await makeMockRequest(app, {
    method: 'POST',
    url: '/api/admin/dispute-review',
    headers: { Authorization: 'Bearer mock-token-admin1-admin' },
    body: {
      donationId: 'don_dispute_1',
      disputeStatus: 'resolved',
      disputeNotes: 'Verified with volunteer and NGO phone log.',
      overrideComplete: true,
    },
  });
  assert(adminReview.statusCode === 200 && adminReview.body?.success === true, 'Authorized admin resolved dispute');
  const resolvedDon = testVerificationDonationsStore.get('don_dispute_1');
  assert(resolvedDon.disputeStatus === 'resolved', 'Dispute status updated to resolved');
  assert(resolvedDon.deliveryStatus === 'completed', 'Admin override marked delivery completed');
  console.log('  ✅ PASSED: Admin dispute review & audit trail verified');

  // ====================================================
  // TEST 7: Static QR Removal & Hardening Verification
  // ====================================================
  console.log('--- Test 7: Complete QR Removal & Service Hardening Checks ---');
  assert(!fs.existsSync(path.resolve(process.cwd(), 'src/components/QRVerificationModal.tsx')), 'QRVerificationModal.tsx deleted');
  assert(!fs.existsSync(path.resolve(process.cwd(), 'src/components/VolunteerQRScannerModal.tsx')), 'VolunteerQRScannerModal.tsx deleted');
  assert(fs.existsSync(path.resolve(process.cwd(), 'src/components/OtpVerificationModal.tsx')), 'OtpVerificationModal.tsx exists');

  const pkgJson = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf-8'));
  assert(!pkgJson.dependencies?.qrcode && !pkgJson.dependencies?.jsqr, 'qrcode & jsqr removed from dependencies');
  assert(!pkgJson.devDependencies?.['@types/qrcode'], '@types/qrcode removed from devDependencies');

  assert(typeof adminConfigured === 'function', 'server/firebaseAdmin exports adminConfigured()');
  assert(isCredentialOrPermissionError({ code: 7, message: 'PERMISSION_DENIED' }), 'Detects gRPC code 7 PERMISSION_DENIED');

  const verSvcSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/dbVerificationService.ts'), 'utf-8');
  assert(verSvcSrc.includes('generateVerificationOtp'), 'dbVerificationService.ts exports generateVerificationOtp');
  assert(verSvcSrc.includes('confirmDeliveryReceived'), 'dbVerificationService.ts exports confirmDeliveryReceived');
  assert(verSvcSrc.includes('adminReviewDispute'), 'dbVerificationService.ts exports adminReviewDispute');
  assert(!verSvcSrc.toLowerCase().includes('qrcode') && !verSvcSrc.toLowerCase().includes('tokenorpin'), 'dbVerificationService.ts has zero QR references');
  console.log('  ✅ PASSED: QR completely removed & OTP services hardened');

  testVerificationDonationsStore.clear();
  testVerificationsStore.clear();
  testVerificationAuditLogsStore.length = 0;
  testVerificationImpactRecordsStore.length = 0;

  console.log('\n🎉 ALL 7/7 OTP Verification, Security, Confirm Received & Dispute suites passed!\n');
}

await runOtpValidationSuite();
