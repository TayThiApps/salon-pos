import logo from "@/assets/logo.png";
import { useI18n } from "@/lib/i18n";

export function Logo({ size = 32 }: { size?: number }) {
  const { t } = useI18n();
  return (
    <img
      src={logo}
      alt={t("app.name")}
      width={size}
      height={size}
      loading="lazy"
      style={{ width: size, height: size }}
      className="object-contain"
    />
  );
}
