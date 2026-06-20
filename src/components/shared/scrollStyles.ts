// Centralized scroll styles for scanner-related components
// Exported as a plain object to keep the component files lightweight
export const transparentScrollbars = {
  overflow: "auto",
  scrollbarWidth: "none",
  msOverflowStyle: "none",

  "&::-webkit-scrollbar": { display: "none", width: 0, height: 0 },
  "&::-webkit-scrollbar-thumb": { backgroundColor: "transparent" },
  "&::-webkit-scrollbar-corner": { background: "transparent" },
} as const;

export default transparentScrollbars;
