"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import MailRoundedIcon from "@mui/icons-material/MailRounded";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  Divider,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { alpha, type Theme, useTheme } from "@mui/material/styles";
import {
  useLogin,
  useLoginWithEmail,
  useLoginWithOAuth,
  usePrivy,
} from "@privy-io/react-auth";
import * as React from "react";
import { useAuthModal } from "@/providers/AuthModalContext";

// SolFA is Kalshi-only — the "Link Polymarket Account" flow and
// PolymarketConnectionGuide screens from predictefy were dropped.
type Screen = "main" | "email-otp";

function formatPrivyAuthError(err: unknown) {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : (() => {
            try {
              return JSON.stringify(err);
            } catch {
              return "Authentication failed. Please try again.";
            }
          })();

  const normalized = message.toLowerCase();

  if (normalized.includes("captcha")) {
    return "Captcha verification failed. Please try again.";
  }

  return message || "Authentication failed. Please try again.";
}

const closeButtonSx = (theme: Theme) => {
  const isDark = theme.palette.mode === "dark";
  return {
    color: isDark
      ? "rgba(255,255,255,0.72)"
      : alpha(theme.palette.text.primary, 0.72),
    bgcolor: isDark
      ? "rgba(255,255,255,0.08)"
      : alpha(theme.palette.common.black, 0.05),
    border: `1px solid ${
      isDark
        ? "rgba(255,255,255,0.08)"
        : alpha(theme.palette.common.black, 0.08)
    }`,
    "&:hover": {
      bgcolor: isDark
        ? "rgba(255,255,255,0.12)"
        : alpha(theme.palette.common.black, 0.1),
    },
  };
};

const inputSx = (theme: Theme) => {
  const isDark = theme.palette.mode === "dark";
  const autofillTextColor = isDark ? "#FFFFFF" : theme.palette.text.primary;
  return {
    "& .MuiOutlinedInput-root": {
      bgcolor: isDark
        ? "rgba(255,255,255,0.05)"
        : alpha(theme.palette.common.black, 0.03),
      borderRadius: 2.5,
      color: theme.palette.text.primary,
      boxShadow: `inset 0 0 0 1px ${
        isDark
          ? "rgba(255,255,255,0.08)"
          : alpha(theme.palette.common.black, 0.08)
      }`,
      minHeight: "3.5rem",
      "& fieldset": {
        borderColor: isDark
          ? "rgba(255,255,255,0.06)"
          : alpha(theme.palette.common.black, 0.1),
      },
      "&:hover fieldset": {
        borderColor: isDark
          ? "rgba(255,255,255,0.14)"
          : alpha(theme.palette.common.black, 0.2),
      },
      "&.Mui-focused fieldset": {
        borderColor: isDark
          ? "rgba(255,255,255,0.24)"
          : alpha(theme.palette.common.black, 0.28),
      },
    },
    "& .MuiOutlinedInput-input": {
      backgroundColor: "transparent !important",
      boxShadow: "none !important",
    },
    "& .MuiOutlinedInput-input:-webkit-autofill": {
      WebkitTextFillColor: autofillTextColor,
      caretColor: autofillTextColor,
      transition: "background-color 9999s ease-out 0s",
      WebkitBoxShadow: `0 0 0 1000px ${
        isDark ? "rgba(21,21,24,0)" : "rgba(255,255,255,0)"
      } inset !important`,
      boxShadow: `0 0 0 1000px ${
        isDark ? "rgba(21,21,24,0)" : "rgba(255,255,255,0)"
      } inset !important`,
      borderRadius: 0,
    },
    "& .MuiOutlinedInput-input:-webkit-autofill:hover": {
      WebkitTextFillColor: autofillTextColor,
    },
    "& .MuiOutlinedInput-input:-webkit-autofill:focus": {
      WebkitTextFillColor: autofillTextColor,
    },
    "& input::placeholder": {
      color: isDark
        ? "rgba(255,255,255,0.42)"
        : alpha(theme.palette.text.primary, 0.45),
      opacity: 1,
    },
  };
};

function BrandImage({
  src,
  alt,
  size = 18,
  width,
  height,
  borderRadius = 0,
}: {
  src: string;
  alt: string;
  size?: number;
  width?: number;
  height?: number;
  borderRadius?: number | string;
}) {
  return (
    <Box
      component="img"
      src={src}
      alt={alt}
      sx={{
        width: width ?? size,
        height: height ?? size,
        borderRadius,
        objectFit: "contain",
      }}
      onError={(e: React.SyntheticEvent<HTMLImageElement>) => {
        e.currentTarget.style.display = "none";
      }}
    />
  );
}

function WalletIcons() {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const icons = [
    { src: "/wallet-logos/metamask.webp", alt: "MetaMask" },
    { src: "/wallet-logos/phantom.webp", alt: "Phantom" },
    { src: "/wallet-logos/rainbow.webp", alt: "Rainbow" },
  ];

  return (
    <Box sx={{ display: "flex", alignItems: "center" }}>
      {icons.map((icon, idx) => (
        <Box
          key={icon.alt}
          sx={{
            width: "1.75rem",
            height: "1.75rem",
            borderRadius: "50%",
            overflow: "hidden",
            ml: idx === 0 ? 0 : -0.4,
            border: isDark
              ? "1px solid rgba(255,255,255,0.14)"
              : `1px solid ${alpha(theme.palette.common.black, 0.14)}`,
            boxShadow: "0 4px 10px rgba(0,0,0,0.22)",
            bgcolor: isDark ? "#1F2024" : "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <BrandImage src={icon.src} alt={icon.alt} size={18} />
        </Box>
      ))}
    </Box>
  );
}

function GoogleIcon() {
  return <BrandImage src="https://www.google.com/favicon.ico" alt="Google" />;
}

function XIcon() {
  return (
    <Box sx={{ display: "flex", alignItems: "center" }}>
      <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M15.2719 1.58655H18.0831L11.9414 8.60612L19.1667 18.1582H13.5094L9.07837 12.3649L4.0083 18.1582H1.19537L7.76454 10.65L0.833344 1.58655H6.63427L10.6395 6.88182L15.2719 1.58655ZM14.2853 16.4755H15.843L5.78784 3.18082H4.11623L14.2853 16.4755Z"
          fill="currentColor"
        />
      </svg>
    </Box>
  );
}

export default function CustomAuthModal() {
  const { isOpen, closeAuthModal, openAuthModal } = useAuthModal();
  const [screen, setScreen] = React.useState<Screen>("main");
  const [email, setEmail] = React.useState("");
  const [otp, setOtp] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [oauthProvider, setOauthProvider] = React.useState<
    "google" | "twitter" | null
  >(null);
  const walletLoginRequestedRef = React.useRef(false);

  React.useEffect(() => {
    if (isOpen) {
      setScreen("main");
      setEmail("");
      setOtp("");
      setError(null);
    }
  }, [isOpen]);

  const { ready } = usePrivy();
  const { login } = useLogin({
    onComplete: () => {
      walletLoginRequestedRef.current = false;
      closeAuthModal();
    },
    onError: (err) => {
      walletLoginRequestedRef.current = false;
      const normalized = String(err).toLowerCase();
      if (
        normalized.includes("user_exited") ||
        normalized.includes("user_rejected") ||
        normalized.includes("popup_closed")
      ) {
        return;
      }
      setError("Wallet connection failed. Please try again.");
      openAuthModal();
    },
  });

  const { initOAuth, loading: oauthLoading } = useLoginWithOAuth({
    onComplete: () => {
      setOauthProvider(null);
      closeAuthModal();
    },
    onError: (err) => {
      setOauthProvider(null);
      setError(formatPrivyAuthError(err));
    },
  });

  const {
    sendCode,
    loginWithCode,
    state: emailState,
  } = useLoginWithEmail({
    onComplete: closeAuthModal,
    onError: (err) => setError(String(err)),
  });

  const emailLoading =
    emailState.status === "sending-code" ||
    emailState.status === "submitting-code";

  async function handleSendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim();
    if (!trimmed) {
      setError("Please enter your email address.");
      return;
    }
    try {
      await sendCode({ email: trimmed });
      setScreen("email-otp");
    } catch {
      setError("Failed to send code. Please try again.");
    }
  }

  async function handleLoginWithCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!otp.trim()) {
      setError("Please enter the verification code.");
      return;
    }
    try {
      await loginWithCode({ code: otp.trim() });
    } catch {
      setError("Invalid or expired code. Please try again.");
    }
  }

  async function handleOAuth(provider: "google" | "twitter") {
    setError(null);
    setOauthProvider(provider);

    try {
      await initOAuth({ provider });
    } catch (err) {
      setOauthProvider(null);
      setError(formatPrivyAuthError(err));
    }
  }

  function handleConnectWallet() {
    walletLoginRequestedRef.current = true;
    closeAuthModal();
    login({
      loginMethods: ["wallet"],
      walletChainType: "ethereum-only",
    });
  }

  function go(next: Screen) {
    setError(null);
    setScreen(next);
  }

  const isEmailOtpScreen = screen === "email-otp";

  return (
    <Dialog
      open={isOpen}
      disableScrollLock
      onClose={(_, reason) => {
        if (reason === "backdropClick" || reason === "escapeKeyDown") {
          closeAuthModal();
        }
      }}
      disableEscapeKeyDown={false}
      slotProps={{
        paper: {
          sx: (theme) => ({
            background:
              theme.palette.mode === "dark"
                ? "#151518"
                : theme.palette.background.paper,
            backgroundImage:
              theme.palette.mode === "dark"
                ? "radial-gradient(circle at top, rgba(255,255,255,0.06), transparent 55%)"
                : "radial-gradient(circle at top, rgba(0,0,0,0.04), transparent 55%)",
            color: theme.palette.text.primary,
            borderRadius: 4,
            border: `1px solid ${
              theme.palette.mode === "dark"
                ? "rgba(255,255,255,0.10)"
                : alpha(theme.palette.common.black, 0.06)
            }`,
            p: 0,
            maxWidth: isEmailOtpScreen ? "22.25rem" : "24.5rem",
            width: "calc(100% - 24px)",
            boxShadow:
              theme.palette.mode === "dark"
                ? "0 32px 90px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.03)"
                : isEmailOtpScreen
                  ? "0 30px 80px rgba(44,53,86,0.14), inset 0 1px 0 rgba(255,255,255,0.8)"
                  : "0 24px 72px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.7)",
            overflow: "hidden",
            maxHeight: "calc(100dvh - 24px)",
            display: "flex",
            flexDirection: "column",
          }),
        },
        backdrop: {
          sx: (theme) => ({
            backdropFilter: "blur(10px)",
            background:
              theme.palette.mode === "dark"
                ? isEmailOtpScreen
                  ? "rgba(0,0,0,0.88)"
                  : "rgba(0,0,0,0.82)"
                : isEmailOtpScreen
                  ? "rgba(250,250,252,0.72)"
                  : "radial-gradient(circle at top, rgba(255,255,255,0.22), transparent 30%), rgba(0,0,0,0.35)",
          }),
        },
      }}
    >
      {screen === "main" && (
        <MainScreen
          email={email}
          setEmail={setEmail}
          error={error}
          googleLoading={oauthLoading && oauthProvider === "google"}
          twitterLoading={oauthLoading && oauthProvider === "twitter"}
          emailLoading={emailLoading}
          ready={ready}
          onGoogle={() => {
            void handleOAuth("google");
          }}
          onTwitter={() => {
            void handleOAuth("twitter");
          }}
          onEmailSubmit={handleSendCode}
          onConnectWallet={handleConnectWallet}
          onClose={closeAuthModal}
        />
      )}
      {screen === "email-otp" && (
        <EmailOtpScreen
          email={email}
          otp={otp}
          setOtp={setOtp}
          error={error}
          loading={emailLoading}
          onBack={() => go("main")}
          onSubmit={handleLoginWithCode}
          onResend={() => {
            setError(null);
            void sendCode({ email: email.trim() });
          }}
        />
      )}
    </Dialog>
  );
}

type MainScreenProps = {
  email: string;
  setEmail: (value: string) => void;
  error: string | null;
  googleLoading: boolean;
  twitterLoading: boolean;
  emailLoading: boolean;
  ready: boolean;
  onGoogle: () => void;
  onTwitter: () => void;
  onEmailSubmit: (e: React.FormEvent) => void;
  onConnectWallet: () => void;
  onClose: () => void;
};

function MainScreen({
  email,
  setEmail,
  error,
  googleLoading,
  twitterLoading,
  emailLoading,
  ready,
  onGoogle,
  onTwitter,
  onEmailSubmit,
  onConnectWallet,
  onClose,
}: MainScreenProps) {
  const theme = useTheme();
  const logoSrc =
    theme.palette.mode === "light"
      ? "/fifalogo/FIFA-2026-World-Cup-Logo-75.png"
      : "/fifalogo/FIFA-2026-World-Cup-White-Logo.png";

  return (
    <Stack spacing={2} sx={{ p: 3.25, pt: 2.25, position: "relative" }}>
      <IconButton
        size="small"
        onClick={onClose}
        sx={{
          color: (theme) =>
            theme.palette.mode === "dark"
              ? "rgba(255,255,255,0.72)"
              : alpha(theme.palette.text.primary, 0.72),
          position: "absolute",
          top: 10,
          right: 10,
          width: "1.625rem",
          height: "1.625rem",
          "&:hover": {
            color: (theme) =>
              theme.palette.mode === "dark"
                ? "rgba(255,255,255,0.9)"
                : alpha(theme.palette.text.primary, 0.92),
            bgcolor: "transparent",
          },
        }}
        aria-label="Close auth modal"
      >
        ✕
      </IconButton>

      <Box sx={{ textAlign: "center", px: 1, mt: 1.5 }}>
        <Box sx={{ display: "flex", justifyContent: "center" }}>
          <BrandImage src={logoSrc} alt="SolFA" width={236} height={92} />
        </Box>
        <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
          Sign in to start trading on prediction markets.
        </Typography>
      </Box>

      {error ? (
        <Alert severity="error" sx={{ borderRadius: 2.5 }}>
          {error}
        </Alert>
      ) : null}

      <AuthButton
        onClick={onGoogle}
        disabled={googleLoading || twitterLoading || emailLoading}
        loading={googleLoading}
        startIcon={<GoogleIcon />}
      >
        Google
      </AuthButton>

      <AuthButton
        onClick={onTwitter}
        disabled={googleLoading || twitterLoading || emailLoading}
        loading={twitterLoading}
        startIcon={<XIcon />}
      >
        Twitter / X
      </AuthButton>

      <Box component="form" onSubmit={onEmailSubmit}>
        <TextField
          placeholder="your@email.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          fullWidth
          size="small"
          type="email"
          disabled={emailLoading || googleLoading || twitterLoading}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Box
                    sx={{
                      minWidth: "2.125rem",
                      mr: 1.5,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <MailRoundedIcon
                      sx={{ color: "text.secondary", fontSize: "1.1875rem" }}
                    />
                  </Box>
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment position="end">
                  <Button
                    type="submit"
                    size="small"
                    disabled={
                      emailLoading ||
                      googleLoading ||
                      twitterLoading ||
                      !email.trim()
                    }
                    sx={{
                      color: "text.secondary",
                      minWidth: "auto",
                      textTransform: "none",
                      fontWeight: 600,
                      px: 0,
                    }}
                  >
                    {emailLoading ? (
                      <CircularProgress size={14} color="inherit" />
                    ) : (
                      "Submit"
                    )}
                  </Button>
                </InputAdornment>
              ),
            },
          }}
          sx={(theme) => ({
            ...inputSx(theme),
            "& .MuiInputAdornment-positionStart": {
              mr: 0,
            },
            "& .MuiOutlinedInput-input": {
              py: 1.95,
            },
          })}
        />
      </Box>

      <Divider
        sx={{
          borderColor: (theme) =>
            theme.palette.mode === "dark"
              ? "rgba(255,255,255,0.1)"
              : alpha(theme.palette.common.black, 0.14),
          my: 0.5,
        }}
      />

      <AuthButton
        onClick={onConnectWallet}
        disabled={!ready}
        loading={false}
        startIcon={<WalletIcons />}
        helper="MetaMask, Phantom, Rainbow, and more"
      >
        Connect Wallet
      </AuthButton>

      <Box
        sx={{
          mt: 0.25,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 0.75,
          color: "text.secondary",
        }}
      >
        <Typography
          variant="caption"
          sx={{ fontWeight: 500, letterSpacing: 0.2 }}
        >
          Powered by{" "}
          <Box component="span" sx={{ fontWeight: 700 }}>
            Privy
          </Box>
        </Typography>
      </Box>
    </Stack>
  );
}

type EmailOtpScreenProps = {
  email: string;
  otp: string;
  setOtp: (value: string) => void;
  error: string | null;
  loading: boolean;
  onBack: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onResend: () => void;
};

function EmailOtpScreen({
  email,
  otp,
  setOtp,
  error,
  loading,
  onBack,
  onSubmit,
  onResend,
}: EmailOtpScreenProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const formRef = React.useRef<HTMLFormElement | null>(null);
  const lastSubmittedOtpRef = React.useRef<string | null>(null);
  const digits = Array.from({ length: 6 }, (_, index) => otp[index] ?? "");
  const isReadyToVerify = otp.length === 6;

  React.useEffect(() => {
    if (!isReadyToVerify || loading) {
      if (!loading) lastSubmittedOtpRef.current = null;
      return;
    }

    if (lastSubmittedOtpRef.current === otp) return;
    lastSubmittedOtpRef.current = otp;
    formRef.current?.requestSubmit();
  }, [isReadyToVerify, loading, otp]);

  return (
    <Stack spacing={1.9} sx={{ p: 2.5 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between" }}>
        <IconButton size="small" onClick={onBack} sx={closeButtonSx(theme)}>
          <ArrowBackIcon fontSize="small" />
        </IconButton>
        <Box sx={{ width: "2.25rem", height: "2.25rem" }} />
      </Box>

      <Box sx={{ textAlign: "center", px: 1 }}>
        <Box
          sx={{
            width: "4.25rem",
            height: "4.25rem",
            borderRadius: "50%",
            mx: "auto",
            mb: 1.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            bgcolor: isDark ? "rgba(39,71,132,0.22)" : "rgba(113,118,181,0.10)",
            border: `1px solid ${
              isDark ? "rgba(77,117,196,0.12)" : "rgba(143,149,214,0.18)"
            }`,
          }}
        >
          <MailRoundedIcon
            sx={{
              fontSize: "1.75rem",
              color: isDark
                ? "rgba(255,255,255,0.8)"
                : "rgba(101,106,154,0.92)",
            }}
          />
        </Box>
        <Typography
          variant="h6"
          fontWeight={500}
          sx={{
            fontSize: { xs: "1rem", sm: "1.1rem" },
            lineHeight: 1.2,
            whiteSpace: "nowrap",
            letterSpacing: "-0.01em",
          }}
        >
          Enter confirmation code
        </Typography>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mt: 0.5,
            maxWidth: "17.5rem",
            mx: "auto",
            fontSize: "0.86rem",
            lineHeight: 1.5,
          }}
        >
          Please check <strong>{email}</strong> for an email from privy.io and
          enter your code below.
        </Typography>
      </Box>

      {error ? (
        <Alert severity="error" sx={{ borderRadius: 2.5 }}>
          {error}
        </Alert>
      ) : null}

      <Box component="form" ref={formRef} onSubmit={onSubmit}>
        <Stack spacing={1.9}>
          <Box
            onClick={() => inputRef.current?.focus()}
            sx={{
              position: "relative",
              display: "flex",
              justifyContent: "center",
              gap: 0.8,
              cursor: loading ? "default" : "text",
            }}
          >
            <Box
              component="input"
              ref={inputRef}
              value={otp}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                if (e.key === "Enter" && otp.length === 6 && !loading) {
                  void onSubmit(e as unknown as React.FormEvent);
                }
              }}
              autoFocus
              disabled={loading}
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="Enter 6-digit confirmation code"
              sx={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                opacity: 0,
                cursor: "inherit",
              }}
            />
            {digits.map((digit, index) => {
              const isActive = index === Math.min(otp.length, 5);
              return (
                <Box
                  key={index}
                  sx={{
                    width: { xs: "2.375rem", sm: "2.875rem" },
                    height: { xs: "3.5rem", sm: "4rem" },
                    borderRadius: 2.1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: { xs: "1.2rem", sm: "1.4rem" },
                    fontWeight: 400,
                    color: "text.primary",
                    bgcolor: isDark
                      ? "rgba(255,255,255,0.02)"
                      : "rgba(255,255,255,0.78)",
                    border: `1px solid ${
                      digit
                        ? isDark
                          ? "rgba(92,127,205,0.4)"
                          : "rgba(191,197,236,0.9)"
                        : isActive
                          ? isDark
                            ? "rgba(255,255,255,0.85)"
                            : "rgba(173,179,211,0.95)"
                          : isDark
                            ? "rgba(60,90,156,0.35)"
                            : "rgba(220,223,243,0.95)"
                    }`,
                    boxShadow:
                      isActive && !digit
                        ? `inset 0 0 0 1px ${
                            isDark
                              ? "rgba(255,255,255,0.65)"
                              : "rgba(169,175,209,0.55)"
                          }`
                        : "none",
                  }}
                >
                  {digit}
                </Box>
              );
            })}
          </Box>
          <Button
            type="submit"
            variant="contained"
            fullWidth
            disabled={loading || !isReadyToVerify}
            sx={{
              fontWeight: 700,
              borderRadius: 2.2,
              py: 1.12,
              ...(isReadyToVerify && !loading
                ? {
                    bgcolor: theme.palette.primary.main,
                    color: theme.palette.primary.contrastText,
                    boxShadow: isDark
                      ? "0 10px 30px rgba(196,30,58,0.28)"
                      : "0 10px 24px rgba(196,30,58,0.18)",
                    "&:hover": {
                      bgcolor: theme.palette.primary.dark,
                    },
                  }
                : isDark
                  ? {
                      bgcolor: "rgba(255,255,255,0.12)",
                      color: "rgba(255,255,255,0.32)",
                    }
                  : {
                      bgcolor: "rgba(16,18,26,0.12)",
                      color: "rgba(16,18,26,0.28)",
                    }),
            }}
          >
            {loading ? (
              <CircularProgress size={20} color="inherit" />
            ) : (
              "Verify"
            )}
          </Button>
        </Stack>
      </Box>

      <Box
        sx={{
          textAlign: "center",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 0.5,
          mt: 0.25,
        }}
      >
        <Typography
          variant="body2"
          sx={{ color: "text.secondary", fontSize: "0.8rem" }}
        >
          Didn{"'"}t get an email?
        </Typography>
        <Button
          variant="text"
          size="small"
          onClick={onResend}
          disabled={loading}
          sx={{
            color: "primary.main",
            p: 0,
            minWidth: 0,
            textTransform: "none",
            fontSize: "0.8rem",
          }}
        >
          Resend code
        </Button>
      </Box>

      <Box sx={{ textAlign: "center", color: "text.secondary", mt: 0.25 }}>
        <Typography
          variant="caption"
          sx={{ fontWeight: 500, letterSpacing: 0.15, fontSize: "0.72rem" }}
        >
          Protected by{" "}
          <Box component="span" sx={{ fontWeight: 700 }}>
            Privy
          </Box>
        </Typography>
      </Box>
    </Stack>
  );
}

function AuthButton({
  children,
  onClick,
  disabled,
  loading,
  startIcon,
  helper,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled: boolean;
  loading: boolean;
  startIcon?: React.ReactNode;
  helper?: React.ReactNode;
}) {
  return (
    <Button
      fullWidth
      onClick={onClick}
      disabled={disabled}
      sx={(theme) => {
        const isDark = theme.palette.mode === "dark";
        return {
          justifyContent: "flex-start",
          textAlign: "left",
          bgcolor: isDark
            ? "rgba(255,255,255,0.05)"
            : alpha(theme.palette.common.black, 0.03),
          color: theme.palette.text.primary,
          borderRadius: 2.5,
          py: helper ? 1 : 1.2,
          px: 2,
          border: `1px solid ${
            isDark
              ? "rgba(255,255,255,0.06)"
              : alpha(theme.palette.common.black, 0.1)
          }`,
          boxShadow: `inset 0 0 0 1px ${
            isDark
              ? "rgba(255,255,255,0.08)"
              : alpha(theme.palette.common.black, 0.08)
          }`,
          fontWeight: 500,
          textTransform: "none",
          fontSize: "0.95rem",
          minHeight: helper ? "4.25rem" : "3.5rem",
          "&:hover": {
            bgcolor: isDark
              ? "rgba(255,255,255,0.09)"
              : alpha(theme.palette.common.black, 0.06),
            borderColor: isDark
              ? "rgba(255,255,255,0.12)"
              : alpha(theme.palette.common.black, 0.16),
          },
          "&.Mui-disabled": {
            color: isDark
              ? "rgba(255,255,255,0.3)"
              : alpha(theme.palette.text.primary, 0.35),
            borderColor: isDark
              ? "rgba(255,255,255,0.04)"
              : alpha(theme.palette.common.black, 0.07),
          },
        };
      }}
    >
      <Box
        sx={{
          minWidth: "2.125rem",
          mr: 1.5,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {loading ? <CircularProgress size={18} color="inherit" /> : startIcon}
      </Box>
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "stretch",
          textAlign: "left",
        }}
      >
        <Box component="span" sx={{ textAlign: "left" }}>
          {children}
        </Box>
        {helper ? (
          <Typography
            component="span"
            variant="caption"
            sx={{
              color: "text.secondary",
              lineHeight: 1.3,
              mt: 0.15,
              textAlign: "left",
              display: "block",
            }}
          >
            {helper}
          </Typography>
        ) : null}
      </Box>
    </Button>
  );
}
