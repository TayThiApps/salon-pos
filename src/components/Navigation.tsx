import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";

export function Navigation() {
  const { t } = useI18n();
  const { user } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <header className="sticky top-0 z-40 w-full border-b bg-background/95 backdrop-blur-sm">
      <div className="container mx-auto flex h-14 items-center gap-4 px-4">
        <Link to="/" className="flex shrink-0 items-center space-x-2">
          <Logo size={28} />
          <span className="hidden font-bold sm:inline">{t("app.name")}</span>
        </Link>

        {user && (
          <nav className="flex items-center gap-4 text-sm font-medium">
            <Link
              to="/sales"
              className="text-foreground/60 transition-colors hover:text-foreground/80"
              activeProps={{ className: "text-foreground" }}
            >
              {t("nav.sales")}
            </Link>
            <Link
              to="/catalog"
              className="text-foreground/60 transition-colors hover:text-foreground/80"
              activeProps={{ className: "text-foreground" }}
            >
              {t("nav.catalog")}
            </Link>
            <Link
              to="/clients"
              className="text-foreground/60 transition-colors hover:text-foreground/80"
              activeProps={{ className: "text-foreground" }}
            >
              {t("nav.clients")}
            </Link>
            <Link
              to="/settings"
              className="text-foreground/60 transition-colors hover:text-foreground/80"
              activeProps={{ className: "text-foreground" }}
            >
              {t("nav.settings")}
            </Link>
            <Link
              to="/reports"
              className="text-foreground/60 transition-colors hover:text-foreground/80"
              activeProps={{ className: "text-foreground" }}
            >
              {t("nav.reports")}
            </Link>
          </nav>
        )}

        <div className="ml-auto flex items-center gap-2">
          <Link
            to="/legal"
            className="hidden text-sm text-foreground/60 transition-colors hover:text-foreground/80 sm:inline"
            activeProps={{ className: "text-foreground" }}
          >
            {t("nav.legal")}
          </Link>
          <LanguageSwitcher />

          {user ? (
            <Button variant="outline" size="sm" onClick={signOut}>
              {t("nav.signOut")}
            </Button>
          ) : (
            <Button size="sm" asChild>
              <Link to="/auth">{t("nav.signIn")}</Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
