import React, { useState, useEffect, useRef } from 'react';
import { Donation } from '../types';
import {
  generateVerificationOtp,
  verifyPickupWithOtp,
  verifyDeliveryWithOtp,
} from '../services/dbService';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  KeyRound,
  RefreshCw,
  Clock,
  Truck,
  PackageCheck,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export type OtpVerificationMode = 'show_pickup' | 'verify_pickup' | 'show_delivery' | 'verify_delivery';

interface OtpVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  donation: Donation;
  mode: OtpVerificationMode;
  currentUserId: string;
  currentUserName: string;
  onSuccess?: () => void;
}

export const OtpVerificationModal: React.FC<OtpVerificationModalProps> = ({
  isOpen,
  onClose,
  donation,
  mode,
  currentUserName,
  onSuccess,
}) => {
  const isShowMode = mode === 'show_pickup' || mode === 'show_delivery';
  const otpScope: 'pickup' | 'delivery' =
    mode === 'show_pickup' || mode === 'verify_pickup' ? 'pickup' : 'delivery';

  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [generatedOtp, setGeneratedOtp] = useState<string>('');
  const [otpExpiresAt, setOtpExpiresAt] = useState<string>('');
  const [countdownSeconds, setCountdownSeconds] = useState<number>(0);

  const [loading, setLoading] = useState<boolean>(false);
  const [generatingOtp, setGeneratingOtp] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSuccessMsg(null);
    setOtpDigits(['', '', '', '', '', '']);
    setGeneratedOtp('');
    setOtpExpiresAt('');
    setCountdownSeconds(0);

    if (isShowMode) {
      handleGenerateOtp();
    } else {
      setTimeout(() => inputRefs.current[0]?.focus(), 100);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, donation.id, mode]);

  useEffect(() => {
    if (!otpExpiresAt) {
      setCountdownSeconds(0);
      return;
    }
    const updateCountdown = () => {
      const diff = Math.max(0, Math.floor((new Date(otpExpiresAt).getTime() - Date.now()) / 1000));
      setCountdownSeconds(diff);
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [otpExpiresAt]);

  const handleGenerateOtp = async () => {
    setGeneratingOtp(true);
    setError(null);
    try {
      const res = await generateVerificationOtp(donation.id, otpScope);
      setGeneratedOtp(res.otp);
      setOtpExpiresAt(res.expiresAt);
    } catch (err: any) {
      setError(err?.message || 'Could not generate 6-digit OTP.');
    } finally {
      setGeneratingOtp(false);
    }
  };

  const handleDigitChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, '');
    if (!clean) {
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      return;
    }
    if (clean.length > 1) {
      const chars = clean.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      chars.forEach((c, i) => {
        next[i] = c;
      });
      setOtpDigits(next);
      const focusIdx = Math.min(chars.length, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }
    const next = [...otpDigits];
    next[index] = clean;
    setOtpDigits(next);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const fullOtp = otpDigits.join('');

  const handleVerifySubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!/^\d{6}$/.test(fullOtp)) {
      setError('Please enter all 6 digits of the handover OTP.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res =
        mode === 'verify_pickup'
          ? await verifyPickupWithOtp(donation.id, fullOtp, currentUserName)
          : await verifyDeliveryWithOtp(donation.id, fullOtp, currentUserName);

      if (res.success) {
        setSuccessMsg(res.message);
        if (onSuccess) onSuccess();
        setTimeout(() => {
          onClose();
        }, 1600);
      } else {
        setError(res.message);
      }
    } catch (err: any) {
      setError(err?.message || 'Verification failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const titleMap: Record<OtpVerificationMode, string> = {
    show_pickup: 'Pickup Handover OTP',
    verify_pickup: 'Verify Pickup OTP',
    show_delivery: 'Delivery Handover OTP',
    verify_delivery: 'Verify Delivery OTP',
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-stone-200"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-stone-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm">{titleMap[mode]}</h3>
                <p className="text-[11px] text-stone-300 truncate max-w-[230px]">
                  {donation.foodName} • {donation.quantity} {donation.unit}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 transition-colors"
              aria-label="Close OTP dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-5">
            {donation.assignedVolunteerName && (
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-stone-700 font-medium">
                  <Truck className="w-4 h-4 text-emerald-600" />
                  <span>Assigned Volunteer: <strong>{donation.assignedVolunteerName}</strong></span>
                </div>
                {donation.assignedVolunteerPhone && (
                  <span className="text-stone-500 font-mono">{donation.assignedVolunteerPhone}</span>
                )}
              </div>
            )}

            {isShowMode ? (
              <div className="space-y-4">
                <p className="text-xs text-stone-600 leading-relaxed">
                  {mode === 'show_pickup'
                    ? 'Share this single-use 6-digit OTP with the assigned volunteer when they arrive to collect the food.'
                    : 'Share this single-use 6-digit delivery OTP with the assigned volunteer upon arrival. It expires in 15 minutes and can only be used once.'}
                </p>

                {generatingOtp ? (
                  <div className="py-8 flex flex-col items-center justify-center gap-2 text-stone-500">
                    <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
                    <span className="text-xs font-medium">Generating secure 6-digit OTP...</span>
                  </div>
                ) : generatedOtp ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 text-center space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">
                      6-Digit {otpScope === 'pickup' ? 'Pickup' : 'Delivery'} OTP
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      {generatedOtp.split('').map((digit, idx) => (
                        <span
                          key={idx}
                          className="w-10 h-12 rounded-xl bg-white border border-emerald-300 shadow-xs flex items-center justify-center text-2xl font-black font-mono text-stone-900"
                        >
                          {digit}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center justify-center gap-1.5 text-xs font-semibold">
                      <Clock className="w-3.5 h-3.5 text-emerald-600" />
                      {countdownSeconds > 0 ? (
                        <span className="text-emerald-800">
                          Expires in <span className="font-mono">{formatCountdown(countdownSeconds)}</span>
                        </span>
                      ) : (
                        <span className="text-red-600">OTP Expired — Regenerate below</span>
                      )}
                    </div>
                    <p className="text-[11px] text-emerald-700/80">
                      OTP hash is stored securely in Firebase. Never share publicly.
                    </p>
                  </div>
                ) : null}

                {error && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2 text-xs text-red-700">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleGenerateOtp}
                    disabled={generatingOtp}
                    className="flex-1 py-2.5 px-4 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${generatingOtp ? 'animate-spin' : ''}`} />
                    Regenerate OTP
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold transition-colors"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleVerifySubmit} className="space-y-4">
                <div className="text-center space-y-1">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-2">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    {mode === 'verify_pickup'
                      ? 'Ask the donor for the 6-digit Pickup OTP shown on their ResQBite dashboard.'
                      : 'Ask the receiving NGO or donor for the 6-digit Delivery OTP shown on their dashboard.'}
                  </p>
                </div>

                <div className="flex items-center justify-center gap-2">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={digit}
                      onChange={(e) => handleDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                      aria-label={`OTP digit ${idx + 1}`}
                      className="w-11 h-13 text-center text-xl font-black font-mono rounded-xl border-2 border-stone-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none transition-all text-stone-900 bg-stone-50 focus:bg-white"
                    />
                  ))}
                </div>

                {error && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2 text-xs text-red-700 font-medium">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {successMsg && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2 text-xs text-emerald-800 font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{successMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || fullOtp.length !== 6 || Boolean(successMsg)}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Verifying OTP...
                    </>
                  ) : (
                    <>
                      <PackageCheck className="w-4 h-4" />
                      {mode === 'verify_pickup' ? 'Verify Pickup' : 'Verify Delivery'}
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
