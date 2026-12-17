import { Donation, DonationStatus, DeliveryWorkflowStatus, VerificationMethod } from '../types';

export function parseTimestampMs(val: any): number | null {
  if (!val) return null;
  if (typeof val === 'string') {
    const ms = new Date(val).getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (val instanceof Date) {
    return val.getTime();
  }
  if (typeof val === 'object') {
    if (typeof val.toDate === 'function') {
      return val.toDate().getTime();
    }
    const secs = val.seconds ?? val._seconds;
    if (typeof secs === 'number') {
      return secs * 1000;
    }
  }
  return null;
}

export function formatTimestamp(val: any, fallback = 'Pending'): string {
  const ms = parseTimestampMs(val);
  if (ms === null) return fallback;
  try {
    return new Date(ms).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return fallback;
  }
}

export interface LogicalStatusInfo {
  step: number;
  code: DeliveryWorkflowStatus;
  label: string;
  badgeClass: string;
  description: string;
}

export function getLogicalDeliveryStatus(donation: Partial<Donation>): LogicalStatusInfo {
  const status = donation.status as DonationStatus | undefined;
  const ds = donation.deliveryStatus;

  if (status === 'cancelled') {
    return {
      step: 0,
      code: 'pending_assignment',
      label: 'Cancelled',
      badgeClass: 'bg-red-100 text-red-800 border-red-200',
      description: 'Donation cancelled before completion.',
    };
  }
  if (status === 'expired') {
    return {
      step: 0,
      code: 'pending_assignment',
      label: 'Expired',
      badgeClass: 'bg-stone-200 text-stone-700 border-stone-300',
      description: 'Passed safe consumption threshold.',
    };
  }

  const hasOtp = Boolean(donation.deliveryOtpUsed || donation.deliveryOtpVerifiedAt);
  const hasRecipient = Boolean(donation.recipientConfirmedAt);

  if (status === 'completed' || ds === 'completed' || (hasOtp && hasRecipient)) {
    return {
      step: 8,
      code: 'completed',
      label: 'Completed',
      badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
      description: 'Delivery verified and confirmed.',
    };
  }

  if (ds === 'delivery_confirmed' || hasRecipient) {
    return {
      step: 7,
      code: 'delivery_confirmed',
      label: 'Delivery Confirmed',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      description: 'Confirmed by receiving NGO/recipient.',
    };
  }

  if (ds === 'otp_verified' || hasOtp || status === 'delivered') {
    return {
      step: 6,
      code: 'otp_verified',
      label: 'OTP Verified',
      badgeClass: 'bg-teal-100 text-teal-900 border-teal-200',
      description: hasRecipient
        ? 'Verified and confirmed.'
        : 'OTP verified — pending recipient confirmation.',
    };
  }

  if (ds === 'awaiting_delivery_verification') {
    return {
      step: 5,
      code: 'awaiting_delivery_verification',
      label: 'Awaiting Delivery Verification',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
      description: 'OTP active — awaiting 6-digit handover check or recipient confirmation.',
    };
  }

  if (status === 'in_transit' || ds === 'out_for_delivery') {
    return {
      step: 4,
      code: 'out_for_delivery',
      label: 'Out for Delivery',
      badgeClass: 'bg-blue-100 text-blue-900 border-blue-200',
      description: 'Volunteer courier is en route to the shelter.',
    };
  }

  if (status === 'picked_up' || ds === 'pickup_completed') {
    return {
      step: 3,
      code: 'pickup_completed',
      label: 'Pickup Completed',
      badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-200',
      description: 'Food collected from donor and ready for transit.',
    };
  }

  if (
    status === 'accepted' ||
    status === 'scheduled' ||
    ds === 'volunteer_assigned' ||
    Boolean(donation.assignedVolunteerId)
  ) {
    return {
      step: 2,
      code: 'volunteer_assigned',
      label: 'Volunteer Assigned',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
      description: 'Volunteer courier assigned for pickup.',
    };
  }

  return {
    step: 1,
    code: 'pending_assignment',
    label: 'Pending Assignment',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    description: 'Awaiting NGO claim or volunteer dispatch.',
  };
}

export function getVerificationMethodLabel(method?: VerificationMethod | string): string {
  switch (method) {
    case 'otp':
      return '6-Digit Delivery OTP';
    case 'recipient_confirmation':
      return 'Recipient Confirmation (Backup)';
    case 'otp_and_recipient':
      return 'OTP + Recipient Confirmed';
    case 'admin_override':
      return 'Admin Dispute Review';
    default:
      return 'Pending Verification';
  }
}
