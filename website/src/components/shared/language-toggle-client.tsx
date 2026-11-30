"use client";

// Reusable language switch (EN / မြန်မာ). Writes the hrms-lang cookie and
// refreshes server components so the whole app re-renders in the new language.
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Globe } from "lucide-react";

export function LanguageToggleClient({ variant }: { variant?: "login" }) {
  const { lang, setLang } = useT();
  const router = useRouter();

  function change(next: "en" | "my") {
    if (next === lang) return;
    setLang(next);
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            "gap-1.5",
            variant === "login"
              ? "border-0 bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground"
              : "gap-1.5 border px-2 backdrop-blur"
          )}
          aria-label="Switch language"
        >
          <Globe className="h-[18px] w-[18px]" />
          <span className={cn("text-xs font-medium", lang === "my" && "mm-text")}>
            {lang === "my" ? "မြန်မာ" : "EN"}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        <DropdownMenuItem
          onClick={() => change("en")}
          className={cn(lang === "en" && "bg-accent text-accent-foreground")}
        >
          English
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => change("my")}
          className={cn("mm-text", lang === "my" && "bg-accent text-accent-foreground")}
        >
          မြန်မာ
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
