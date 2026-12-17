# ResQBite — Food Rescue Network 🍲

A full-stack, enterprise-grade, responsive platform connecting restaurants, hotels, college canteens, hostels, supermarkets, event organizers, and households with surplus edible food to verified NGOs, shelters, community kitchens, and volunteer couriers.

Designed for real societal impact, engineering college capstone presentations, and hackathon demonstrations (Smart India Hackathon style).

---

## 🌟 Upgraded Core Features

### 1. 🤖 Mithra AI — Intelligent Food Rescue Companion
- **Tagline**: *"Your intelligent companion for food rescue."*
- **Floating & Expandable Interface**: Smooth chat drawer with conversation history, suggested starter questions, typing indicators, and one-click quick actions.
- **Multilingual Intelligence**: Full native understanding and conversational responses in **English**, **Kannada (ಕನ್ನಡ)**, **Hindi (हिन्दी)**, and **Tamil (தமிழ்)**.
- **Zero-Slop Food Safety Rules**: Strictly enforces the **2-Hour Temperature Danger Zone** standard (5°C to 60°C), sensory evaluation checks, clean food-grade packing guidelines, and non-human disclaimers.
- **Graceful Deterministic Fallback**: If the Gemini API key is not configured or network latency exceeds 15s, Mithra seamlessly falls back to a deterministic rule-based engine without breaking user workflows.

### 2. ⚡ AI Smart Donation-to-NGO Matching
- **Deterministic Multi-Factor Scoring**:
  - **Proximity**: Real-time Haversine distance calculations from actual coordinates (under 5 km priority, 15 km transit coverage).
  - **Intake Capacity**: Matches NGO daily meal slots (e.g. 150 meals/day) against donation portion count.
  - **Perishability Turnaround**: Urgent 2-hour dispatch for cooked/dairy items; scheduled distribution for raw produce & bakery.
  - **Verification Status**: Verification bonus for partner NGOs with verified regulatory filings.
- **Transparent Explanations**: Grounded strictly in database facts (e.g., *"This NGO is recommended because it is verified, located ~2.4 km away, has reported daily capacity of 150 meals, and can safely receive this batch within the required timeframe."*).
- **Concurrency & Duplicate Claim Safeguards**: Uses atomic Firestore transactions (`runTransaction`) and `claimLock` fields to prevent simultaneous claims by multiple organizations.

### 3. 📍 Google Maps & Consent-Based Live GPS Tracking
- **Interactive Google Maps Platform**: Built with the official Google Maps JavaScript API via `@vis.gl/react-google-maps`.
- **Real Device GPS Geolocation**:
  - Uses `navigator.geolocation.getCurrentPosition()` and `watchPosition()` with `enableHighAccuracy: true`.
  - Displays actual device latitude, longitude, and reported accuracy radius (e.g. `±6m`).
  - Never fabricates coordinates or substitutes random city centers when GPS is unavailable.
- **Consent-Based Volunteer Broadcasting**:
  - Explicit consent modal required before courier coordinates are streamed.
  - Live session recorded in `trackingSessions/{donationId}` with rate-limiting and automatic cleanup when delivered or stopped.
  - Recenter, live marker animation, and 1-click turn-by-turn navigation via Google Maps directions.

### 4. 🔐 Firebase-Based 6-Digit OTP & Recipient Confirmation
- **Dual-Stage Cryptographic 6-Digit OTPs**:
  - Stage 1: **Pickup Handover** (Donor generates 6-digit OTP -> Assigned Volunteer enters it in dashboard).
  - Stage 2: **Delivery Verification** (Authorized Donor or Receiving NGO displays 6-digit OTP -> Assigned Volunteer verifies it on `/api/verify/delivery`).
- **Zero-Cost Security & Replay Defense**: Salted SHA-256 hashes stored in server-only Firestore `verifications/{donationId}` with 15-minute expiry, 5-attempt lockout, rate limiting, and atomic single-use `runTransaction` locks.
- **Free Recipient Confirmation Backup**: Authorized receiving NGO (or donor when unassigned) can click **Confirm Received** to record UID + Firebase server timestamp in delivery audit history.

### 5. 📊 Verified Food Impact Dashboard
- **Calculated Exclusively from Authentic Records**:
  - Total donations created and delivered.
  - Food quantities categorized cleanly by unit (kg, portions, boxes).
  - Active donors, verified NGOs, and volunteer couriers.
  - Rescue success rate (delivered vs. resolved).
- **Date Filters**: Filter by **All Time**, **Past 30 Days**, **Past 7 Days**, or **Today**.
- **Visual Analytics**: Interactive SVG breakdown charts for status distribution and surplus food categories.
- **Transparent Environmental Equivalencies**:
  - *CO₂e Mitigated*: 2.5 kg CO₂e prevented per kg organic food diverted from landfill anaerobic decay (UN FAO model).
  - *Freshwater Conserved*: Embodied irrigation and processing water estimated at 1,000 liters / kg.

### 6. 🌐 Multilingual Localization (English, Kannada, Hindi, Tamil)
- **Instant Language Switching**: Toggle between **English**, **Kannada (ಕನ್ನಡ)**, **Hindi (हिन्दी)**, and **Tamil (தமிழ்)** via the persistent header dropdown.
- **Unified Translation Dictionary**: Translates navigation, action buttons, donation statuses, safety rules, OTP verification prompts, tracking telemetries, and Mithra AI suggestions.
- **Profile Synchronization**: Remembers preferred language across browser sessions and syncs to user profile in Firestore.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend Framework** | React 19, TypeScript, Tailwind CSS, Vite |
| **Icons & Animations** | Lucide React, Motion |
| **Mapping Engine** | Google Maps JavaScript API, `@vis.gl/react-google-maps` |
| **Authentication & Database** | Firebase Authentication, Cloud Firestore |
| **AI Reasoning** | Google Gemini API (`gemini-3.8-flash` via `@google/genai`) |
| **Delivery Verification** | Salted SHA-256 6-Digit OTP (`crypto.randomInt`), Recipient Confirmation Backup |
| **Backend & Routing** | Express.js, TypeScript (`tsx`) |

---

## 📋 Comprehensive Setup & Deployment Guide

### 1. Firebase Project Setup
1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a project (e.g. `resqbite-network`).
2. **Authentication**:
   - Navigate to **Authentication** > **Sign-in method**.
   - Enable **Email/Password**.
   - (Optional) Enable **Google Sign-in** and add your authorized domain.
3. **Cloud Firestore**:
   - Click **Create database** in Production Mode.
   - Choose a region close to your primary users (e.g. `asia-south1` or `us-central1`).
4. **Deploy Security Rules**:
   - The security rules are maintained in `firestore.rules`.
   - Deploy using Firebase CLI:
     ```bash
     firebase deploy --only firestore:rules
     ```

### 2. Google Maps Platform Setup
1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Enable the required APIs:
   - **Maps JavaScript API** (Interactive map, Advanced Markers)
   - **Places API (New)** (Place search & autocomplete)
   - **Geocoding API** (Reverse coordinate resolution)
   - **Routes API** (Directions and navigation links)
3. Under **APIs & Services** > **Credentials**, create an API key.
4. **Security Restrictions (Production Recommended)**:
   - *Application Restrictions*: Select **Websites (HTTP referrers)** and add your domain (e.g., `https://*.run.app/*`, `http://localhost:3000/*`).
   - *API Restrictions*: Restrict key strictly to Maps JavaScript API, Places API, and Geocoding API.
5. Add to your `.env`:
   ```env
   VITE_GOOGLE_MAPS_API_KEY="YOUR_RESTRICTED_GOOGLE_MAPS_KEY"
   ```

### 3. Google Gemini API Setup
1. Get a Gemini API key from [Google AI Studio](https://aistudio.google.com/).
2. Add to `.env`:
   ```env
   GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
   ```
3. Mithra AI uses `gemini-3.8-flash` with a 15-second graceful timeout and automatic fallback to local rule engines if offline or unconfigured.

### 4. Running Locally
```bash
# Install all dependencies
npm install

# Start the local development server on port 3000
npm run dev

# Run automated tests
npm test

# Check TypeScript type safety
npm run lint

# Compile production build
npm run build
```

### 5. Deploying to Vercel (Hobby & Pro) & Environment Variables

#### Required & Optional Environment Variables
Configure the following environment variables in **Vercel Project Settings → Environment Variables**:

| Variable | Scope | Notes |
|---|---|---|
| `CLOUDINARY_CLOUD_NAME` | Server-only | Cloudinary cloud name used by `POST /api/uploads/donation-image` to generate signed upload URLs. |
| `CLOUDINARY_API_KEY` | Server-only | Cloudinary API key paired with server-side upload signing. |
| `CLOUDINARY_API_SECRET` | Server-only | **Secret** Cloudinary API secret used exclusively on the server to sign uploads. Never prefix with `VITE_` or expose to the browser. |
| `GEMINI_API_KEY` | Server-only | Required for Mithra AI & Gemini matching/category endpoints (graceful deterministic fallback if absent). |
| `CRON_SECRET` | Server-only | Random secret string used to authorize `GET /api/jobs/expire-donations`. Optional in local dev / AI Studio (falls back to authenticated admin access). |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Server-only | Full Firebase Admin service account JSON **pasted on a single line**. Optional in AI Studio / GCP (falls back to Application Default Credentials / projectId). |
| `VITE_FIREBASE_API_KEY` | Client (Vite) | Firebase Web App API key. |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client (Vite) | Firebase Auth domain (`<project-id>.firebaseapp.com`). |
| `VITE_FIREBASE_PROJECT_ID` | Client (Vite) | Firebase project ID. |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client (Vite) | Optional Firebase storage bucket (not required when using Cloudinary for image uploads). |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client (Vite) | Firebase Cloud Messaging sender ID. |
| `VITE_FIREBASE_APP_ID` | Client (Vite) | Firebase Web App ID. |
| `VITE_FIREBASE_FIRESTORE_DATABASE_ID` | Client (Vite) | Firestore database ID (use `(default)` for standard Cloud Firestore databases). |
| `VITE_FIREBASE_VAPID_KEY` | Client (Vite) | Optional Web Push VAPID key for FCM notifications. |
| `VITE_GOOGLE_MAPS_API_KEY` | Client (Vite) | Restricted Google Maps Platform key (Maps JS, Places, Geocoding, Routes). |

#### Scheduled Food-Safety Expiration Job (Vercel Hobby vs. External Cron)
- On **Vercel Hobby** accounts, cron jobs in `vercel.json` are limited to **once per day** (`"schedule": "0 0 * * *"` calling `/api/jobs/expire-donations`).
- Because food safety requires immediate enforcement, ResQBite also evaluates `isDonationExpired(...)` **immediately on read** across all donation listings, detail modals, maps, and server verification endpoints (`/api/verify/pickup`, `/api/donations/accept-volunteer`), automatically hiding or marking expired food and blocking claims, acceptances, and pickups.
- For faster background Firestore status cleanup & donor expiration notifications (e.g., every 15 minutes), configure a free external cron service such as [cron-job.org](https://cron-job.org/) to send:
  ```http
  GET https://<your-vercel-domain>/api/jobs/expire-donations
  Authorization: Bearer <CRON_SECRET>
  ```

### 6. Multi-Device & Mobile GPS Testing
1. **HTTPS Requirement**: Modern browsers only grant Geolocation access over HTTPS or `localhost`.
2. **Testing on Android**:
   - Open Chrome on Android and visit the hosted URL.
   - Tap **"Use My Current Location"** -> allow "Precise Location".
   - When acting as volunteer courier, tap **"Live GPS Tracking"** -> click **"Agree & Start Broadcasting"** to stream live device telemetry.
   - Enter the donor's 6-digit **Pickup OTP** and recipient's 6-digit **Delivery OTP** to test end-to-end verification.
3. **Multi-User Testing**:
   - Open an Incognito window or separate browser profile.
   - Sign in as **Donor** in Window 1 and post a donation.
   - Sign in as **NGO** in Window 2 and click **"Smart Match"** -> claim the donation.
   - Sign in as **Volunteer** in Window 3 -> start live tracking -> verify pickup & delivery via 6-digit OTP (or test **Confirm Received** in NGO dashboard).
   - Watch Firestore real-time subscriptions update all three browser windows instantly without refreshing!

---

## 🧪 Automated Test Verification

The project includes two comprehensive test suites run via `npm test`:

1. **`tests/workflow_validation.ts`** (30 test assertions):
   - Haversine distance calculations and zero-distance edge cases.
   - Donation status state-machine transitions (valid and invalid shortcuts).
   - Atomic concurrency duplicate-claim safeguards (`claimLock`).
   - Impact calculation methodology (unit normalization and meal equivalents).
   - AI Smart Matching algorithm ranking and transparent explanation generation.
   - 6-digit OTP verification, 15-minute expiration, attempt lockouts, recipient confirmation backup, and replay attack defense.
   - Multilingual dictionary completeness across English, Kannada, Hindi, and Tamil.

2. **`tests/mithra_ai_validation.ts`** (18 test assertions):
   - Action token extraction and clean text formatting.
   - Empty input handling and assistant persona greetings.
   - Food safety temperature standards (2-hour rule, hot/cold holding) and disclaimers.
   - Google Maps GPS instructions and navigation action recommendations.
   - Multi-role guidance for NGOs and Volunteers.

**Total Verified**: **48 passing tests, 0 failures**.
