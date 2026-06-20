"use client";

import CloseIcon from "@mui/icons-material/Close";
import { Box, IconButton, Modal, Typography } from "@mui/material";
import { useTranslations } from "next-intl";
import type * as React from "react";

export default function ModalShell({
  open,
  onClose,
  title,
  hideTitle = false,
  hideCloseButton = false,
  canClose = true,
  leftSlot,
  maxWidth = "40rem",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  hideTitle?: boolean;
  hideCloseButton?: boolean;
  canClose?: boolean;
  leftSlot?: React.ReactNode;
  maxWidth?: number | string;
  children: React.ReactNode;
}) {
  const t = useTranslations("Common");
  const showHeader = !hideTitle || !hideCloseButton || Boolean(leftSlot);
  return (
    <Modal
      open={open}
      onClose={canClose ? onClose : undefined}
      disableEscapeKeyDown={!canClose}
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        px: 2,
      }}
    >
      {/* Card */}
      <Box
        sx={(theme) => ({
          position: "relative",
          width: { xs: "92%", md: maxWidth },
          bgcolor: theme.palette.background.paper,
          borderRadius: 1.5,
          border: "1px solid",
          borderColor: theme.palette.divider,
          boxShadow: theme.shadows[6],
          p: { xs: 3, md: 4 },
          outline: "none",
        })}
      >
        {showHeader ? (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent:
                hideTitle && !leftSlot ? "flex-end" : "space-between",
            }}
          >
            {hideTitle && !leftSlot ? null : (
              <Box
                sx={{
                  minWidth: "2.5rem",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                {leftSlot ?? null}
              </Box>
            )}

            {!hideTitle ? (
              <Typography
                variant="h6"
                sx={{ fontWeight: 800, textAlign: "center" }}
              >
                {title}
              </Typography>
            ) : null}

            {hideCloseButton ? null : (
              <Box
                sx={{
                  minWidth: "2.5rem",
                  display: "flex",
                  justifyContent: "flex-end",
                }}
              >
                <IconButton
                  onClick={canClose ? onClose : undefined}
                  size="small"
                  aria-label={t("close")}
                  disabled={!canClose}
                >
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Box>
            )}
          </Box>
        ) : null}

        <Box sx={{ mt: showHeader ? (hideTitle ? 1.1 : 2) : 0 }}>
          {children}
        </Box>
      </Box>
    </Modal>
  );
}
