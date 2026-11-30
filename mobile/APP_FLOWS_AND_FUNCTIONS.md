# GTL HRMS Mobile Application — Architecture, Flows & Functions

> **Platform**: React Native (Expo SDK 52 · Expo Router v4 · TypeScript)  
> **App Name**: `GTL HRMS` (`com.gsi.hrmsmobile`)  
> **Theme**: Royal Navy (`#212A6E`) + Sky Azure (`#2490E6`) + Bundled **Plus Jakarta Sans** Typography  
> **Languages**: Bilingual English (`en`) & Myanmar (`my`)

---

## 1. High-Level Application Architecture

```mermaid
flowchart TD
    Boot["App Launch (_layout.tsx)"] --> Hydrate["Hydrate Stores + Load Fonts"]
    Hydrate --> AuthCheck{"JWT Token Present?"}
    AuthCheck -- "No" --> Login["Login Screen (/login)"]
    AuthCheck -- "Yes" --> Tabs["Main Tab Navigator (/(tabs))"]

    Login -- "POST /api/auth/login" --> SaveToken["Save JWT (SecureStore) & User"]
    SaveToken --> Tabs

    Tabs --> Profile["Profile Tab"]
    Tabs --> Attendance["Attendance & Leave Tab"]
    Tabs --> Assets["Assets / Vehicle Tab"]
    Tabs --> Alerts["Alerts / Notifications Tab"]
    Tabs --> Settings["Settings Tab"]

    Tabs -. "Authenticated Lifecycle" .-> SSE["Real-Time SSE Stream (/api/realtime/stream)"]
    SSE --> NotifMgr["Notification Manager (Dedupe + 1s/3s/5s Batching)"]
    NotifMgr --> Sound["Sound & Vibration (notification_song_s3.mp3)"]
    NotifMgr --> Banner["Floating Live Banner (Tap -> Source Route)"]
    SSE --> ScreenRefresh["Live Screen Auto-Reload (Alerts / Assets / Attendance)"]
```

---

## 2. Core Application Flows

### 2.1 Boot, Hydration & Authentication Guard Flow
1. **`app/_layout.tsx`** mounts `<SafeAreaProvider>` and `<Stack>` immediately on the first render (preventing navigation-before-mount errors).
2. In parallel, the app:
   - Loads bundled **Plus Jakarta Sans** fonts (`400`, `500`, `600`, `700`, `800`).
   - Hydrates `useSettingsStore` (`serverUrl`, `lang`, `notificationPrefs`) from `AsyncStorage`.
   - Hydrates `useAuthStore` (`token`, `user`) from `expo-secure-store` (native) or `AsyncStorage` (web).
3. While hydrating, a full-screen Royal Navy splash overlay (`#212A6E`) covers the stack.
4. Once hydrated and `useRootNavigationState()?.key` is ready:
   - Unauthenticated users inside `/(tabs)` are redirected to `/login`.
   - Authenticated users outside `/(tabs)` are redirected to `/(tabs)/profile`.
5. Any `401 Unauthorized` response from `apiFetch()` automatically clears the stored session (`clearSession()`), triggering a redirect back to `/login`.

### 2.2 Login & Pre-Login Server Configuration Flow (`app/login.tsx`)
1. Staff can tap the **Server URL pill** (top-left) before signing in to configure the backend URL (e.g., `http://192.168.2.179`, `http://10.0.2.2:3000`, or `http://localhost:3000`) and run `testServerConnection()` against `/api/settings/public`.
2. Staff can switch UI language (`EN` / `မြန်မာ`) from the top-right pill or quick-fill demo roles (`Employee`, `Manager`, `Admin / HR`).
3. Submitting credentials calls `POST /api/auth/login`:
   - Server validates credentials (`bcrypt.compare`) and returns `{ token, user }`.
   - App saves the JWT in `SecureStore` and navigates to `/(tabs)/profile`.
4. Pulling down from the top refreshes company branding and tests server reachability.

### 2.3 Real-Time Updates & Batched Sound Alert Flow
```mermaid
sequenceDiagram
    participant Admin as Admin (Website)
    participant API as HRMS Server (SSE)
    participant RT as Mobile Realtime (XMLHttpRequest / EventSource)
    participant NM as Notification Manager
    participant SM as Sound Manager (expo-av)
    participant UI as Mobile UI

    Admin->>API: Approve Car / Leave Request
    API-->>RT: SSE event: notification + asset_request / leave_request
    RT->>UI: Live-reload Assets / Attendance / Alerts screens
    RT->>NM: handleMobileIncomingNotification(payload)
    NM->>NM: Deduplicate eventId & check category / mute / screen open
    alt First event in 1s/3s/5s batch window
        NM->>SM: Play notification_song_s3.mp3 + Vibrate (250ms)
        NM->>UI: Show Floating Live Banner (or OS local alert if backgrounded)
    else Subsequent events inside batch window
        NM->>UI: Update badge & list silently (no repeated sound)
    end
    UI->>UI: Tap Banner / Notification -> Navigate directly to Source Tab
```

- **Transport**: Uses native `EventSource` on Web and streaming `XMLHttpRequest` (`onprogress` + `Authorization: Bearer <token>`) on Android/iOS with automatic exponential backoff reconnect (`1.5s` → `8s`) and 512 KB stream recycling.
- **Foreground & Focus Sync**: Returning to the app (`AppState === "active"`) reconnects SSE and calls `syncAppSession()`. Switching tabs triggers `useFocusEffect` reloads.
- **Suppression Rules**: Sound & vibration are automatically suppressed when:
  - The user is currently viewing the **Alerts** (`/(tabs)/notifications`) screen.
  - Sound is muted in Settings or the notification's category (`Assets`, `Leave`, `System`) is turned off.
  - The event is silent or a read-receipt (`action !== "CREATED"`).

### 2.4 Click-to-Source Navigation Flow
- Tapping a **floating live notification banner** (`LiveBannerOverlay` in `app/_layout.tsx`), tapping a **background OS notification**, or tapping **`Open >`** on an alert card in `notifications.tsx` resolves the destination via `resolveMobileNotificationRoute()`:
  - Asset / Vehicle notifications (`ASSET_REQUEST`, `REQ-####`) → `/(tabs)/assets`
  - Leave notifications (`LEAVE_REQUEST`) → `/(tabs)/attendance`
  - System / Announcements → `/(tabs)/notifications`

---

## 3. Screen-by-Screen Modules & Functions

### 3.1 Login Module — [login.tsx](file:///d:/GSI/projects/hrms/mobile/app/login.tsx)
| Function | Description |
| :--- | :--- |
| `handleLogin()` | Validates email/password, calls `POST /api/auth/login`, stores JWT + user in `auth-store`, navigates to `/(tabs)/profile`. |
| `handleSelectRole()` | Auto-fills credentials for quick role switching (`Employee`, `Manager`, `Admin / HR`). |
| `handleTestUrl()` | Pings `GET /api/settings/public` on the draft server URL and displays company name or error. |
| `handleSaveUrl()` | Normalizes and persists the custom Server URL in `settings-store`. |
| `handleRefresh()` | Pull-to-refresh handler that syncs public branding and tests current server connectivity. |

### 3.2 User Profile Module — [profile.tsx](file:///d:/GSI/projects/hrms/mobile/app/(tabs)/profile.tsx)
| Function | Description |
| :--- | :--- |
| `loadProfile()` | Fetches `GET /api/profile` (user account + linked employee record, department, position, salary, contact details). |
| `handlePickAvatar()` | Opens device photo library (`expo-image-picker`), uploads cropped 1:1 image via `POST /api/upload` (`FormData`), and saves `photoUrl` via `PATCH /api/profile`. |
| `handleSaveContact()` | Updates editable staff contact fields (`phone`, `address`, `emergencyContact`, `emergencyPhone`) via `PATCH /api/profile`. |
| `handleChangePassword()` | Validates password rules (≥ 8 chars, match confirmation) and calls `POST /api/auth/change-password`. |
| `handleLogout()` | Calls `POST /api/auth/logout`, clears `SecureStore` session, and routes to `/login`. |
| Quick Navigation Grid | 6-tile dashboard linking directly to `Attendance`, `Leaves`, `Assets`, `Salary` display, `Alerts` (with live unread count), and `Settings`. |

### 3.3 Attendance & Leave Calendar Module — [attendance.tsx](file:///d:/GSI/projects/hrms/mobile/app/(tabs)/attendance.tsx)
| Function | Description |
| :--- | :--- |
| `loadMonthData()` | Parallel-fetches monthly attendance (`GET /api/attendance?mine=1&from=...&to=...`), holidays (`GET /api/holidays?from=...&to=...`), leave balances (`GET /api/leave/balances`), and personal leave requests (`GET /api/leave/requests?mine=1`). |
| Interactive 7-Column Calendar | Renders Mon–Sun week rows color-coded by status (`Present`, `Late`, `Half Day`, `Leave`, `Holiday`, `Absent`) using Yangon (`UTC+6:30`) date normalization. |
| Day Detail Inspector | Clicking any calendar day displays public holiday details, overlapping leave requests/reasons/status, and check-in/check-out/hours/late/OT records. |
| `handleSubmitLeaveRequest()` | Validates leave type, inclusive Mon–Fri business days (`countBusinessDays`), and reason, then submits `POST /api/leave/requests`. |
| `handleCancelLeave()` | Cancels a `PENDING` leave request via `PUT /api/leave/requests/:id` (`{ action: "CANCEL" }`). |
| Working Hours Chart & Balances | Displays a bar chart of recent daily hours (`Full` vs `Half`) and horizontal leave balance tiles. |
| Real-Time Sync | Subscribes to `useMobileRealtime("leave_request", loadMonthData)` so approvals/rejections update immediately. |

### 3.4 Assets & Vehicle Request Module — [assets.tsx](file:///d:/GSI/projects/hrms/mobile/app/(tabs)/assets.tsx)
| Function | Description |
| :--- | :--- |
| `loadData()` | Fetches personal requests and live fleet availability (`GET /api/asset-requests?mine=1&pageSize=50`). |
| Live Fleet Availability Cards | Shows real-time `available / total` counts for **Cars** and **Motorcycles**; tapping pre-selects that vehicle type in the request modal. |
| `handleSubmitRequest()` | Submits a new vehicle (`CAR` / `MOTORCYCLE`) or equipment (`ELECTRONICS` / `FURNITURE` / `OTHER`) request with date, time range, route, passengers, waiting time, and purpose via `POST /api/asset-requests`. |
| `handleRequestAction()` | Cancels a `PENDING` request (`CANCEL`) or marks an `APPROVED` vehicle/asset as returned (`RETURN`) via `PUT /api/asset-requests/:id`. |
| Assigned Vehicle & Driver View | Displays approved vehicle name, tag, plate/serial number, **assigned Driver name & phone**, and admin review notes. |
| Real-Time Sync | Subscribes to `useMobileRealtime("asset_request", loadData)` for instant status and availability updates. |

### 3.5 Notifications / Alerts Module — [notifications.tsx](file:///d:/GSI/projects/hrms/mobile/app/(tabs)/notifications.tsx)
| Function | Description |
| :--- | :--- |
| `loadNotifications()` | Fetches `GET /api/notifications?limit=50` and updates global `unreadCount` + app icon badge. |
| `handleMarkAllRead()` | Marks all notifications read via `PUT /api/notifications`. |
| `handleToggleSingleRead()` | Marks an individual notification read/unread via `PATCH /api/notifications/:id`. |
| `handleOpenNotification()` | Opens the source detail modal via `GET /api/notifications/:id`, resolving the full originating `AssetRequest` (with assigned vehicle & driver) or `LeaveRequest`. |
| Direct Source Jump | Tapping `Open >` on any alert card marks it read and navigates directly to `/(tabs)/assets` or `/(tabs)/attendance`. |
| Sound Suppression | Registers `setMobileNotificationsScreenOpen(true/false)` via `useFocusEffect` so incoming alerts update silently while viewing this tab. |

### 3.6 Settings Module — [settings.tsx](file:///d:/GSI/projects/hrms/mobile/app/(tabs)/settings.tsx)
| Function | Description |
| :--- | :--- |
| Server URL Configuration | Edit Website API URL, pick quick presets (`Localhost`, `Android Emu`, `LAN IP`), run `testServerConnection()`, save, or reset to default. |
| Notification Sound Settings | Configure **Sound Alert**, **Vibration**, **Live Banners & Alerts**, **Grouping Window** (`1s`, `3s`, `5s`), **Category Filters** (`Assets`, `Leave`, `System`), and **Test** playback of `notification_song_s3.mp3`. |
| Language Switcher | Toggle immediately between **English** and **မြန်မာ**. |
| Session & Sign Out | Displays signed-in user name, email, role, active server URL, and Sign Out action. |

---

## 4. Internal Libraries & Stores Inventory

| File | Responsibility |
| :--- | :--- |
| [src/lib/api.ts](file:///d:/GSI/projects/hrms/mobile/src/lib/api.ts) | `apiFetch()` (Bearer JWT header, 12s timeout, FormData upload support, automatic `401` logout), `resolveMediaUrl()`, `testServerConnection()`. |
| [src/lib/realtime.ts](file:///d:/GSI/projects/hrms/mobile/src/lib/realtime.ts) | Cross-platform SSE client (`EventSource` on Web, `XMLHttpRequest` streaming on Android/iOS), auto-reconnect backoff, `useMobileRealtime()`, `useRealtimeStatus()`. |
| [src/lib/notification-manager.ts](file:///d:/GSI/projects/hrms/mobile/src/lib/notification-manager.ts) | Event deduplication, `1s/3s/5s` sound batching queue, screen/category suppression, `resolveMobileNotificationRoute()`, app icon badge sync (`expo-notifications`), and background local alert channel (`hrms-alerts`). |
| [src/lib/sound-manager.ts](file:///d:/GSI/projects/hrms/mobile/src/lib/sound-manager.ts) | `expo-av` sound preloader & player for `assets/sounds/notification_song_s3.mp3` + `Vibration.vibrate(250)` + `unloadMobileNotificationSound()`. |
| [src/lib/sync.ts](file:///d:/GSI/projects/hrms/mobile/src/lib/sync.ts) | `syncPublicBranding()` (`/api/settings/public`) and `syncAppSession()` (`/api/auth/me` + `/api/notifications`), used by pull-to-refresh and foreground sync. |
| [src/lib/format.ts](file:///d:/GSI/projects/hrms/mobile/src/lib/format.ts) | Yangon (`UTC+6:30`) date/time formatting (`toYangonDateKey`, `formatYangonHM`, `formatDateDisplay`), currency (`formatMMK`), initials, `countBusinessDays()`, `expandDateRange()`. |
| [src/store/auth-store.ts](file:///d:/GSI/projects/hrms/mobile/src/store/auth-store.ts) | Zustand auth store (`token`, `user`, `unreadCount`) persisted via `expo-secure-store` (with `AsyncStorage` web fallback). |
| [src/store/settings-store.ts](file:///d:/GSI/projects/hrms/mobile/src/store/settings-store.ts) | Zustand settings store (`serverUrl`, `lang`, `branding`, `notificationPrefs`) persisted via `AsyncStorage` + `useTranslation()`. |
| [src/theme/colors.ts](file:///d:/GSI/projects/hrms/mobile/src/theme/colors.ts) & [typography.ts](file:///d:/GSI/projects/hrms/mobile/src/theme/typography.ts) | GTL HR Royal Navy & Sky Azure design tokens, card shadows, and bundled `PlusJakartaSans` weight font styles. |
| [src/components/ui/CurvedHeader.tsx](file:///d:/GSI/projects/hrms/mobile/src/components/ui/CurvedHeader.tsx) | Shared curved Navy header with optional action slot, settings shortcut, and live unread bell badge. |
| [src/i18n/translations.ts](file:///d:/GSI/projects/hrms/mobile/src/i18n/translations.ts) | Complete English (`en`) & Myanmar (`my`) translation dictionary and `bilingual()` helper. |

---

## 5. Backend API Endpoints Used by Mobile

| Endpoint | Method | Module | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/settings/public` | `GET` | Login / Settings / Sync | Connection check & company branding |
| `/api/auth/login` | `POST` | Login | Authenticate & issue JWT Bearer token |
| `/api/auth/me` | `GET` | Global Sync | Validate active session & user info |
| `/api/auth/logout` | `POST` | Profile / Settings | Server-side logout |
| `/api/auth/change-password` | `POST` | Profile | Update user password |
| `/api/profile` | `GET`, `PATCH` | Profile | Fetch/update employee profile & avatar URL |
| `/api/upload` | `POST` | Profile | Upload avatar image (`multipart/form-data`) |
| `/api/attendance?mine=1` | `GET` | Attendance | Monthly personal attendance records |
| `/api/holidays` | `GET` | Attendance | Public holidays within date range |
| `/api/leave/balances` | `GET` | Attendance | Remaining/used leave days by leave type |
| `/api/leave/requests` | `GET`, `POST` | Attendance | List own leave requests / submit new request |
| `/api/leave/requests/:id` | `PUT` | Attendance | Cancel pending leave request |
| `/api/asset-requests` | `GET`, `POST` | Assets | List own requests + fleet availability / submit request |
| `/api/asset-requests/:id` | `PUT` | Assets | Cancel pending or mark approved asset returned |
| `/api/notifications` | `GET`, `PUT` | Alerts / Global | List notifications + unread count / mark all read |
| `/api/notifications/:id` | `GET`, `PATCH` | Alerts | Fetch resolved source entity / toggle read status |
| `/api/realtime/stream` | `GET` (SSE) | Global Realtime | Live event stream (`notification`, `asset_request`, `leave_request`) |
