import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Building2,
  CheckCircle2,
  AlertTriangle,
  History,
  FileText,
  Scale,
  Clock,
  Loader2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  subscribeOrganizations,
  setOrganizationVerification,
  subscribeAuditLogs,
  adminReviewDispute,
} from '../services/dbService';
import { Organization, AuditLog, Donation, DisputeStatus } from '../types';
import {
  getLogicalDeliveryStatus,
  getVerificationMethodLabel,
  formatTimestamp,
} from '../utils/deliveryWorkflow';

interface AdminDashboardViewProps {
  donations: Donation[];
  onSelectDonation: (donation: Donation) => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  donations,
  onSelectDonation,
}) => {
  const { currentUser, isAdmin } = useAuth();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [activeAdminTab, setActiveAdminTab] = useState<'verification' | 'donations' | 'audit'>(
    'verification'
  );
  const [donationFilter, setDonationFilter] = useState<'all' | 'disputed' | 'verified' | 'completed'>(
    'all'
  );

  // Feedback banner state (no window.alert)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Org Verification modal state
  const [selectedOrg, setSelectedOrg] = useState<Organization | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // Dispute Review & Verification History modal state
  const [reviewDonation, setReviewDonation] = useState<Donation | null>(null);
  const [disputeStatusInput, setDisputeStatusInput] = useState<DisputeStatus>('under_review');
  const [disputeNotesInput, setDisputeNotesInput] = useState('');
  const [overrideComplete, setOverrideComplete] = useState(false);
  const [savingDispute, setSavingDispute] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    const unsubOrgs = subscribeOrganizations((list) => setOrganizations(list));
    const unsubLogs = subscribeAuditLogs((list) => setAuditLogs(list));
    return () => {
      unsubOrgs && unsubOrgs();
      unsubLogs && unsubLogs();
    };
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto my-20 p-8 bg-amber-50 rounded-3xl border border-amber-200 text-center space-y-4">
        <ShieldCheck className="w-12 h-12 text-amber-600 mx-auto" />
        <h2 className="text-xl font-bold text-amber-900">Administrator Access Required</h2>
        <p className="text-xs text-amber-800 leading-relaxed">
          This portal is reserved for authorized platform administrators and verification compliance officers.
        </p>
      </div>
    );
  }

  const pendingOrgs = organizations.filter((o) => o.verificationStatus === 'pending');
  const disputedDonationsCount = donations.filter(
    (d) => d.disputeStatus && ['disputed', 'under_review'].includes(d.disputeStatus)
  ).length;

  const filteredDonations = donations.filter((d) => {
    if (donationFilter === 'disputed') {
      return d.disputeStatus && ['disputed', 'under_review', 'resolved'].includes(d.disputeStatus);
    }
    if (donationFilter === 'verified') {
      return Boolean(d.verificationMethod || d.deliveryOtpVerifiedAt || d.recipientConfirmedAt);
    }
    if (donationFilter === 'completed') {
      return d.status === 'completed' || d.deliveryStatus === 'completed';
    }
    return true;
  });

  const handleVerify = async (status: 'verified' | 'rejected') => {
    if (!selectedOrg || !currentUser) return;
    setActionLoading(true);
    setFeedback(null);
    try {
      await setOrganizationVerification(selectedOrg.id, status, reviewNotes, currentUser.uid);
      setFeedback({
        type: 'success',
        text: `Organization "${selectedOrg.name}" marked as ${status}.`,
      });
      setSelectedOrg(null);
      setReviewNotes('');
    } catch (err: any) {
      setFeedback({ type: 'error', text: `Error updating verification: ${err.message}` });
    } finally {
      setActionLoading(false);
    }
  };

  const openDisputeReviewModal = (d: Donation) => {
    setReviewDonation(d);
    setDisputeStatusInput(d.disputeStatus && d.disputeStatus !== 'none' ? d.disputeStatus : 'under_review');
    setDisputeNotesInput(d.disputeNotes || '');
    setOverrideComplete(false);
  };

  const handleSaveDisputeReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewDonation) return;
    setSavingDispute(true);
    setFeedback(null);
    try {
      const res = await adminReviewDispute(
        reviewDonation.id,
        disputeStatusInput,
        disputeNotesInput,
        overrideComplete
      );
      if (res.success) {
        setFeedback({ type: 'success', text: res.message });
        setReviewDonation(null);
      } else {
        setFeedback({ type: 'error', text: res.message });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to save dispute determination.' });
    } finally {
      setSavingDispute(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Admin Header */}
      <div className="bg-gradient-to-r from-stone-900 via-stone-800 to-amber-950 rounded-3xl p-6 sm:p-8 text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold border border-amber-500/30">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            Root Platform Administration
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold mt-2 tracking-tight">
            Security, Verification & Dispute Operations
          </h1>
          <p className="text-stone-300 text-xs sm:text-sm mt-1">
            Review OTP verification methods, delivery completion timestamps, verification histories, and disputed deliveries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="bg-stone-800/80 p-3 rounded-2xl border border-stone-700 text-center">
            <span className="text-xs text-stone-400 block font-medium">Pending NGOs</span>
            <span className="text-2xl font-black text-amber-400">{pendingOrgs.length}</span>
          </div>
          <div className="bg-stone-800/80 p-3 rounded-2xl border border-stone-700 text-center">
            <span className="text-xs text-stone-400 block font-medium">Active Disputes</span>
            <span className="text-2xl font-black text-rose-400">{disputedDonationsCount}</span>
          </div>
          <div className="bg-stone-800/80 p-3 rounded-2xl border border-stone-700 text-center">
            <span className="text-xs text-stone-400 block font-medium">Total Rescues</span>
            <span className="text-2xl font-black text-emerald-400">{donations.length}</span>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-2xl text-xs font-semibold flex items-center justify-between gap-3 border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-bold uppercase cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center border-b border-stone-200 gap-6">
        <button
          onClick={() => setActiveAdminTab('verification')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            activeAdminTab === 'verification'
              ? 'border-amber-600 text-amber-900'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          <Building2 className="w-4 h-4" />
          NGO Verification Queue ({pendingOrgs.length})
        </button>

        <button
          onClick={() => setActiveAdminTab('donations')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            activeAdminTab === 'donations'
              ? 'border-amber-600 text-amber-900'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          <FileText className="w-4 h-4" />
          Delivery Verification & Disputes ({donations.length})
        </button>

        <button
          onClick={() => setActiveAdminTab('audit')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            activeAdminTab === 'audit'
              ? 'border-amber-600 text-amber-900'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          <History className="w-4 h-4" />
          Immutable Audit Logs ({auditLogs.length})
        </button>
      </div>

      {/* TAB 1: Verification Queue */}
      {activeAdminTab === 'verification' && (
        <div className="space-y-4">
          {pendingOrgs.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-3xl border border-stone-200 space-y-2">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h3 className="font-bold text-stone-900 text-base">Verification Queue Clear</h3>
              <p className="text-xs text-stone-500 max-w-sm mx-auto">
                All NGO applications have been reviewed and processed according to compliance guidelines.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pendingOrgs.map((org) => (
                <div
                  key={org.id}
                  className="bg-white p-5 rounded-2xl border border-amber-200 shadow-2xs space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-bold text-stone-900 text-base">{org.name}</h4>
                      <p className="text-xs text-stone-500 font-mono">Reg #: {org.registrationNumber}</p>
                    </div>
                    <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full uppercase">
                      Pending Audit
                    </span>
                  </div>

                  <div className="text-xs text-stone-600 space-y-1 bg-stone-50 p-3 rounded-xl">
                    <p>
                      <strong>Type:</strong> {org.type}
                    </p>
                    <p>
                      <strong>Location:</strong> {org.address}, {org.city}
                    </p>
                    <p>
                      <strong>Daily Intake:</strong> {org.capacityDailyMeals} Meals / Day
                    </p>
                    <p>
                      <strong>Contact:</strong> {org.contactEmail} | {org.contactPhone}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
                    <button
                      onClick={() => setSelectedOrg(org)}
                      className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs px-4 py-2 rounded-xl transition-colors cursor-pointer"
                    >
                      Review & Decide
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Delivery Verification, Completion & Disputes */}
      {activeAdminTab === 'donations' && (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-stone-900 text-base">
                Delivery Verification & Dispute Review
              </h3>
              <p className="text-xs text-stone-500">
                Inspect verification method, OTP/confirmation history, delivery completion time, and disputes.
              </p>
            </div>
            <div className="flex items-center gap-1.5 bg-stone-100 p-1 rounded-xl text-xs font-bold">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'disputed', label: 'Disputed' },
                  { id: 'verified', label: 'Verified' },
                  { id: 'completed', label: 'Completed' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDonationFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                    donationFilter === tab.id
                      ? 'bg-white text-stone-900 shadow-2xs'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-stone-100">
            {filteredDonations.map((d) => {
              const logical = getLogicalDeliveryStatus(d);
              const completedTime = formatTimestamp(
                d.deliveryCompletedAt || d.deliveredAt || d.completedAt,
                'Not completed'
              );
              const methodLabel = getVerificationMethodLabel(d.verificationMethod);

              return (
                <div
                  key={d.id}
                  className="py-4 hover:bg-stone-50/70 rounded-xl px-3 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-stone-900 text-sm">{d.foodName}</span>
                      <span className="text-stone-400 font-mono">({d.id.slice(0, 8)})</span>
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${logical.badgeClass}`}>
                        {logical.label}
                      </span>
                      {d.disputeStatus && d.disputeStatus !== 'none' && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                          Dispute: {d.disputeStatus.replace('_', ' ')}
                        </span>
                      )}
                    </div>

                    <p className="text-stone-500">
                      Donor: <strong>{d.donorName}</strong> • NGO:{' '}
                      <strong>{d.assignedNgoName || 'Unassigned'}</strong> • Volunteer:{' '}
                      <strong>{d.assignedVolunteerName || 'Unassigned'}</strong>
                    </p>

                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-stone-600">
                      <span>
                        <strong>Verification Method:</strong> {methodLabel}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-stone-400" />
                        <strong>Completed At:</strong> {completedTime}
                      </span>
                      {typeof d.deliveryOtpAttempts === 'number' && d.deliveryOtpAttempts > 0 && (
                        <span className="text-amber-700">
                          Failed OTP Attempts: {d.deliveryOtpAttempts}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openDisputeReviewModal(d)}
                      className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Scale className="w-3.5 h-3.5" />
                      Review Dispute & History
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectDonation(d)}
                      className="px-3 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-100 font-bold text-emerald-700 cursor-pointer"
                    >
                      Inspect Details →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: Audit Trail */}
      {activeAdminTab === 'audit' && (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4 shadow-2xs">
          <h3 className="font-bold text-stone-900 text-base">Real-Time System Audit Trail</h3>
          <p className="text-xs text-stone-500">
            Immutable log entries recording OTP verifications, recipient confirmations, administrative dispute reviews, and status updates.
          </p>

          <div className="divide-y divide-stone-100 font-mono text-xs">
            {auditLogs.map((log) => (
              <div key={log.id} className="py-3 flex flex-col sm:flex-row justify-between gap-2">
                <div className="space-y-0.5">
                  <span className="font-bold text-stone-900">{log.action}</span>
                  <p className="text-stone-600 font-sans">{log.details}</p>
                </div>
                <div className="text-right shrink-0 text-stone-400 text-[11px]">
                  <span>{formatTimestamp(log.timestamp)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* NGO Verification Decision Modal */}
      {selectedOrg && (
        <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 animate-in fade-in zoom-in-95">
            <h2 className="text-lg font-bold text-stone-900">
              Review NGO Verification: {selectedOrg.name}
            </h2>
            <div className="bg-stone-50 p-3 rounded-xl text-xs space-y-1 text-stone-600">
              <p>
                <strong>Registration ID:</strong> {selectedOrg.registrationNumber}
              </p>
              <p>
                <strong>Address:</strong> {selectedOrg.address}, {selectedOrg.city}
              </p>
              <p>
                <strong>Intake Capacity:</strong> {selectedOrg.capacityDailyMeals} Meals / Day
              </p>
            </div>

            <div>
              <label className="font-semibold text-stone-700 text-xs block mb-1">
                Auditor Review Notes & Justification:
              </label>
              <textarea
                rows={3}
                placeholder="e.g. Verified through State NGO Portal. Registration documents validated."
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 outline-hidden"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3">
              <button
                type="button"
                onClick={() => setSelectedOrg(null)}
                className="px-4 py-2 rounded-xl border border-stone-200 font-medium text-xs text-stone-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleVerify('rejected')}
                disabled={actionLoading}
                className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-4 py-2 rounded-xl"
              >
                Reject Application
              </button>
              <button
                type="button"
                onClick={() => handleVerify('verified')}
                disabled={actionLoading}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-5 py-2 rounded-xl"
              >
                Approve & Grant Verified Status
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Dispute Review & Verification History Modal */}
      {reviewDonation && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 space-y-5 shadow-2xl border border-stone-200 my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-stone-900 flex items-center gap-2">
                  <Scale className="w-5 h-5 text-amber-600" />
                  Delivery Verification History & Dispute Review
                </h2>
                <p className="text-xs text-stone-500">
                  {reviewDonation.foodName} • ID: {reviewDonation.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewDonation(null)}
                className="p-1.5 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-stone-50 p-4 rounded-2xl border border-stone-200">
              <div>
                <span className="text-stone-400 block">Delivery Status</span>
                <strong className="text-stone-900">
                  {getLogicalDeliveryStatus(reviewDonation).label}
                </strong>
              </div>
              <div>
                <span className="text-stone-400 block">Verification Method</span>
                <strong className="text-stone-900">
                  {getVerificationMethodLabel(reviewDonation.verificationMethod)}
                </strong>
              </div>
              <div>
                <span className="text-stone-400 block">OTP Verified At</span>
                <strong className="text-stone-900">
                  {formatTimestamp(reviewDonation.deliveryOtpVerifiedAt, 'Not verified')}
                </strong>
              </div>
              <div>
                <span className="text-stone-400 block">Recipient Confirmed</span>
                <strong className="text-stone-900">
                  {reviewDonation.recipientConfirmedAt
                    ? `${formatTimestamp(reviewDonation.recipientConfirmedAt)} (UID: ${reviewDonation.recipientConfirmedBy?.slice(0, 8) || 'N/A'})`
                    : 'Not confirmed'}
                </strong>
              </div>
              <div>
                <span className="text-stone-400 block">Delivery Completed At</span>
                <strong className="text-stone-900">
                  {formatTimestamp(
                    reviewDonation.deliveryCompletedAt ||
                      reviewDonation.deliveredAt ||
                      reviewDonation.completedAt,
                    'Pending'
                  )}
                </strong>
              </div>
              <div>
                <span className="text-stone-400 block">Failed OTP Attempts</span>
                <strong className="text-stone-900">{reviewDonation.deliveryOtpAttempts || 0}</strong>
              </div>
            </div>

            {/* Verification & Delivery History */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-600">
                Verification & Delivery History
              </h3>
              <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                {(reviewDonation.timeline || []).map((entry, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs flex justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold text-stone-800 uppercase">
                        {entry.status.replace('_', ' ')}
                      </span>
                      <p className="text-[11px] text-stone-600">
                        {entry.actorName} {entry.note ? `— ${entry.note}` : ''}
                      </p>
                    </div>
                    <span className="text-[10px] text-stone-400 shrink-0">
                      {formatTimestamp(entry.timestamp)}
                    </span>
                  </div>
                ))}
                {auditLogs
                  .filter((l) => l.targetId === reviewDonation.id)
                  .map((log) => (
                    <div
                      key={log.id}
                      className="p-2.5 rounded-xl bg-amber-50/60 border border-amber-200 text-xs flex justify-between gap-2"
                    >
                      <div>
                        <span className="font-bold font-mono text-amber-950">{log.action}</span>
                        <p className="text-[11px] text-stone-600">{log.details}</p>
                      </div>
                      <span className="text-[10px] text-stone-400 shrink-0">
                        {formatTimestamp(log.timestamp)}
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            {/* Dispute Resolution Form */}
            <form onSubmit={handleSaveDisputeReview} className="space-y-3 pt-2 border-t border-stone-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-stone-700 block mb-1">Dispute Status</label>
                  <select
                    value={disputeStatusInput}
                    onChange={(e) => setDisputeStatusInput(e.target.value as DisputeStatus)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 bg-white"
                  >
                    <option value="under_review">Under Review</option>
                    <option value="disputed">Disputed</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
                <div className="flex items-end pb-1.5">
                  <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overrideComplete}
                      onChange={(e) => setOverrideComplete(e.target.checked)}
                      className="rounded border-stone-300 text-emerald-600"
                    />
                    Mark Delivery Completed (Admin Override)
                  </label>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-stone-700 block mb-1">
                  Admin Resolution Notes
                </label>
                <textarea
                  rows={3}
                  value={disputeNotesInput}
                  onChange={(e) => setDisputeNotesInput(e.target.value)}
                  placeholder="Enter verification determination, evidence reviewed, and resolution summary..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewDonation(null)}
                  className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDispute}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {savingDispute && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Dispute Review
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
