import { doc, getDoc } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { DeliveryWorkflowStatus, DisputeStatus, VerificationMethod } from '../types';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const idToken = await auth.currentUser?.getIdToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (idToken) {
    headers['Authorization'] = `Bearer ${idToken}`;
  }
  return headers;
}

function tryParseJson(rawText: string): { valid: boolean; data: any } {
  if (!rawText) return { valid: false, data: null };
  try {
    return { valid: true, data: JSON.parse(rawText) };
  } catch {
    return { valid: false, data: null };
  }
}

export interface VerificationStatusSummary {
  donationId: string;
  status: string;
  deliveryStatus: DeliveryWorkflowStatus;
  verificationMethod?: VerificationMethod;
  pickupOtpActive?: boolean;
  pickupOtpExpiresAt?: string | null;
  pickupOtpUsed?: boolean;
  pickupOtpVerifiedAt?: string | null;
  deliveryOtpActive?: boolean;
  deliveryOtpExpiresAt?: string | null;
  deliveryOtpUsed?: boolean;
  deliveryOtpVerifiedAt?: string | null;
  deliveryOtpAttempts?: number;
  recipientConfirmedAt?: string | null;
  recipientConfirmedBy?: string | null;
  deliveryCompletedAt?: string | null;
  disputeStatus?: DisputeStatus;
  disputeNotes?: string;
}

export async function getVerificationStatus(donationId: string): Promise<VerificationStatusSummary> {
  const headers = await getAuthHeaders();
  const response = await fetch(`/api/verify/${encodeURIComponent(donationId)}/status`, {
    method: 'GET',
    headers,
  });

  const rawText = await response.text();
  const { valid, data } = tryParseJson(rawText);

  if (!valid) {
    throw new Error(
      `Failed to load verification status (HTTP ${response.status}). Server returned an unexpected response.`
    );
  }

  if (!response.ok) {
    const serverMsg = data?.message || data?.error || `Failed to load verification status (HTTP ${response.status}).`;
    throw new Error(serverMsg);
  }

  return data as VerificationStatusSummary;
}

export async function generateVerificationOtp(
  donationId: string,
  mode: 'pickup' | 'delivery'
): Promise<{ otp: string; expiresAt: string; expiresInSeconds: number }> {
  const headers = await getAuthHeaders();
  const response = await fetch(`/api/verify/${encodeURIComponent(donationId)}/otp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode }),
  });

  const rawText = await response.text();
  const { valid, data } = tryParseJson(rawText);

  if (!valid) {
    throw new Error(
      `Failed to generate OTP (HTTP ${response.status}). Server returned an unexpected response.`
    );
  }

  if (!response.ok || !data?.success || !data?.otp) {
    const serverMsg = data?.message || data?.error || `Failed to generate OTP (HTTP ${response.status}).`;
    throw new Error(serverMsg);
  }

  return {
    otp: String(data.otp),
    expiresAt: String(data.expiresAt),
    expiresInSeconds: Number(data.expiresInSeconds || 900),
  };
}

export async function verifyPickupWithOtp(
  donationId: string,
  otp: string,
  volunteerName: string
): Promise<{ success: boolean; message: string; deliveryStatus?: DeliveryWorkflowStatus }> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch('/api/verify/pickup', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        donationId,
        otp: otp.trim(),
        volunteerName,
      }),
    });

    const rawText = await response.text();
    const { valid, data } = tryParseJson(rawText);

    if (!valid) {
      return {
        success: false,
        message: `Pickup verification failed (HTTP ${response.status}). Server returned an unexpected response.`,
      };
    }

    if (response.ok && data?.success) {
      return {
        success: true,
        message: data.message || 'Pickup OTP verified! Food is now marked as picked up.',
        deliveryStatus: data.deliveryStatus,
      };
    }

    return {
      success: false,
      message: data?.message || data?.error || `Pickup verification failed (HTTP ${response.status}).`,
    };
  } catch (error: any) {
    return {
      success: false,
      message: error?.message || 'Network error verifying pickup OTP.',
    };
  }
}

export async function verifyDeliveryWithOtp(
  donationId: string,
  otp: string,
  verifierName: string
): Promise<{
  success: boolean;
  message: string;
  deliveryStatus?: DeliveryWorkflowStatus;
  verificationMethod?: VerificationMethod;
}> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch('/api/verify/delivery', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        donationId,
        otp: otp.trim(),
        verifierName,
      }),
    });

    const rawText = await response.text();
    const { valid, data } = tryParseJson(rawText);

    if (!valid) {
      return {
        success: false,
        message: `Delivery verification failed (HTTP ${response.status}). Server returned an unexpected response.`,
      };
    }

    if (response.ok && data?.success) {
      return {
        success: true,
        message: data.message || 'Delivery OTP verified! Handover recorded.',
        deliveryStatus: data.deliveryStatus,
        verificationMethod: data.verificationMethod,
      };
    }

    return {
      success: false,
      message: data?.message || data?.error || `Delivery verification failed (HTTP ${response.status}).`,
    };
  } catch (error: any) {
    return {
      success: false,
      message: error?.message || 'Network error verifying delivery OTP.',
    };
  }
}

export async function confirmDeliveryReceived(
  donationId: string,
  recipientName?: string
): Promise<{
  success: boolean;
  message: string;
  deliveryStatus?: DeliveryWorkflowStatus;
  verificationMethod?: VerificationMethod;
}> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch('/api/verify/confirm-received', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        donationId,
        recipientName,
      }),
    });

    const rawText = await response.text();
    const { valid, data } = tryParseJson(rawText);

    if (!valid) {
      return {
        success: false,
        message: `Confirmation failed (HTTP ${response.status}). Server returned an unexpected response.`,
      };
    }

    if (response.ok && data?.success) {
      return {
        success: true,
        message: data.message || 'Receipt confirmed successfully!',
        deliveryStatus: data.deliveryStatus,
        verificationMethod: data.verificationMethod,
      };
    }

    return {
      success: false,
      message: data?.message || data?.error || `Confirmation failed (HTTP ${response.status}).`,
    };
  } catch (error: any) {
    return {
      success: false,
      message: error?.message || 'Network error confirming receipt.',
    };
  }
}

export async function flagDeliveryDispute(
  donationId: string,
  reason: string
): Promise<{ success: boolean; message: string }> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch('/api/verify/flag-dispute', {
      method: 'POST',
      headers,
      body: JSON.stringify({ donationId, reason }),
    });
    const rawText = await response.text();
    const { valid, data } = tryParseJson(rawText);
    if (!valid) {
      return { success: false, message: `Dispute report failed (HTTP ${response.status}).` };
    }
    if (response.ok && data?.success) {
      return { success: true, message: data.message || 'Delivery flagged for admin review.' };
    }
    return { success: false, message: data?.message || data?.error || 'Could not flag dispute.' };
  } catch (error: any) {
    return { success: false, message: error?.message || 'Network error flagging dispute.' };
  }
}

export async function adminReviewDispute(
  donationId: string,
  disputeStatus: DisputeStatus,
  disputeNotes: string,
  overrideComplete = false
): Promise<{ success: boolean; message: string }> {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch('/api/admin/dispute-review', {
      method: 'POST',
      headers,
      body: JSON.stringify({ donationId, disputeStatus, disputeNotes, overrideComplete }),
    });
    const rawText = await response.text();
    const { valid, data } = tryParseJson(rawText);
    if (!valid) {
      return { success: false, message: `Dispute review failed (HTTP ${response.status}).` };
    }
    if (response.ok && data?.success) {
      return { success: true, message: data.message || 'Dispute review saved.' };
    }
    return { success: false, message: data?.message || data?.error || 'Could not save dispute review.' };
  } catch (error: any) {
    return { success: false, message: error?.message || 'Network error saving dispute review.' };
  }
}

/**
 * Retrieves donor contact information from the secure private subcollection.
 * Accessible only by donor, assigned NGO, assigned volunteer, or admin per firestore.rules.
 */
export async function getDonationPrivateContact(
  donationId: string
): Promise<{ pickupAddress?: string; donorPhone?: string; donorEmail?: string } | null> {
  try {
    const snap = await getDoc(doc(db, 'donations', donationId, 'private', 'contact'));
    if (snap.exists()) {
      return snap.data() as { pickupAddress?: string; donorPhone?: string; donorEmail?: string };
    }
  } catch (err) {
    console.warn('[dbVerificationService] Could not read donation private contact:', err);
  }
  return null;
}
