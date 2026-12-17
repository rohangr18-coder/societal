import React, { useState } from 'react';
import {
  Radio,
  CheckCircle2,
  PackageCheck,
  Bike,
  Award,
  KeyRound,
  MapPin,
  Building2,
  ExternalLink,
  AlertTriangle,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { Donation, DonationStatus } from '../../types';
import { LiveTrackingMap } from '../LiveTrackingMap';
import { isDonationExpired } from '../../utils/foodSafety';
import { getLogicalDeliveryStatus, getVerificationMethodLabel } from '../../utils/deliveryWorkflow';

export interface ActiveCollectionCardProps {
  donation: Donation;
  statusUpdating: boolean;
  onCancel: (donation: Donation) => void;
  onOpenVerifyPickup: (donation: Donation) => void;
  onOpenVerifyDelivery: (donation: Donation) => void;
  onVerifyDeliveryOtp: (
    donation: Donation,
    otp: string
  ) => Promise<{ success: boolean; message: string }>;
  onTransitionStatus: (donation: Donation, nextStatus: DonationStatus) => void;
}

export const ActiveCollectionCard: React.FC<ActiveCollectionCardProps> = ({
  donation,
  statusUpdating,
  onCancel,
  onOpenVerifyPickup,
  onOpenVerifyDelivery,
  onVerifyDeliveryOtp,
  onTransitionStatus,
}) => {
  const [inlineOtp, setInlineOtp] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpFeedback, setOtpFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isExpired =
    donation.status === 'expired' ||
    (['accepted', 'scheduled'].includes(donation.status) && isDonationExpired(donation).isExpired);

  const logicalStatus = getLogicalDeliveryStatus(donation);

  const handleInlineOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inlineOtp.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setOtpFeedback({ type: 'error', text: 'Please enter a valid 6-digit delivery OTP.' });
      return;
    }
    setVerifyingOtp(true);
    setOtpFeedback(null);
    try {
      const res = await onVerifyDeliveryOtp(donation, cleaned);
      setOtpFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message,
      });
      if (res.success) {
        setInlineOtp('');
      }
    } finally {
      setVerifyingOtp(false);
    }
  };

  return (
    <div
      className={`bg-white rounded-3xl border shadow-md p-6 sm:p-8 space-y-6 ${
        isExpired ? 'border-red-200' : 'border-emerald-200'
      }`}
    >
      {/* Active Header & Stepper */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-stone-100">
        <div>
          <div
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold mb-2 ${
              isExpired ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {isExpired ? (
              <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
            ) : (
              <Radio className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
            )}
            <span>
              {isExpired
                ? 'Expired — Pickup Blocked for Food Safety'
                : `Stage ${logicalStatus.step}/8: ${logicalStatus.label}`}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-stone-900">{donation.foodName}</h2>
          <p className="text-xs text-stone-500">
            {donation.quantity} {donation.unit} • Donor: {donation.donorName} • Recipient:{' '}
            {donation.assignedNgoName || 'Direct Recipient'}
          </p>
        </div>

        {/* Actions / Pre-pickup cancellation */}
        <div className="flex items-center gap-3">
          {['accepted', 'scheduled'].includes(donation.status) && (
            <button
              onClick={() => onCancel(donation)}
              className="px-4 py-2 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-bold transition-colors cursor-pointer"
            >
              Cancel Collection
            </button>
          )}
        </div>
      </div>

      {/* Visual Status Progression Stepper */}
      <div className="py-2">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { status: 'accepted', label: '1. Volunteer Assigned', icon: CheckCircle2 },
            { status: 'picked_up', label: '2. Pickup Completed', icon: PackageCheck },
            { status: 'in_transit', label: '3. Out for Delivery', icon: Bike },
            { status: 'delivered', label: '4. Delivery Verified', icon: Award },
          ].map((step) => {
            const isPast =
              (step.status === 'accepted' &&
                ['accepted', 'picked_up', 'in_transit', 'delivered', 'completed'].includes(donation.status)) ||
              (step.status === 'picked_up' &&
                ['picked_up', 'in_transit', 'delivered', 'completed'].includes(donation.status)) ||
              (step.status === 'in_transit' &&
                ['in_transit', 'delivered', 'completed'].includes(donation.status)) ||
              (step.status === 'delivered' && ['delivered', 'completed'].includes(donation.status));

            const isCurrent = donation.status === step.status;

            return (
              <div
                key={step.status}
                className={`p-3.5 rounded-2xl border transition-all ${
                  isCurrent
                    ? 'bg-emerald-50 border-emerald-400 shadow-xs'
                    : isPast
                    ? 'bg-stone-50 border-stone-200 text-emerald-800'
                    : 'bg-stone-50/50 border-stone-200 opacity-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <step.icon
                    className={`w-4 h-4 ${isPast || isCurrent ? 'text-emerald-600' : 'text-stone-400'}`}
                  />
                  <span className="text-xs font-bold text-stone-900">{step.label}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Transition Action Buttons */}
      <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-stone-600 space-y-1">
            <div>
              <span className="font-bold text-stone-900">Delivery Status:</span>{' '}
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${logicalStatus.badgeClass}`}
              >
                {isExpired ? 'Expired' : logicalStatus.label}
              </span>
            </div>
            {donation.verificationMethod && (
              <div className="text-[11px] text-stone-500">
                Verification Method:{' '}
                <strong className="text-stone-700">
                  {getVerificationMethodLabel(donation.verificationMethod)}
                </strong>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isExpired && ['accepted', 'scheduled'].includes(donation.status) && (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-red-100 border border-red-200 text-red-800 text-xs font-bold">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>Expired — Food Safety Guard blocks pickup. Please cancel this assignment.</span>
              </div>
            )}

            {!isExpired && ['accepted', 'scheduled'].includes(donation.status) && (
              <button
                onClick={() => onOpenVerifyPickup(donation)}
                disabled={statusUpdating}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-xs transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4" />
                <span>Verify Pickup with 6-Digit OTP</span>
              </button>
            )}

            {donation.status === 'picked_up' && (
              <button
                onClick={() => onTransitionStatus(donation, 'in_transit')}
                disabled={statusUpdating}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-xs transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Bike className="w-4 h-4" />
                <span>Depart to Shelter (Out for Delivery)</span>
              </button>
            )}

            {['picked_up', 'in_transit'].includes(donation.status) && (
              <button
                onClick={() => onOpenVerifyDelivery(donation)}
                disabled={statusUpdating}
                className="bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-xs transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Open OTP Keypad</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline 6-Digit Delivery OTP Verification Box */}
        {['picked_up', 'in_transit'].includes(donation.status) && !donation.deliveryOtpUsed && (
          <div className="bg-white border border-emerald-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-stone-900 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-emerald-600" />
                  Handover Verification: Enter 6-Digit Delivery OTP
                </h4>
                <p className="text-[11px] text-stone-500">
                  Ask the receiving NGO or donor for their 6-digit Delivery OTP upon arrival.
                </p>
              </div>
              <form onSubmit={handleInlineOtpSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit OTP"
                  value={inlineOtp}
                  onChange={(e) => setInlineOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  aria-label="Enter 6-digit delivery OTP"
                  className="w-32 px-3 py-2 text-center font-mono font-bold text-sm tracking-widest border border-stone-300 rounded-xl focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none"
                />
                <button
                  type="submit"
                  disabled={verifyingOtp || inlineOtp.length !== 6}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {verifyingOtp ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Award className="w-3.5 h-3.5" />
                  )}
                  <span>Verify Delivery</span>
                </button>
              </form>
            </div>

            {otpFeedback && (
              <div
                className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                  otpFeedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-red-50 text-red-700 border border-red-200'
                }`}
              >
                {otpFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                )}
                <span>{otpFeedback.text}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live GPS & Route Tracking Map */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald-600" />
            <span>Live Courier Navigation & Radar</span>
          </h3>
          <span className="text-xs text-stone-500">
            Donor and Shelter can view your pulse position in real time
          </span>
        </div>

        <LiveTrackingMap donation={donation} height="400px" allowBroadcast={true} />
      </div>

      {/* Pickup and Shelter Address Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2">
          <div className="font-bold text-emerald-800 flex items-center gap-1.5 uppercase tracking-wider text-[11px]">
            <MapPin className="w-3.5 h-3.5" />
            <span>Pickup: Donor Facility</span>
          </div>
          <div className="font-bold text-stone-900 text-sm">{donation.donorName}</div>
          <div className="text-stone-600">{donation.pickupAddress}</div>
          <div className="pt-2 flex items-center gap-3">
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${donation.latitude || 28.6139},${donation.longitude || 77.209}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-700 font-bold flex items-center gap-1 hover:underline"
            >
              <span>Get Directions</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2">
          <div className="font-bold text-blue-800 flex items-center gap-1.5 uppercase tracking-wider text-[11px]">
            <Building2 className="w-3.5 h-3.5" />
            <span>Dropoff: Recipient Shelter</span>
          </div>
          <div className="font-bold text-stone-900 text-sm">
            {donation.assignedNgoName || 'Verified Community Shelter'}
          </div>
          <div className="text-stone-600">
            {donation.dropoffAddress || 'Shelter Central Hub, Food Rescue Network'}
          </div>
          <div className="pt-2 flex items-center gap-3">
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${donation.dropoffLatitude || 28.5729},${donation.dropoffLongitude || 77.2215}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-700 font-bold flex items-center gap-1 hover:underline"
            >
              <span>Get Directions</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
