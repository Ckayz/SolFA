"use client";

import { Box } from "@mui/material";
import type { ReactNode } from "react";

import Header from "./Header";

/**
 * App shell: fixed Header + a centered max-width content container. WorldCupView
 * (root `<Box sx={{ py: 2 }}>`) assumes this outer container supplies the
 * horizontal padding + max-width; without it the page rendered edge-to-edge.
 */
export default function MainLayout({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Header />
      <Box
        component="main"
        sx={{
          // clear the fixed header
          pt: "calc(var(--app-header-toolbar-height) + 0.75rem)",
        }}
      >
        <Box
          sx={{
            maxWidth: "var(--app-page-max-width)",
            mx: "auto",
            px: { xs: 1.5, md: 3 },
            pb: 4,
          }}
        >
          {children}
        </Box>
      </Box>
    </Box>
  );
}
