export type UserRole = 'donor' | 'ngo' | 'volunteer' | 'admin';

export type DonationStatus =
  | 'available'
  | 'requested'
  | 'accepted'
  | 'scheduled'
  | 'picked_up'
  | 'in_transit'
  | 'delivered'
  | 'completed'
  | 'cancelled'
  | 'expired';

export type DeliveryWorkflowStatus =
  | 'pending_assignment'
  | 'volunteer_assigned'
  | 'pickup_completed'
  | 'out_for_delivery'
  | 'awaiting_delivery_verification'
  | 'otp_verified'
  | 'delivery_confirmed'
  | 'completed';

export type VerificationMethod =
  | 'otp'
  | 'recipient_confirmation'
  | 'otp_and_recipient'
  | 'admin_override';

export type DisputeStatus = 'none' | 'disputed' | 'under_review' | 'resolved';

export interface TimelineEntry {
  status: DonationStatus;
  timestamp: string;
  actorName: string;
  actorId?: string;
  note?: string;
}

export interface NotificationPreferences {
  // Donor preferences
  donorOnClaimed?: boolean;
  donorOnPickup?: boolean;
  donorOnDelivered?: boolean;
  // Volunteer preferences
  volunteerNearby?: boolean;
  volunteerUrgent?: boolean;
  volunteerRouteUpdates?: boolean;
  // Admin preferences
  adminNewDonations?: boolean;
  adminUrgentEscalations?: boolean;
  adminNgoRegistrations?: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role?: UserRole;
  phoneNumber?: string;
  phone?: string;
  organizationId?: string;
  preferredLanguage?: 'en' | 'kn' | 'hi' | 'ta';
  pushNotificationsEnabled?: boolean;
  pushNotificationPermission?: 'default' | 'granted' | 'denied';
  fcmToken?: string;
  fcmTokens?: string[];
  lastTokenUpdate?: string;
  notificationRadiusKm?: number;
  notificationPreferences?: NotificationPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface Donation {
  id: string;
  donorId: string;
  donorName: string;
  foodName: string;
  category: string;
  description: string;
  quantity: number;
  unit: string;
  servings?: number;
  prepTime?: string;
  preparedAt?: string; // ISO timestamp when food was cooked/prepared
  safeUntil?: string; // Food safety threshold (computed from category + storage type)
  expiredAt?: string; // ISO timestamp when marked expired
  pickupDeadline: string;
  // Accurate Pickup Scheduling & Time Zone
  pickupDate?: string; // YYYY-MM-DD
  availableFrom?: string; // HH:mm local time
  availableUntil?: string; // HH:mm local time
  collectionDeadline?: string; // ISO timestamp or YYYY-MM-DDTHH:mm
  preferredPickupTime?: string; // HH:mm optional
  timeZone?: string; // Default: 'Asia/Kolkata'
  pickupAddress: string;
  latitude: number;
  longitude: number;
  storageType: string;
  packaging: string;
  allergens?: string;
  imageUrl?: string;
  status: DonationStatus;
  deliveryStatus?: DeliveryWorkflowStatus;
  assignedNgoId?: string;
  assignedNgoName?: string;
  assignedVolunteerId?: string;
  assignedVolunteerName?: string;
  assignedVolunteerPhone?: string;
  dropoffAddress?: string;
  dropoffLatitude?: number;
  dropoffLongitude?: number;
  acceptedAt?: string;
  pickedUpAt?: string;
  deliveredAt?: string;
  completedAt?: string;
  // Firebase OTP Verification & Recipient Confirmation fields
  deliveryOtpExpiresAt?: string;
  deliveryOtpVerifiedAt?: any;
  deliveryOtpUsed?: boolean;
  deliveryOtpAttempts?: number;
  pickupOtpExpiresAt?: string;
  pickupOtpVerifiedAt?: any;
  pickupOtpUsed?: boolean;
  pickupOtpAttempts?: number;
  recipientConfirmedAt?: any;
  recipientConfirmedBy?: string;
  verificationMethod?: VerificationMethod;
  deliveryCompletedAt?: any;
  disputeStatus?: DisputeStatus;
  disputeNotes?: string;
  disputeFlaggedBy?: string;
  disputeFlaggedAt?: any;
  disputeReviewedBy?: string;
  disputeReviewedAt?: any;
  claimLock?: string;
  timeline?: TimelineEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface Organization {
  id: string;
  ownerUid: string;
  name: string;
  registrationNumber: string;
  type: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  city: string;
  capacityDailyMeals: number;
  latitude?: number;
  longitude?: number;
  acceptedCategories?: string[];
  hasRefrigeration?: boolean;
  operatingHours?: string;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  verificationNotes?: string;
  documentUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VolunteerProfile {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  vehicleType: string;
  serviceArea: string;
  isAvailable: boolean;
  totalPickups: number;
  activeAssignmentId?: string;
  latitude?: number;
  longitude?: number;
  address?: string;
  notificationRadiusKm?: number; // Configurable radius in km, default 10 km
  optInNotifications?: boolean;
  emergencyContact?: string;
  // Firebase Cloud Messaging (FCM) Browser Push Notifications
  fcmToken?: string;
  fcmTokens?: string[];
  pushNotificationsEnabled?: boolean;
  pushNotificationPermission?: 'default' | 'granted' | 'denied';
  notificationPreferences?: NotificationPreferences;
  lastTokenUpdate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InAppNotification {
  id: string;
  userId: string;
  recipientUserId?: string; // Dedicated recipient UID for strict multi-user privacy
  title: string;
  message: string;
  type: 'request' | 'status_change' | 'assignment' | 'alert' | 'system' | 'collection_request';
  read: boolean;
  link?: string;
  donationId?: string;
  distanceKm?: number;
  deadline?: string;
  deliveryStatus?: 'sent' | 'delivered' | 'read';
  readAt?: string;
  createdAt: string;
}

export interface ImpactRecord {
  id: string;
  donationId: string;
  foodName: string;
  quantityKg: number;
  estimatedMeals: number;
  donorId: string;
  ngoId: string;
  volunteerId?: string;
  deliveredAt: string;
}

export interface AuditLog {
  id: string;
  action: string;
  performedBy: string;
  targetId?: string;
  details: string;
  timestamp: string;
}

export type ChatActionType =
  | 'create_donation'
  | 'open_map'
  | 'browse'
  | 'dashboard'
  | 'impact'
  | 'profile'
  | 'organizations'
  | 'about'
  | 'view_donation'
  | 'seed_demo';

export interface ChatAction {
  type: ChatActionType;
  label: string;
  targetId?: string;
  description?: string;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'mithra';
  text: string;
  timestamp: string;
  actions?: ChatAction[];
  isError?: boolean;
  isFallback?: boolean;
}

export type SupportedLanguage = 'en' | 'kn' | 'hi' | 'ta';

export interface VerificationRecord {
  donationId: string;
  pickupOtpHash?: string;
  pickupOtpSalt?: string;
  pickupOtpExpiresAt?: string;
  pickupOtpUsed?: boolean;
  pickupOtpVerifiedAt?: any;
  pickupOtpAttempts?: number;
  deliveryOtpHash?: string;
  deliveryOtpSalt?: string;
  deliveryOtpExpiresAt?: string;
  deliveryOtpUsed?: boolean;
  deliveryOtpVerifiedAt?: any;
  deliveryOtpAttempts?: number;
  recipientConfirmedAt?: any;
  recipientConfirmedBy?: string;
  verificationMethod?: VerificationMethod;
  deliveryCompletedAt?: any;
  deliveryStatus?: DeliveryWorkflowStatus;
  pickupUsed: boolean;
  deliveryUsed: boolean;
  pickupAttempts?: number;
  deliveryAttempts?: number;
  pickedUpAt?: string;
  pickedUpBy?: string;
  pickedUpByName?: string;
  deliveredAt?: any;
  deliveredBy?: string;
  deliveredByName?: string;
  createdAt: string;
  updatedAt: string;
}

export type LiveTrackingStatus =
  | 'in_transit'
  | 'arrived_at_pickup'
  | 'en_route_to_shelter'
  | 'completed'
  | 'stopped';

export interface LiveTrackingSession {
  donationId: string;
  volunteerId: string;
  volunteerName: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  status: LiveTrackingStatus;
  destinationLat?: number;
  destinationLng?: number;
  destinationAddress?: string;
  heading?: number | null;
  speed?: number | null;
  lastUpdatedAt: string;
}

export interface MatchBreakdown {
  distanceKm: number | null;
  distanceScore: number;
  categoryMatch: boolean;
  refrigerationMatch: boolean;
  dietaryScore: number;
  capacityMatch: boolean;
  capacityRatio: number;
  capacityScore: number;
  deadlineMatch: boolean;
  urgencyScore: number;
  estimatedTravelMinutes: number | null;
  reasons: string[];
}

export interface SmartMatchResult {
  ngo: Organization;
  donation: Donation;
  score: number;
  distanceKm: number | null;
  categoryMatch: boolean;
  capacityMatch: boolean;
  deadlineMatch: boolean;
  reasons: string[];
  summaryExplanation: string;
  breakdown?: MatchBreakdown;
}

