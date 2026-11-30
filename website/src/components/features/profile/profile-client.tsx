"use client";

// My Profile — self-service client UI (header, language, employment, contact, password).
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  Camera,
  Check,
  Info,
  KeyRound,
  Languages,
  Loader2,
  Phone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useToast } from "@/hooks/use-toast";
import { useT, T } from "@/lib/i18n";
import { MmText } from "@/components/shared/mm-text";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime, formatMoney } from "@/lib/constants";

// ─── Types ───────────────────────────────────────────────────────────

type ProfileUser = {
  name: string;
  nameMy: string | null;
  email: string;
  role: string;
  lastLoginAt: string | null;
};

type ProfileEmployee = {
  employeeNo: string;
  firstName: string;
  lastName: string;
  fullNameMy: string | null;
  email: string;
  phone: string | null;
  address: string | null;
  photoUrl: string | null;
  joinDate: string;
  baseSalary: number;
  status: string;
  employmentType: string;
  emergencyContact: string | null;
  emergencyPhone: string | null;
  department: { name: string; nameMy: string | null } | null;
  position: { title: string; titleMy: string | null } | null;
};

type ProfileData = { user: ProfileUser; employee: ProfileEmployee | null };

type ContactForm = {
  phone: string;
  address: string;
  emergencyContact: string;
  emergencyPhone: string;
};

type PasswordForm = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // must match /api/upload image limit

const EMPTY_CONTACT: ContactForm = {
  phone: "",
  address: "",
  emergencyContact: "",
  emergencyPhone: "",
};

const EMPTY_PASSWORD: PasswordForm = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

// ─── Small helpers ───────────────────────────────────────────────────

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((p) => p.charAt(0).toUpperCase()).join("") || "?";
}

async function readError(res: Response): Promise<string | undefined> {
  try {
    const json: unknown = await res.json();
    if (json && typeof json === "object" && "error" in json) {
      const msg = (json as { error: unknown }).error;
      if (typeof msg === "string" && msg.length > 0) return msg;
    }
  } catch {
    /* no body */
  }
  return undefined;
}

function InfoField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium">{children}</dd>
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────

export function ProfileClient() {
  const { t, bi, lang, setLang } = useT();
  const router = useRouter();
  const { toast } = useToast();

  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [contact, setContact] = useState<ContactForm>(EMPTY_CONTACT);
  const [savingContact, setSavingContact] = useState(false);
  const [passwords, setPasswords] = useState<PasswordForm>(EMPTY_PASSWORD);
  const [changingPassword, setChangingPassword] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Prefill the editable form only once so later refetches (e.g. after a photo
  // upload) never clobber unsaved edits.
  const prefilledRef = useRef(false);

  const refetch = useCallback(async () => {
    const res = await fetch("/api/profile");
    if (!res.ok) throw new Error(await readError(res) ?? `HTTP ${res.status}`);
    const json = (await res.json()) as ProfileData;
    setData(json);
    if (!prefilledRef.current) {
      prefilledRef.current = true;
      const e = json.employee;
      setContact({
        phone: e?.phone ?? "",
        address: e?.address ?? "",
        emergencyContact: e?.emergencyContact ?? "",
        emergencyPhone: e?.emergencyPhone ?? "",
      });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    refetch()
      .then(() => {
        if (!cancelled) setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [refetch]);

  const user = data?.user ?? null;
  const employee = data?.employee ?? null;
  const canUploadPhoto = employee !== null;
  const displayName = user ? bi(user.name, user.nameMy) : "";

  // ─── Photo upload: /api/upload → PATCH /api/profile → refetch ──────

  const handlePhotoSelected = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = ""; // allow re-selecting the same file later
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ variant: "destructive", title: t("profile.photoInvalid") });
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      toast({ variant: "destructive", title: t("profile.photoTooLarge") });
      return;
    }

    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const upRes = await fetch("/api/upload", { method: "POST", body: fd });
      const upJson: unknown = await upRes.json().catch(() => null);
      const url =
        upJson && typeof upJson === "object" && "url" in upJson && typeof (upJson as { url: unknown }).url === "string"
          ? (upJson as { url: string }).url
          : null;
      if (!upRes.ok || !url) {
        throw new Error((await readError(upRes)) ?? t("common.error"));
      }

      const patchRes = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoUrl: url }),
      });
      if (!patchRes.ok) {
        throw new Error((await readError(patchRes)) ?? t("common.error"));
      }

      await refetch();
      toast({ title: t("profile.profileUpdated") });
    } catch (err) {
      toast({
        variant: "destructive",
        title: t("common.error"),
        description: err instanceof Error && err.message !== t("common.error") ? err.message : undefined,
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  // ─── Contact & emergency save ──────────────────────────────────────

  const handleSaveContact = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (!employee) return;
    setSavingContact(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: contact.phone,
          address: contact.address,
          emergencyContact: contact.emergencyContact,
          emergencyPhone: contact.emergencyPhone,
        }),
      });
      if (!res.ok) {
        throw new Error((await readError(res)) ?? t("common.error"));
      }
      await refetch();
      toast({ title: t("profile.profileUpdated") });
    } catch (err) {
      toast({
        variant: "destructive",
        title: t("common.error"),
        description: err instanceof Error && err.message !== t("common.error") ? err.message : undefined,
      });
    } finally {
      setSavingContact(false);
    }
  };

  // ─── Change password (POST /api/auth/change-password) ──────────────

  const handleChangePassword = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (!passwords.currentPassword || !passwords.newPassword || !passwords.confirmPassword) {
      toast({ variant: "destructive", title: t("common.required") });
      return;
    }
    if (passwords.newPassword !== passwords.confirmPassword) {
      toast({ variant: "destructive", title: t("profile.passwordMismatch") });
      return;
    }
    if (passwords.newPassword.length < 8) {
      toast({ variant: "destructive", title: t("profile.passwordTooShort") });
      return;
    }

    setChangingPassword(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: passwords.currentPassword,
          newPassword: passwords.newPassword,
        }),
      });
      if (!res.ok) {
        const serverMsg = (await readError(res)) ?? "";
        // The shared endpoint returns English-only text; map the known case so
        // the message is localized.
        const wrongCurrent = serverMsg.toLowerCase().includes("incorrect");
        throw new Error(wrongCurrent ? t("profile.currentPasswordWrong") : serverMsg || t("common.error"));
      }
      setPasswords(EMPTY_PASSWORD);
      toast({ title: t("profile.passwordChanged") });
    } catch (err) {
      toast({
        variant: "destructive",
        title: t("common.error"),
        description: err instanceof Error && err.message !== t("common.error") ? err.message : undefined,
      });
    } finally {
      setChangingPassword(false);
    }
  };

  // ─── Loading skeleton ──────────────────────────────────────────────

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[900px] space-y-6" aria-busy="true">
        <Card>
          <CardContent className="flex items-center gap-4 p-6 sm:gap-6">
            <Skeleton className="size-20 shrink-0 rounded-full md:size-24" />
            <div className="w-full space-y-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-64" />
              <Skeleton className="h-3 w-40" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-36" />
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-44" />
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  // ─── Fatal load error ──────────────────────────────────────────────

  if (loadError || !user) {
    return (
      <div className="mx-auto w-full max-w-[900px] space-y-6">
        <Alert variant="destructive">
          <Info className="h-4 w-4" />
          <AlertDescription>{t("common.error")}</AlertDescription>
        </Alert>
        <Button onClick={() => window.location.reload()} className="min-h-11">
          {t("common.back")}
        </Button>
      </div>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────

  return (
    <div className="mx-auto w-full max-w-[900px] space-y-6">
      {/* Header card */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:gap-6">
          <div className="flex items-center gap-4 sm:gap-6">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={!canUploadPhoto || uploadingPhoto}
              className="group relative shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-default"
              aria-label={t("profile.avatarAlt")}
              aria-disabled={!canUploadPhoto || uploadingPhoto}
            >
              <Avatar className="size-20 border bg-muted md:size-24">
                {employee?.photoUrl ? (
                  <AvatarImage src={employee.photoUrl} alt={displayName || t("profile.avatarAlt")} />
                ) : null}
                <AvatarFallback className="text-xl font-semibold md:text-2xl">
                  <MmText>{initialsOf(displayName)}</MmText>
                </AvatarFallback>
              </Avatar>
              {canUploadPhoto ? (
                <span
                  aria-hidden
                  className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-focus-visible:opacity-100 group-hover:opacity-100"
                >
                  {uploadingPhoto ? <Loader2 className="h-6 w-6 animate-spin" /> : <Camera className="h-6 w-6" />}
                </span>
              ) : null}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={handlePhotoSelected}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-bold sm:text-2xl">
                  <MmText>{displayName}</MmText>
                </h1>
                <Badge>{t(`status.${user.role}`)}</Badge>
              </div>
              <p className="truncate text-sm text-muted-foreground">{user.email}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                <T k="profile.lastLogin" />: {formatDateTime(user.lastLoginAt)}
              </p>
              {canUploadPhoto ? (
                <p className="mt-1 text-xs text-muted-foreground">{t("profile.photoHint")}</p>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Language preference card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Languages className="h-5 w-5 text-muted-foreground" aria-hidden />
            <T k="profile.languagePreference" />
          </CardTitle>
          <CardDescription>
            <T k="profile.languageHint" />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid max-w-sm grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setLang("en");
                router.refresh();
              }}
              aria-pressed={lang === "en"}
              className={cn(
                "flex min-h-11 items-center justify-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                lang === "en"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:bg-accent hover:text-accent-foreground"
              )}
            >
              {lang === "en" ? <Check className="h-4 w-4" aria-hidden /> : null}
              English
            </button>
            <button
              type="button"
              onClick={() => {
                setLang("my");
                router.refresh();
              }}
              aria-pressed={lang === "my"}
              className={cn(
                "flex min-h-11 items-center justify-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                lang === "my"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:bg-accent hover:text-accent-foreground"
              )}
            >
              {lang === "my" ? <Check className="h-4 w-4" aria-hidden /> : null}
              <MmText>{"မြန်မာ"}</MmText>
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Employment card (read-only) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-muted-foreground" aria-hidden />
            <T k="profile.employmentInfo" />
          </CardTitle>
        </CardHeader>
        <CardContent>
          {employee ? (
            <dl className="grid gap-4 sm:grid-cols-2">
              <InfoField label={t("profile.employeeNo")}>{employee.employeeNo}</InfoField>
              <InfoField label={t("common.department")}>
                <MmText>{bi(employee.department?.name, employee.department?.nameMy) || "-"}</MmText>
              </InfoField>
              <InfoField label={t("common.position")}>
                <MmText>{bi(employee.position?.title, employee.position?.titleMy) || "-"}</MmText>
              </InfoField>
              <InfoField label={t("profile.joined")}>{formatDate(employee.joinDate)}</InfoField>
              <InfoField label={t("profile.baseSalary")}>{formatMoney(employee.baseSalary)}</InfoField>
              <InfoField label={t("profile.employmentType")}>
                <Badge variant="outline">{t(`status.${employee.employmentType}`)}</Badge>
              </InfoField>
              <InfoField label={t("common.status")}>
                <Badge>{t(`status.${employee.status}`)}</Badge>
              </InfoField>
            </dl>
          ) : (
            <Alert>
              <Info className="h-4 w-4" />
              <AlertDescription>
                <T k="profile.notLinked" />
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Contact & Emergency card (editable; requires linked employee) */}
      {employee ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Phone className="h-5 w-5 text-muted-foreground" aria-hidden />
              <T k="profile.contactInfo" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveContact} className="grid gap-4 md:grid-cols-2" noValidate>
              <div className="grid gap-2">
                <Label htmlFor="profile-phone">
                  <T k="common.phone" />
                </Label>
                <Input
                  id="profile-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={50}
                  className="h-11"
                  value={contact.phone}
                  onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
                  placeholder={t("profile.notSet")}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="profile-emergency-contact">
                  <T k="profile.emergencyContact" />
                </Label>
                <Input
                  id="profile-emergency-contact"
                  type="text"
                  maxLength={200}
                  className="h-11"
                  value={contact.emergencyContact}
                  onChange={(e) => setContact((c) => ({ ...c, emergencyContact: e.target.value }))}
                  placeholder={t("profile.notSet")}
                />
              </div>
              <div className="grid gap-2 md:col-span-2">
                <Label htmlFor="profile-address">
                  <T k="common.address" />
                </Label>
                <Textarea
                  id="profile-address"
                  rows={3}
                  maxLength={2000}
                  value={contact.address}
                  onChange={(e) => setContact((c) => ({ ...c, address: e.target.value }))}
                  placeholder={t("profile.notSet")}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="profile-emergency-phone">
                  <T k="profile.emergencyPhone" />
                </Label>
                <Input
                  id="profile-emergency-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={50}
                  className="h-11"
                  value={contact.emergencyPhone}
                  onChange={(e) => setContact((c) => ({ ...c, emergencyPhone: e.target.value }))}
                  placeholder={t("profile.notSet")}
                />
              </div>
              <div className="flex items-end md:col-span-2">
                <Button type="submit" className="min-h-11 w-full sm:w-40" disabled={savingContact}>
                  {savingContact ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                  <T k="common.save" />
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Change password card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-muted-foreground" aria-hidden />
            <T k="profile.changePassword" />
          </CardTitle>
          <CardDescription>
            <T k="profile.accountSecurity" />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="grid gap-4 md:grid-cols-2" noValidate>
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="profile-current-password">
                <T k="profile.currentPassword" />
              </Label>
              <Input
                id="profile-current-password"
                type="password"
                autoComplete="current-password"
                className="h-11"
                value={passwords.currentPassword}
                onChange={(e) => setPasswords((p) => ({ ...p, currentPassword: e.target.value }))}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="profile-new-password">
                <T k="profile.newPassword" />
              </Label>
              <Input
                id="profile-new-password"
                type="password"
                autoComplete="new-password"
                className="h-11"
                value={passwords.newPassword}
                onChange={(e) => setPasswords((p) => ({ ...p, newPassword: e.target.value }))}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="profile-confirm-password">
                <T k="profile.confirmPassword" />
              </Label>
              <Input
                id="profile-confirm-password"
                type="password"
                autoComplete="new-password"
                className="h-11"
                value={passwords.confirmPassword}
                onChange={(e) => setPasswords((p) => ({ ...p, confirmPassword: e.target.value }))}
              />
            </div>
            <div className="flex items-end md:col-span-2">
              <Button type="submit" className="min-h-11 w-full sm:w-40" disabled={changingPassword}>
                {changingPassword ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                <T k="common.save" />
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
