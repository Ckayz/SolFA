"use client";

import CloseIcon from "@mui/icons-material/Close";
import TelegramIcon from "@mui/icons-material/Telegram";
import {
  Alert,
  Box,
  Button,
  Dialog,
  IconButton,
  Stack,
  TextField,
  useTheme,
} from "@mui/material";
import { useTranslations } from "next-intl";
import * as React from "react";
import { ApiError, api } from "@/lib/api/client";
import { useFeatureFlags } from "@/providers/FeatureFlagsProvider";

// TODO(solfa): predictefy backed the invite gate with `useInviteAccessStatus`
// (a GrowthBook-style server check). SolFA stubs that out — the gate is driven
// purely by the `inviteGateAppEntryEnabled` feature flag, which the locale
// layout currently passes as `false` (always allowed). When false the modal
// stays closed in uncontrolled mode and the app is open.

function XBrandIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M15.2719 1.58655H18.0831L11.9414 8.60612L19.1667 18.1582H13.5094L9.07837 12.3649L4.0083 18.1582H1.19537L7.76454 10.65L0.833344 1.58655H6.63427L10.6395 6.88182L15.2719 1.58655ZM14.2853 16.4755H15.843L5.78784 3.18082H4.11623L14.2853 16.4755Z"
        fill="currentColor"
      />
    </svg>
  );
}

const FOOTER_SOCIAL_LINKS: Array<{
  label: string;
  href: string;
  external?: boolean;
  icon: React.ReactNode;
}> = [
  {
    label: "X",
    href: "https://x.com/solfa",
    external: true,
    icon: <XBrandIcon />,
  },
  {
    label: "Telegram",
    href: "https://t.me/solfa",
    external: true,
    icon: <TelegramIcon sx={{ fontSize: "0.9375rem" }} />,
  },
];

type LoginModalProps = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  allowDismiss?: boolean;
};

function getLoginErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const payload = error.payload;
    if (payload && typeof payload === "object") {
      const record = payload as Record<string, unknown>;
      const apiMessage = record.error ?? record.message ?? record.details;
      if (typeof apiMessage === "string" && apiMessage.trim()) {
        return apiMessage;
      }
    }
    if (error.message.trim()) return error.message;
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function LoginModal({
  open: openProp,
  onOpenChange,
  allowDismiss = false,
}: LoginModalProps) {
  const [code, setCode] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [isOpen, setIsOpen] = React.useState(false);

  const theme = useTheme();
  const t = useTranslations("Common.LoginModal");
  const tCommon = useTranslations("Common");
  const { inviteGateAppEntryEnabled } = useFeatureFlags();
  const isControlled = typeof openProp === "boolean";
  const visible = isControlled ? openProp : isOpen;

  const setOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) {
        setIsOpen(nextOpen);
      }
      onOpenChange?.(nextOpen);
    },
    [isControlled, onOpenChange],
  );

  // Without a server access check, the gate is purely flag-driven. When the
  // flag is off the modal never auto-opens; when on we show it (no invite =>
  // no entry) until a code is accepted and the page reloads.
  React.useEffect(() => {
    if (isControlled) return;
    setIsOpen(Boolean(inviteGateAppEntryEnabled));
  }, [inviteGateAppEntryEnabled, isControlled]);

  React.useEffect(() => {
    if (isControlled || !inviteGateAppEntryEnabled) return;

    const params = new URLSearchParams(window.location.search);
    const urlErr = params.get("err");
    if (urlErr) {
      setErr(urlErr);
      setIsOpen(true);
      const url = new URL(window.location.href);
      url.searchParams.delete("err");
      window.history.replaceState({}, "", url);
    }
  }, [inviteGateAppEntryEnabled, isControlled]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);

    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      setErr(t("error_required"));
      return;
    }

    setLoading(true);
    try {
      const data = await api.post<{ error?: string }>("/auth/login", {
        code: cleaned,
      });

      if (data.error) {
        setErr(data.error ?? t("error_failed"));
        return;
      }

      setOpen(false);
      window.location.reload();
    } catch (error) {
      setErr(getLoginErrorMessage(error, t("error_failed")));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={visible}
      maxWidth="sm"
      fullWidth
      PaperProps={{
        sx: {
          background: "#ffffff",
          color: theme.palette.text.primary,
          borderRadius: 3,
          p: 4,
          border: "1px solid",
          borderColor: "divider",
        },
      }}
      BackdropProps={{
        sx: {
          backdropFilter: "blur(8px)",
          backgroundColor: "rgba(0, 0, 0, 0.5)",
        },
      }}
      disableEscapeKeyDown
      onClose={(_, reason) => {
        if (allowDismiss || reason !== "backdropClick") {
          setOpen(false);
        }
      }}
    >
      <Stack spacing={3} alignItems="center">
        {allowDismiss ? (
          <Box
            sx={{ width: "100%", display: "flex", justifyContent: "flex-end" }}
          >
            <IconButton
              aria-label={tCommon("close")}
              onClick={() => setOpen(false)}
              sx={{ mt: -1, mr: -1 }}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </Box>
        ) : null}

        {/* Logo */}
        <Box sx={{ textAlign: "center" }}>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 0.5,
            }}
          >
            <Box
              component="img"
              src="/brand/logo.svg"
              alt="SolFA"
              onError={(e: React.SyntheticEvent<HTMLImageElement, Event>) => {
                e.currentTarget.style.display = "none";
              }}
              sx={{ width: "8.75rem", height: "auto", display: "block" }}
            />
            <Box
              sx={{
                bgcolor: "primary.main",
                color: "white",
                px: 1,
                py: 0.25,
                borderRadius: 1,
                fontSize: "0.65rem",
                fontWeight: 700,
                alignSelf: "center",
              }}
            >
              BETA
            </Box>
          </Box>
        </Box>

        {/* Error Alert */}
        {err && (
          <Alert
            severity="error"
            sx={{
              width: "100%",
            }}
          >
            {err}
          </Alert>
        )}

        {/* Form */}
        <Box component="form" onSubmit={submit} sx={{ width: "100%" }}>
          <Stack spacing={2}>
            <TextField
              placeholder={t("placeholder")}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              autoFocus
              fullWidth
              error={Boolean(err)}
              inputProps={{
                autoCapitalize: "characters",
                autoCorrect: "off",
                spellCheck: false,
                style: {
                  textAlign: "center",
                  fontSize: "1.1rem",
                  padding: "1rem",
                },
              }}
              sx={{
                "& .MuiOutlinedInput-root": {
                  bgcolor: "rgba(0, 0, 0, 0.03)",
                  borderRadius: 2,
                  "& fieldset": {
                    borderColor: "rgba(0, 0, 0, 0.23)",
                  },
                  "&:hover fieldset": {
                    borderColor: "rgba(0, 0, 0, 0.4)",
                  },
                  "&.Mui-focused fieldset": {
                    borderColor: "primary.main",
                  },
                },
                "& .MuiOutlinedInput-input": {
                  color: "#16171a",
                },
                "& .MuiOutlinedInput-input::placeholder": {
                  color: "rgba(0, 0, 0, 0.5)",
                  opacity: 1,
                },
              }}
            />

            <Button
              type="submit"
              variant="contained"
              size="large"
              disabled={loading}
              sx={{
                bgcolor: "primary.main",
                color: "white",
                fontWeight: 700,
                borderRadius: 2,
                py: 1.5,
                fontSize: "1rem",
                "&:hover": {
                  bgcolor: "primary.dark",
                },
                "&.Mui-disabled": {
                  bgcolor: "action.disabledBackground",
                  color: "action.disabled",
                },
              }}
            >
              {loading ? t("checking") : t("submit")}
            </Button>
          </Stack>
        </Box>

        <Box
          sx={{
            width: "100%",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 1,
          }}
        >
          <Box
            component="a"
            href="mailto:contact@solfa.app"
            sx={{
              color: "#16171a",
              textDecoration: "none",
              fontSize: "0.875rem",
              lineHeight: 1.43,
              "&:hover": {
                color: theme.palette.primary.main,
              },
            }}
          >
            contact@solfa.app
          </Box>

          <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.15 }}>
            {FOOTER_SOCIAL_LINKS.map((item) => (
              <IconButton
                key={item.label}
                component="a"
                href={item.href}
                target={item.external ? "_blank" : undefined}
                rel={item.external ? "noopener noreferrer" : undefined}
                aria-label={item.label}
                size="small"
                sx={{
                  width: "1.375rem",
                  height: "1.375rem",
                  color: theme.palette.primary.main,
                  "&:hover": {
                    bgcolor: "transparent",
                    color: theme.palette.primary.dark,
                  },
                }}
              >
                {item.icon}
              </IconButton>
            ))}
          </Box>
        </Box>
      </Stack>
    </Dialog>
  );
}
