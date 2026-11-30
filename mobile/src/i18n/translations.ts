export type Language = "en" | "my";

export const TRANSLATIONS: Record<Language, Record<string, string>> = {
  en: {
    // Common
    "common.save": "Save Changes",
    "common.cancel": "Cancel",
    "common.close": "Close",
    "common.loading": "Loading...",
    "common.retry": "Retry",
    "common.submit": "Submit",
    "common.refresh": "Refresh",
    "common.status": "Status",
    "common.error": "Something went wrong",
    "common.success": "Success",

    // Tabs
    "tabs.profile": "Profile",
    "tabs.attendance": "Attendance",
    "tabs.assets": "Assets",
    "tabs.notifications": "Alerts",
    "tabs.settings": "Settings",

    // Login
    "login.welcome": "Welcome Back",
    "login.email": "Email",
    "login.password": "Password",
    "login.signIn": "Sign In",
    "login.signingIn": "Signing In...",
    "login.serverConfig": "Server URL",

    // Profile
    "profile.title": "Profile",
    "profile.greeting": "Hi,",
    "profile.employmentInfo": "Employment",
    "profile.contactInfo": "Contact & Emergency",
    "profile.changePassword": "Change Password",
    "profile.employeeNo": "Employee ID",
    "profile.department": "Department",
    "profile.position": "Position",
    "profile.joinDate": "Joined",
    "profile.baseSalary": "Base Salary",
    "profile.employmentType": "Type",
    "profile.phone": "Phone",
    "profile.address": "Address",
    "profile.emergencyContact": "Emergency Contact",
    "profile.emergencyPhone": "Emergency Phone",
    "profile.currentPassword": "Current Password",
    "profile.newPassword": "New Password",
    "profile.confirmPassword": "Confirm Password",

    // Attendance & Leave
    "attendance.title": "Attendance",
    "attendance.present": "Present",
    "attendance.late": "Late",
    "attendance.onLeave": "Leave",
    "attendance.holiday": "Holiday",
    "attendance.absent": "Absent",
    "attendance.halfDay": "Half Day",
    "attendance.workHours": "Hours",
    "attendance.requestLeave": "Ask Leave",
    "attendance.leaveBalances": "Leave Balances",
    "attendance.myLeaveRequests": "Leave Requests",
    "attendance.dayDetails": "Day Details",

    // Asset Requests
    "assets.title": "Asset Requests",
    "assets.newRequest": "New",
    "assets.carsAvailable": "Cars",
    "assets.motosAvailable": "Motorcycles",
    "assets.car": "Car",
    "assets.motorcycle": "Motorcycle",
    "assets.markReturned": "Mark Returned",
    "assets.cancelRequest": "Cancel Request",

    // Notifications
    "notifications.title": "Alerts",
    "notifications.markAllRead": "Mark all read",
    "notifications.sourceTitle": "Details",

    // Settings
    "settings.title": "Settings",
    "settings.serverSection": "Server URL",
    "settings.testConnection": "Test",
    "settings.saveUrl": "Save URL",
    "settings.language": "Language",
    "settings.logout": "Sign Out",
  },
  my: {
    "common.save": "သိမ်းဆည်းမည်",
    "common.cancel": "မလုပ်တော့ပါ",
    "common.close": "ပိတ်မည်",
    "common.loading": "ရယူနေပါသည်...",
    "common.retry": "ပြန်ကြိုးစားမည်",
    "common.submit": "တင်သွင်းမည်",
    "common.refresh": "အသစ်ပြန်ယူမည်",
    "common.status": "အခြေအနေ",
    "common.error": "အမှားတစ်ခုဖြစ်ပွားခဲ့သည်",
    "common.success": "အောင်မြင်ပါသည်",

    "tabs.profile": "ကိုယ်ရေး",
    "tabs.attendance": "ရုံးတက်/ခွင့်",
    "tabs.assets": "ယာဉ်/ပစ္စည်း",
    "tabs.notifications": "အသိပေးချက်",
    "tabs.settings": "ဆက်တင်",

    "login.welcome": "ကြိုဆိုပါသည်",
    "login.subtitle": "HRMS ဝန်ထမ်းစနစ်သို့ ဝင်ရောက်ရန်",
    "login.email": "အီးမေးလ်လိပ်စာ",
    "login.password": "စကားဝှက်",
    "login.signIn": "ဝင်ရောက်မည်",
    "login.signingIn": "ဝင်ရောက်နေသည်...",
    "login.demoTitle": "စမ်းသပ်အကောင့်များ",
    "login.serverConfig": "ဆာဗာ URL",

    "profile.title": "ကိုယ်ရေးအချက်အလက်",
    "profile.greeting": "မင်္ဂလာပါ",
    "profile.employmentInfo": "အလုပ်အကိုင်အချက်အလက်",
    "profile.contactInfo": "ဆက်သွယ်ရန်နှင့် အရေးပေါ်ဖုန်း",
    "profile.changePassword": "စကားဝှက်ပြောင်းရန်",
    "profile.employeeNo": "ဝန်ထမ်းအမှတ်",
    "profile.department": "ဌာန",
    "profile.position": "ရာထူး",
    "profile.joinDate": "အလုပ်ဝင်ရက်",
    "profile.baseSalary": "အခြေခံလစာ",
    "profile.employmentType": "အလုပ်အမျိုးအစား",
    "profile.phone": "ဖုန်းနံပါတ်",
    "profile.address": "နေရပ်လိပ်စာ",
    "profile.emergencyContact": "အရေးပေါ်ဆက်သွယ်ရမည့်သူ",
    "profile.emergencyPhone": "အရေးပေါ်ဖုန်းနံပါတ်",
    "profile.currentPassword": "လက်ရှိစကားဝှက်",
    "profile.newPassword": "စကားဝှက်အသစ် (အနည်းဆုံး ၈ လုံး)",
    "profile.confirmPassword": "စကားဝှက်အသစ်အတည်ပြုပါ",
    "profile.uploadPhoto": "ဓာတ်ပုံပြောင်းရန် ပုံကိုနှိပ်ပါ",

    "attendance.title": "ရုံးတက်မှတ်တမ်းနှင့် ခွင့်ရက်",
    "attendance.subtitle": "လအလိုက် ရုံးတက်၊ ရုံးပိတ်ရက်နှင့် ခွင့်ပြက္ခဒိန်",
    "attendance.present": "ရုံးတက်",
    "attendance.late": "နောက်ကျ",
    "attendance.onLeave": "ခွင့်ယူ",
    "attendance.holiday": "ရုံးပိတ်ရက်",
    "attendance.absent": "ပျက်ကွက်",
    "attendance.halfDay": "နေ့တစ်ပိုင်း",
    "attendance.workHours": "အလုပ်ချိန်နာရီ",
    "attendance.requestLeave": "ခွင့်တိုင်ကြားရန်",
    "attendance.leaveBalances": "လက်ကျန်ခွင့်ရက်များ",
    "attendance.myLeaveRequests": "ကျွန်ုပ်၏ ခွင့်တောင်းဆိုမှုများ",
    "attendance.dayDetails": "ရွေးချယ်ထားသောရက် အသေးစိတ်",

    "assets.title": "ယာဉ်နှင့် ပစ္စည်းတောင်းဆိုမှု",
    "assets.subtitle": "ကား၊ ဆိုင်ကယ်နှင့် ရုံးသုံးပစ္စည်းများ ငှားရမ်းရန်",
    "assets.newRequest": "အသစ်တောင်းဆိုမည်",
    "assets.carsAvailable": "အသင့်ရှိသောကား",
    "assets.motosAvailable": "အသင့်ရှိသောဆိုင်ကယ်",
    "assets.car": "ကား",
    "assets.motorcycle": "ဆိုင်ကယ်",
    "assets.markReturned": "ပြန်အပ်ပြီးကြောင်းမှတ်မည်",
    "assets.cancelRequest": "ပယ်ဖျက်မည်",

    "notifications.title": "အသိပေးချက်များ",
    "notifications.markAllRead": "အားလုံးဖတ်ပြီးမှတ်မည်",
    "notifications.sourceTitle": "အသိပေးချက် မူလအရင်းအမြစ် အသေးစိတ်",

    "settings.title": "ဆက်တင်များ",
    "settings.serverSection": "Website API ဆာဗာလိပ်စာ (URL)",
    "settings.serverHint": "HRMS ဝက်ဘ်ဆိုဒ် URL ကို သတ်မှတ်ပါ (ဥပမာ http://localhost:3000)",
    "settings.testConnection": "ချိတ်ဆက်မှု စမ်းသပ်မည်",
    "settings.saveUrl": "URL သိမ်းဆည်းမည်",
    "settings.language": "Language / ဘာသာစကား",
    "settings.logout": "အကောင့်မှထွက်မည်",
  },
};

export function translate(lang: Language, key: string): string {
  return TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.en[key] ?? key;
}

export function bilingual(lang: Language, en?: string | null, my?: string | null): string {
  if (lang === "my" && my && my.trim().length > 0) return my;
  return en ?? my ?? "";
}
