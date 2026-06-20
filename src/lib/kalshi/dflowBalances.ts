export const SOLANA_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export type DflowMintBalance = {
  mint: string;
  uiAmount: number;
  amountRaw: string;
  decimals: number;
  program: "token" | "token2022";
};

export type DflowBalanceResponse = {
  byMint: DflowMintBalance[];
  usdcBalance: number;
  solBalance: number;
};
