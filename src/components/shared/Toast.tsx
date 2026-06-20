"use client";

import { Alert, AlertTitle, CircularProgress, Snackbar } from "@mui/material";
import type React from "react";
import { createContext, useCallback, useContext, useState } from "react";

type ToastType = "success" | "error" | "warning" | "info";

interface ToastOptions {
  type: ToastType;
  title?: string;
  message: string;
  duration?: number;
}

interface ToastContextType {
  showToast: (options: ToastOptions) => void;
  showSuccess: (message: string, title?: string, duration?: number) => void;
  showError: (message: string, title?: string) => void;
  showWarning: (message: string, title?: string) => void;
  showInfo: (message: string, title?: string) => void;
  showLoading: (message: string) => void;
  hideLoading: () => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [toastKey, setToastKey] = useState(0);
  const [toastOptions, setToastOptions] = useState<ToastOptions>({
    type: "info",
    message: "",
    duration: 6000,
  });
  const [loadingMessage, setLoadingMessage] = useState<string | null>(null);

  const showToast = useCallback((options: ToastOptions) => {
    setToastOptions({
      duration: 6000,
      ...options,
    });
    // Remount the Snackbar for consecutive messages so the enter animation
    // replays instead of only swapping the Alert content in place.
    setToastKey((key) => key + 1);
    setOpen(true);
  }, []);

  const showSuccess = useCallback(
    (message: string, title?: string, duration?: number) => {
      showToast({ type: "success", message, title, duration });
    },
    [showToast],
  );

  const showError = useCallback(
    (message: string, title?: string) => {
      showToast({ type: "error", message, title });
    },
    [showToast],
  );

  const showWarning = useCallback(
    (message: string, title?: string) => {
      showToast({ type: "warning", message, title });
    },
    [showToast],
  );

  const showInfo = useCallback(
    (message: string, title?: string) => {
      showToast({ type: "info", message, title });
    },
    [showToast],
  );

  const showLoading = useCallback((message: string) => {
    setLoadingMessage(message);
  }, []);

  const hideLoading = useCallback(() => {
    setLoadingMessage(null);
  }, []);

  const handleClose = (
    _event?: React.SyntheticEvent | Event,
    reason?: string,
  ) => {
    if (reason === "clickaway") {
      return;
    }
    setOpen(false);
  };
  const useBlueToast =
    toastOptions.type === "success" || toastOptions.type === "info";

  return (
    <ToastContext.Provider
      value={{
        showToast,
        showSuccess,
        showError,
        showWarning,
        showInfo,
        showLoading,
        hideLoading,
        hideToast: () => setOpen(false),
      }}
    >
      {children}
      {loadingMessage && (
        <Snackbar
          open
          autoHideDuration={null}
          anchorOrigin={{ vertical: "top", horizontal: "right" }}
          sx={{ mt: 6, zIndex: 20003 }}
        >
          <Alert
            severity="info"
            icon={
              <CircularProgress
                size={16}
                thickness={5}
                sx={{ color: "#c41e3a" }}
              />
            }
            variant="standard"
            sx={(theme) => ({
              width: "100%",
              minWidth: "16.25rem",
              maxWidth: "26.25rem",
              bgcolor:
                theme.palette.mode === "dark"
                  ? "rgba(15,23,42,0.96)"
                  : "#111827",
              color: "#F9FAFB",
              borderRadius: 999,
              px: 2.2,
              py: 1,
              display: "flex",
              alignItems: "center",
              "& .MuiAlert-icon": {
                mr: 1.5,
              },
            })}
          >
            <span
              style={{
                fontWeight: 700,
                fontSize: "var(--app-table-header-font-size)",
              }}
            >
              {loadingMessage}
            </span>
          </Alert>
        </Snackbar>
      )}
      <Snackbar
        key={toastKey}
        open={open}
        autoHideDuration={toastOptions.duration}
        onClose={handleClose}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        sx={{
          "&&": {
            top: "8px",
            right: "8px",
            bottom: "auto",
            left: "auto",
            transform: "none",
          },
          zIndex: 20002,
        }}
      >
        <Alert
          onClose={handleClose}
          severity={toastOptions.type}
          variant="filled"
          sx={(theme) => ({
            width: "100%",
            minWidth: "18.75rem",
            maxWidth: "31.25rem",
            alignItems: "center",
            "& .MuiAlert-icon": {
              alignSelf: "center",
              py: 0,
            },
            "& .MuiAlert-message": {
              alignSelf: "center",
              py: 0,
            },
            "& .MuiAlert-action": {
              alignSelf: "center",
              py: 0,
            },
            ...(useBlueToast
              ? {
                  bgcolor: theme.palette.info.main,
                  color: "#fff",
                  "& .MuiAlert-icon": {
                    color: "#fff",
                  },
                  "& .MuiAlert-action": {
                    color: "#fff",
                  },
                  "& .MuiIconButton-root": {
                    color: "#fff",
                  },
                }
              : {}),
          })}
        >
          {toastOptions.title && (
            <AlertTitle sx={{ color: "inherit", fontWeight: 600 }}>
              {toastOptions.title}
            </AlertTitle>
          )}
          {toastOptions.message}
        </Alert>
      </Snackbar>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (context === undefined) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}
