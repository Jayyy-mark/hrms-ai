# HRMS Pro — Mobile Application (React Native / Expo)

Mobile self-service application for **HRMS Pro**, built with **React Native (Expo SDK 52)**, **Expo Router**, **Zustand**, **Expo SecureStore**, and **TypeScript**.

## Included Modules

1. **User Login (`app/login.tsx`)**
   - Branded dark forest-teal UI with role quick-fill cards (`Employee`, `Department Manager`, `Admin / HR`).
   - Pre-login **Server URL Configuration Modal** (with connection test) so physical devices can connect to any LAN IP or domain before signing in.
   - Authenticates against `POST /api/auth/login`, stores the signed JWT in `expo-secure-store`, and attaches `Authorization: Bearer <token>` on all API calls.
2. **User Profile (`app/(tabs)/profile.tsx`)**
   - Curved deep-teal header with overlapping avatar, online indicator, and photo upload (`expo-image-picker` → `POST /api/upload` → `PATCH /api/profile`).
   - Quick-action shortcut grid (Time Attendance, Leave Management, Vehicle & Asset Request, Salary, Alerts, Server Settings).
   - Read-only Employment Information card & editable Contact/Emergency details (`PATCH /api/profile`).
   - Change Password modal (`POST /api/auth/change-password`) & English / Burmese (`EN` / `မြန်မာ`) language switcher.
3. **User Attendance & Leave Calendar (`app/(tabs)/attendance.tsx`)**
   - View-only monthly attendance status summary (`Present`, `Late`, `On Leave`, `Holiday`, `Absent`, `Working Hours`) + working hours bar chart.
   - Interactive monthly calendar (`Mon–Sun`) with color-coded day indicators for attendance, public holidays, and leave requests.
   - Clicking any calendar day displays its **Selected Day Details** (Public Holiday name/description, Leave Request type/reason/status/review note, or Attendance check-in/check-out/work hours).
   - **Ask for Leave Request** modal (`POST /api/leave/requests`) with live business-day calculation, Leave Balances strip (`GET /api/leave/balances`), and pending request cancellation (`PUT /api/leave/requests/[id]`).
4. **Vehicle & Asset Request (`app/(tabs)/assets.tsx`)**
   - Live availability counters for **Cars** and **Motorcycles** (`GET /api/asset-requests?mine=1`).
   - Request form modal (`POST /api/asset-requests`) supporting `Car` (`CAR`), `Motorcycle` (`MOTORCYCLE`), or other company assets with date, start/return time, origin/destination, passenger count, waiting time toggle, and purpose.
   - Full request lifecycle: view admin approval details & assigned vehicle tag/serial number, cancel pending requests (`CANCEL`), and mark approved vehicles/assets as returned (`RETURN`).
5. **Notifications (`app/(tabs)/notifications.tsx`)**
   - Live unread badge polling (`GET /api/notifications`), filter tabs (`All` / `Unread`), single notification mark-as-read (`PATCH /api/notifications/[id]`), and mark-all-as-read (`PUT /api/notifications`).
   - Tapping any notification opens the **Notification Source & Detail Sheet** (`GET /api/notifications/[id]`) showing the originating `AssetRequest` (assigned vehicle, reviewer, review note, trip details) or `LeaveRequest`.
6. **Settings (`app/(tabs)/settings.tsx`)**
   - Change Website API Server URL (e.g., `http://localhost:3000`, `http://10.0.2.2:3000`, or LAN IP `http://192.168.1.x:3000`) with a live **Test Connection** check against `GET /api/settings/public`.
   - Language switcher (`English` / `မြန်မာ`) and session management.

## Quick Start

```bash
cd mobile
bun install      # or: npm install
bun run start    # or: npx expo start
bun x eas-cli build --platform android --profile preview
```

- Press `w` to open in Web browser
- Press `a` to open on Android Emulator
- Scan the QR code with Expo Go on a physical device (update **Server URL** in Settings or on the Login screen to your computer's LAN IP, e.g., `http://192.168.1.x:3000`).
