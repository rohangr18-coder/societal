import React, { useState, useEffect } from 'react';
import {
  Utensils,
  Building2,
  Bike,
  Clock,
  MapPin,
  CheckCircle2,
  PlusCircle,
  AlertTriangle,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Loader2,
  Phone,
  Award,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Donation, DonationStatus, UserRole } from '../types';
import {
  updateDonationStatus,
  generateVerificationOtp,
  verifyDeliveryWithOtp,
  confirmDeliveryReceived,
} from '../services/dbService';
import { isDonationExpired } from '../utils/foodSafety';
import {
  getLogicalDeliveryStatus,
  getVerificationMethodLabel,
  formatTimestamp,
} from '../utils/deliveryWorkflow';
import { OtpVerificationModal, OtpVerificationMode } from './OtpVerificationModal';

interface DashboardViewProps {
  donations: Donation[];
  onSelectDonation: (donation: Donation) => void;
  onOpenCreate: () => void;
  onNavigate: (tab: string) => void;
}

interface GeneratedOtpInfo {
  otp: string;
  expiresAt: string;
  mode: 'pickup' | 'delivery';
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  donations,
  onSelectDonation,
  onOpenCreate,
  onNavigate,
}) => {
  const { currentUser, userProfile } = useAuth();

  const currentRole: UserRole = userProfile?.role || 'donor';
  const [activeRoleView, setActiveRoleView] = useState<UserRole>(currentRole);
  const [actionLoading, setActionLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [dashboardSuccess, setDashboardSuccess] = useState<string | null>(null);

  // Per-donation generated OTPs stored strictly in ephemeral local React state
  const [otpCache, setOtpCache] = useState<Record<string, GeneratedOtpInfo>>({});
  const [otpLoadingId, setOtpLoadingId] = useState<string | null>(null);
  const [, setTick] = useState(0);

  // Volunteer inline OTP inputs per donation
  const [volunteerOtps, setVolunteerOtps] = useState<Record<string, string>>({});
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  // Recipient confirmation modal dialog
  const [confirmModalDonation, setConfirmModalDonation] = useState<Donation | null>(null);
  const [confirmingReceipt, setConfirmingReceipt] = useState(false);

  // Modal for Pickup/Delivery OTP keypad
  const [otpModal, setOtpModal] = useState<{
    isOpen: boolean;
    mode: OtpVerificationMode;
    donation: Donation | null;
  }>({ isOpen: false, mode: 'verify_pickup', donation: null });

  // Live countdown ticker when any generated OTP is displayed
  useEffect(() => {
    if (Object.keys(otpCache).length === 0) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [otpCache]);

  const isExpiredItem = (d: Donation): boolean =>
    d.status === 'expired' ||
    (['available', 'requested', 'accepted', 'scheduled'].includes(d.status) &&
      isDonationExpired(d).isExpired);

  const donorDonations = donations.filter((d) => d.donorId === currentUser?.uid);
  const pendingRequestsForDonor = donorDonations.filter(
    (d) => d.status === 'requested' && !isExpiredItem(d)
  );
  const ngoClaimedDonations = donations.filter((d) => d.assignedNgoId === currentUser?.uid);
  const volunteerAssignedDonations = donations.filter((d) => d.assignedVolunteerId === currentUser?.uid);

  const getRemainingLabel = (expiresAt: string): { text: string; expired: boolean } => {
    const diff = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000);
    if (Number.isNaN(diff) || diff <= 0) return { text: 'Expired', expired: true };
    const m = Math.floor(diff / 60);
    const s = diff % 60;
    return { text: `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`, expired: false };
  };

  const handleQuickStatus = async (donation: Donation, newStatus: DonationStatus, note: string) => {
    if (!currentUser) return;
    setDashboardError(null);
    setDashboardSuccess(null);
    if (newStatus !== 'cancelled' && isExpiredItem(donation)) {
      setDashboardError(
        `Food Safety Guard: "${donation.foodName}" has expired and can no longer be accepted or re-opened.`
      );
      return;
    }
    setActionLoading(true);
    try {
      const actorName = userProfile?.displayName || 'User';
      const extra =
        newStatus === 'available'
          ? { assignedNgoId: '', assignedNgoName: '', claimLock: '' }
          : undefined;
      await updateDonationStatus(donation.id, newStatus, actorName, currentUser.uid, note, extra);
    } catch (err: any) {
      setDashboardError(`Error updating status: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleGenerateOtp = async (
    e: React.MouseEvent,
    donation: Donation,
    mode: 'pickup' | 'delivery'
  ) => {
    e.stopPropagation();
    setDashboardError(null);
    setDashboardSuccess(null);
    setOtpLoadingId(donation.id);
    try {
      const res = await generateVerificationOtp(donation.id, mode);
      setOtpCache((prev) => ({
        ...prev,
        [donation.id]: { otp: res.otp, expiresAt: res.expiresAt, mode },
      }));
    } catch (err: any) {
      setDashboardError(err?.message || 'Could not generate 6-digit OTP.');
    } finally {
      setOtpLoadingId(null);
    }
  };

  const handleVolunteerVerifyDelivery = async (e: React.FormEvent, donation: Donation) => {
    e.preventDefault();
    e.stopPropagation();
    const code = (volunteerOtps[donation.id] || '').replace(/\D/g, '').slice(0, 6);
    if (code.length !== 6) {
      setDashboardError('Please enter a valid 6-digit delivery OTP.');
      return;
    }
    setVerifyingId(donation.id);
    setDashboardError(null);
    setDashboardSuccess(null);
    try {
      const actorName =
        userProfile?.displayName || currentUser?.email?.split('@')[0] || 'Volunteer Courier';
      const res = await verifyDeliveryWithOtp(donation.id, code, actorName);
      if (res.success) {
        setDashboardSuccess(res.message);
        setVolunteerOtps((prev) => ({ ...prev, [donation.id]: '' }));
      } else {
        setDashboardError(res.message);
      }
    } catch (err: any) {
      setDashboardError(err?.message || 'Delivery OTP verification failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleConfirmReceivedSubmit = async () => {
    if (!confirmModalDonation || !currentUser) return;
    setConfirmingReceipt(true);
    setDashboardError(null);
    setDashboardSuccess(null);
    try {
      const actorName =
        userProfile?.displayName || currentUser.email?.split('@')[0] || 'Recipient';
      const res = await confirmDeliveryReceived(confirmModalDonation.id, actorName);
      if (res.success) {
        setDashboardSuccess(res.message);
        setConfirmModalDonation(null);
      } else {
        setDashboardError(res.message);
      }
    } catch (err: any) {
      setDashboardError(err?.message || 'Could not confirm receipt.');
    } finally {
      setConfirmingReceipt(false);
    }
  };

  const renderVerificationSection = (d: Donation, viewerRole: 'donor' | 'ngo') => {
    const logical = getLogicalDeliveryStatus(d);
    const cachedOtp = otpCache[d.id];
    const isAuthorizedRecipient = Boolean(
      currentUser &&
        (viewerRole === 'ngo'
          ? d.assignedNgoId === currentUser.uid
          : !d.assignedNgoId && d.donorId === currentUser.uid)
    );
    const canGenerateDeliveryOtp =
      ['picked_up', 'in_transit', 'delivered'].includes(d.status) && !d.deliveryOtpUsed;
    const canGeneratePickupOtp =
      viewerRole === 'donor' && !isExpiredItem(d) && ['accepted', 'scheduled'].includes(d.status);
    const canConfirmReceived =
      isAuthorizedRecipient &&
      ['picked_up', 'in_transit', 'delivered'].includes(d.status) &&
      !d.recipientConfirmedAt;

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="mt-3 pt-3 border-t border-stone-100 space-y-2.5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${logical.badgeClass}`}>
              {logical.label}
            </span>
            {d.deliveryOtpUsed && !d.recipientConfirmedAt && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                OTP Verified — Pending Recipient Confirmation
              </span>
            )}
            {d.verificationMethod && (
              <span className="text-[11px] text-stone-500">
                Method: <strong className="text-stone-700">{getVerificationMethodLabel(d.verificationMethod)}</strong>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canGeneratePickupOtp && (
              <button
                type="button"
                onClick={(e) => handleGenerateOtp(e, d, 'pickup')}
                disabled={otpLoadingId === d.id}
                className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {otpLoadingId === d.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <KeyRound className="w-3.5 h-3.5" />
                )}
                <span>{cachedOtp?.mode === 'pickup' ? 'Regenerate Pickup OTP' : 'Show Pickup OTP'}</span>
              </button>
            )}

            {canGenerateDeliveryOtp && (
              <button
                type="button"
                onClick={(e) => handleGenerateOtp(e, d, 'delivery')}
                disabled={otpLoadingId === d.id}
                className="px-3 py-1.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-950 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {otpLoadingId === d.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <KeyRound className="w-3.5 h-3.5" />
                )}
                <span>
                  {cachedOtp?.mode === 'delivery' ? 'Regenerate Delivery OTP' : 'Generate Delivery OTP'}
                </span>
              </button>
            )}

            {canConfirmReceived && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmModalDonation(d);
                }}
                className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Confirm Received</span>
              </button>
            )}
          </div>
        </div>

        {/* Assigned Volunteer Info */}
        {d.assignedVolunteerName && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-600 bg-stone-50 px-3 py-2 rounded-xl border border-stone-200">
            <span className="flex items-center gap-1 font-semibold text-stone-800">
              <Bike className="w-3.5 h-3.5 text-emerald-600" />
              Assigned Volunteer: {d.assignedVolunteerName}
            </span>
            {d.assignedVolunteerPhone && (
              <span className="flex items-center gap-1 font-mono text-stone-500">
                <Phone className="w-3 h-3" />
                {d.assignedVolunteerPhone}
              </span>
            )}
            {d.deliveryOtpExpiresAt && !d.deliveryOtpUsed && (
              <span className="ml-auto text-stone-500">
                OTP Expiry: <strong>{formatTimestamp(d.deliveryOtpExpiresAt)}</strong>
              </span>
            )}
          </div>
        )}

        {/* Active Generated 6-Digit OTP Display */}
        {cachedOtp && !(cachedOtp.mode === 'delivery' && d.deliveryOtpUsed) && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                {cachedOtp.mode === 'pickup' ? 'Pickup Handover OTP' : 'Delivery Handover OTP'}
              </div>
              <p className="text-[11px] text-emerald-700 mt-0.5">
                Share this 6-digit OTP only with the assigned volunteer at handover.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="px-4 py-2 rounded-xl bg-white border border-emerald-300 font-mono text-xl font-black tracking-[0.25em] text-stone-900 shadow-2xs">
                {cachedOtp.otp}
              </span>
              <div className="text-right text-[11px]">
                <span className="block text-stone-500">Expires in</span>
                <span
                  className={`font-mono font-bold ${
                    getRemainingLabel(cachedOtp.expiresAt).expired ? 'text-red-600' : 'text-emerald-800'
                  }`}
                >
                  {getRemainingLabel(cachedOtp.expiresAt).text}
                </span>
              </div>
              <button
                type="button"
                onClick={(e) => handleGenerateOtp(e, d, cachedOtp.mode)}
                className="p-2 rounded-xl bg-white border border-emerald-200 hover:bg-emerald-100 text-emerald-800"
                title="Regenerate OTP"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Greeting & Role Switcher */}
      <div className="bg-gradient-to-r from-emerald-800 to-teal-900 rounded-3xl p-6 sm:p-8 text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-md">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-700/60 text-emerald-200 text-xs font-semibold">
            Role: <span className="uppercase font-bold text-white">{userProfile?.role || 'Donor'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Welcome back, {userProfile?.displayName || currentUser?.email?.split('@')[0]}
          </h1>
          <p className="text-emerald-100/80 text-xs sm:text-sm">
            Manage your food donations, OTP delivery verification, and real-time rescue logs.
          </p>
        </div>

        {/* Perspective Switcher */}
        <div className="bg-emerald-950/60 p-1.5 rounded-2xl border border-emerald-700/50 flex items-center gap-1">
          <button
            onClick={() => setActiveRoleView('donor')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeRoleView === 'donor'
                ? 'bg-amber-500 text-stone-950 shadow-xs'
                : 'text-emerald-200 hover:text-white'
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            Donor View
          </button>
          <button
            onClick={() => setActiveRoleView('ngo')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeRoleView === 'ngo'
                ? 'bg-amber-500 text-stone-950 shadow-xs'
                : 'text-emerald-200 hover:text-white'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            NGO View
          </button>
          <button
            onClick={() => setActiveRoleView('volunteer')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeRoleView === 'volunteer'
                ? 'bg-amber-500 text-stone-950 shadow-xs'
                : 'text-emerald-200 hover:text-white'
            }`}
          >
            <Bike className="w-3.5 h-3.5" />
            Volunteer View
          </button>
        </div>
      </div>

      {dashboardError && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{dashboardError}</span>
          </div>
          <button
            onClick={() => setDashboardError(null)}
            className="text-red-700 hover:text-red-900 font-bold uppercase cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {dashboardSuccess && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{dashboardSuccess}</span>
          </div>
          <button
            onClick={() => setDashboardSuccess(null)}
            className="text-emerald-700 hover:text-emerald-900 font-bold uppercase cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ========================================================= */}
      {/* DONOR DASHBOARD VIEW */}
      {/* ========================================================= */}
      {activeRoleView === 'donor' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs">
              <span className="text-xs text-stone-500 font-medium block">Total Donations Created</span>
              <span className="text-3xl font-extrabold text-stone-900 mt-1 block">
                {donorDonations.length}
              </span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs">
              <span className="text-xs text-stone-500 font-medium block">Pending NGO Requests</span>
              <span className="text-3xl font-extrabold text-orange-600 mt-1 block">
                {pendingRequestsForDonor.length}
              </span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs">
              <span className="text-xs text-stone-500 font-medium block">Successfully Delivered</span>
              <span className="text-3xl font-extrabold text-emerald-700 mt-1 block">
                {donorDonations.filter((d) => ['delivered', 'completed'].includes(d.status)).length}
              </span>
            </div>
          </div>

          {pendingRequestsForDonor.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-3xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                Action Required: NGO Claim Requests Awaiting Your Acceptance
              </div>
              <div className="divide-y divide-amber-200/60">
                {pendingRequestsForDonor.map((d) => (
                  <div
                    key={d.id}
                    className="pt-3 pb-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <h4 className="font-bold text-stone-900 text-sm">{d.foodName}</h4>
                      <p className="text-xs text-stone-600">
                        Requested by: <strong>{d.assignedNgoName || 'Verified NGO Partner'}</strong> (
                        {d.quantity} {d.unit})
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleQuickStatus(d, 'accepted', 'Donor confirmed NGO request.')}
                        disabled={actionLoading}
                        className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs px-4 py-2 rounded-xl cursor-pointer"
                      >
                        Accept Request
                      </button>
                      <button
                        onClick={() => handleQuickStatus(d, 'available', 'Donor declined NGO claim.')}
                        disabled={actionLoading}
                        className="bg-stone-200 hover:bg-stone-300 text-stone-700 font-bold text-xs px-3.5 py-2 rounded-xl cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-stone-900">My Surplus Food Listings</h2>
                <p className="text-xs text-stone-500">
                  Manage handover OTPs, assigned volunteers, and recipient confirmation
                </p>
              </div>
              <button
                onClick={onOpenCreate}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs px-4 py-2 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                New Donation
              </button>
            </div>

            {donorDonations.length === 0 ? (
              <div className="py-12 text-center text-stone-400 space-y-2">
                <Utensils className="w-10 h-10 mx-auto text-stone-300" />
                <p className="text-sm font-medium">You haven't posted any food donations yet.</p>
                <button
                  onClick={onOpenCreate}
                  className="text-xs font-bold text-emerald-700 hover:underline"
                >
                  Create your first surplus listing →
                </button>
              </div>
            ) : (
              <div className="divide-y divide-stone-100">
                {donorDonations.map((d) => (
                  <div
                    key={d.id}
                    onClick={() => onSelectDonation(d)}
                    className="py-4 hover:bg-stone-50/70 rounded-xl px-3 transition-colors cursor-pointer"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-stone-900 text-sm">{d.foodName}</span>
                          <span className="text-xs text-stone-500">
                            ({d.quantity} {d.unit})
                          </span>
                        </div>
                        <div className="text-xs text-stone-500 flex items-center gap-3">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> Deadline: {d.pickupDeadline}
                          </span>
                          <span className="flex items-center gap-1 truncate max-w-[200px]">
                            <MapPin className="w-3.5 h-3.5" /> {d.pickupAddress}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-emerald-700 shrink-0">
                        View Timeline →
                      </span>
                    </div>
                    {renderVerificationSection(d, 'donor')}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* NGO / SHELTER DASHBOARD VIEW */}
      {/* ========================================================= */}
      {activeRoleView === 'ngo' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs">
              <span className="text-xs text-stone-500 font-medium block">Claimed Rescues</span>
              <span className="text-3xl font-extrabold text-stone-900 mt-1 block">
                {ngoClaimedDonations.length}
              </span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs">
              <span className="text-xs text-stone-500 font-medium block">Available in City</span>
              <span className="text-3xl font-extrabold text-emerald-700 mt-1 block">
                {donations.filter((d) => d.status === 'available' && !isExpiredItem(d)).length}
              </span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs">
              <span className="text-xs text-stone-500 font-medium block">Verified Partner Status</span>
              <span className="text-sm font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full inline-block mt-2">
                Verified Organization
              </span>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-stone-900">Our Organization's Rescues</h2>
                <p className="text-xs text-stone-500">
                  Generate delivery OTPs for incoming couriers or confirm received directly
                </p>
              </div>
              <button
                onClick={() => onNavigate('browse')}
                className="text-xs font-bold text-emerald-700 hover:underline"
              >
                Browse & Claim More Surplus →
              </button>
            </div>

            {ngoClaimedDonations.length === 0 ? (
              <div className="py-12 text-center text-stone-400 space-y-2">
                <Building2 className="w-10 h-10 mx-auto text-stone-300" />
                <p className="text-sm font-medium">No food donations currently claimed by your organization.</p>
                <button
                  onClick={() => onNavigate('browse')}
                  className="bg-emerald-600 text-white font-semibold text-xs px-4 py-2 rounded-xl mt-2 cursor-pointer"
                >
                  Explore Surplus Radar
                </button>
              </div>
            ) : (
              <div className="divide-y divide-stone-100">
                {ngoClaimedDonations.map((d) => (
                  <div
                    key={d.id}
                    onClick={() => onSelectDonation(d)}
                    className="py-4 hover:bg-stone-50/70 rounded-xl px-3 transition-colors cursor-pointer"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h4 className="font-bold text-stone-900 text-sm">{d.foodName}</h4>
                        <p className="text-xs text-stone-500">
                          {d.quantity} {d.unit} | Donor: {d.donorName}
                        </p>
                      </div>
                      <span className="text-xs font-bold text-emerald-700">Track Progress →</span>
                    </div>
                    {renderVerificationSection(d, 'ngo')}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* VOLUNTEER DASHBOARD VIEW */}
      {/* ========================================================= */}
      {activeRoleView === 'volunteer' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs">
              <span className="text-xs text-stone-500 font-medium block">Active Courier Tasks</span>
              <span className="text-3xl font-extrabold text-blue-600 mt-1 block">
                {
                  volunteerAssignedDonations.filter((d) =>
                    ['accepted', 'scheduled', 'picked_up', 'in_transit'].includes(d.status)
                  ).length
                }
              </span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs">
              <span className="text-xs text-stone-500 font-medium block">Completed Deliveries</span>
              <span className="text-3xl font-extrabold text-emerald-700 mt-1 block">
                {
                  volunteerAssignedDonations.filter((d) =>
                    ['delivered', 'completed'].includes(d.status)
                  ).length
                }
              </span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs">
              <span className="text-xs text-stone-500 font-medium block">Duty Readiness</span>
              <span className="text-sm font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full inline-block mt-2">
                Available on Radar
              </span>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4 shadow-2xs">
            <h2 className="text-lg font-bold text-stone-900">My Courier Assignments</h2>
            {volunteerAssignedDonations.length === 0 ? (
              <div className="py-12 text-center text-stone-400 space-y-2">
                <Bike className="w-10 h-10 mx-auto text-stone-300" />
                <p className="text-sm font-medium">No pickup missions currently assigned to you.</p>
                <p className="text-xs text-stone-500 max-w-sm mx-auto">
                  Browse accepted donations waiting for courier dispatch to claim a run.
                </p>
                <button
                  onClick={() => onNavigate('browse')}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-4 py-2 rounded-xl mt-2 cursor-pointer"
                >
                  Find Open Pickups
                </button>
              </div>
            ) : (
              <div className="divide-y divide-stone-100">
                {volunteerAssignedDonations.map((d) => {
                  const logical = getLogicalDeliveryStatus(d);
                  const canVerifyPickup = !isExpiredItem(d) && ['accepted', 'scheduled'].includes(d.status);
                  const canVerifyDelivery =
                    ['picked_up', 'in_transit'].includes(d.status) && !d.deliveryOtpUsed;
                  const otpVal = volunteerOtps[d.id] || '';

                  return (
                    <div
                      key={d.id}
                      onClick={() => onSelectDonation(d)}
                      className="py-4 hover:bg-stone-50/70 rounded-xl px-3 transition-colors cursor-pointer space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-stone-900 text-sm">{d.foodName}</h4>
                            <span
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${logical.badgeClass}`}
                            >
                              {logical.label}
                            </span>
                          </div>
                          <p className="text-xs text-stone-500 mt-0.5">
                            Pickup: {d.pickupAddress} | Deliver to: {d.assignedNgoName || 'Shelter'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          {canVerifyPickup && (
                            <button
                              type="button"
                              onClick={() =>
                                setOtpModal({ isOpen: true, mode: 'verify_pickup', donation: d })
                              }
                              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              Verify Pickup OTP
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectDonation(d)}
                            className="text-xs font-bold text-emerald-700 px-2 py-1"
                          >
                            Open Mission →
                          </button>
                        </div>
                      </div>

                      {canVerifyDelivery && (
                        <form
                          onSubmit={(e) => handleVolunteerVerifyDelivery(e, d)}
                          onClick={(e) => e.stopPropagation()}
                          className="bg-stone-50 border border-stone-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="text-xs text-stone-700">
                            <span className="font-bold">Delivery Verification:</span> Enter 6-digit OTP from{' '}
                            <strong>{d.assignedNgoName || d.donorName}</strong>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              placeholder="6-digit OTP"
                              value={otpVal}
                              onChange={(e) =>
                                setVolunteerOtps((prev) => ({
                                  ...prev,
                                  [d.id]: e.target.value.replace(/\D/g, '').slice(0, 6),
                                }))
                              }
                              className="w-32 px-3 py-1.5 text-center font-mono font-bold text-xs tracking-widest border border-stone-300 rounded-xl bg-white"
                            />
                            <button
                              type="submit"
                              disabled={verifyingId === d.id || otpVal.length !== 6}
                              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              {verifyingId === d.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Award className="w-3.5 h-3.5" />
                              )}
                              <span>Verify Delivery</span>
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Recipient Confirmation Dialog */}
      {confirmModalDonation && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-stone-900 text-base">Confirm Food Delivery Received</h3>
                <p className="text-xs text-stone-500">
                  {confirmModalDonation.foodName} • {confirmModalDonation.quantity}{' '}
                  {confirmModalDonation.unit}
                </p>
              </div>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              This will save your user UID and a Firebase server timestamp as verified proof of receipt, update delivery status, and record this action in the delivery history.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModalDonation(null)}
                disabled={confirmingReceipt}
                className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-600 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReceivedSubmit}
                disabled={confirmingReceipt}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {confirmingReceipt && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm Received
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Volunteer OTP Modal */}
      {otpModal.isOpen && otpModal.donation && (
        <OtpVerificationModal
          isOpen={otpModal.isOpen}
          mode={otpModal.mode}
          donation={otpModal.donation}
          currentUserId={currentUser?.uid || ''}
          currentUserName={userProfile?.displayName || currentUser?.email?.split('@')[0] || 'User'}
          onClose={() => setOtpModal({ isOpen: false, mode: 'verify_pickup', donation: null })}
          onSuccess={() => {
            setDashboardSuccess('OTP verification succeeded!');
          }}
        />
      )}
    </div>
  );
};
