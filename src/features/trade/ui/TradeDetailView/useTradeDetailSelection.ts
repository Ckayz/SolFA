"use client";

import { useMemo, useState } from "react";
import { useTradeEventModel } from "@/features/trade/data";
import {
  getFallbackProvider,
  getMarketByKey,
  getOptionByKey,
  getVisibleTradeProviders,
  type TradeMode,
  type TradeProvider,
  type TradeSelectionSide,
  type TradeSurface,
} from "@/features/trade/model";
import { getCompareOrderbookProviders } from "../../model/compareProviders";
import { resolveTradeChartIds } from "../tradeChartSources";
import { DEFAULT_DETAIL_TIMEFRAME, type Timeframe } from "./constants";

type UseTradeDetailSelectionParams = {
  mode: TradeMode;
  provider?: TradeProvider;
  eventKey: string;
  surface: TradeSurface;
  initialLookupKey?: string | null;
  initialSide?: TradeSelectionSide;
};

export function useTradeDetailSelection({
  mode,
  provider,
  eventKey,
  surface,
  initialLookupKey,
  initialSide,
}: UseTradeDetailSelectionParams) {
  const [timeframe, setTimeframe] = useState<Timeframe>(
    DEFAULT_DETAIL_TIMEFRAME,
  );
  const [selectedSide, setSelectedSide] = useState<TradeSelectionSide>(
    initialSide ?? "YES",
  );
  const [selectedProvider, setSelectedProvider] = useState<TradeProvider>(
    provider ?? "polymarket",
  );
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const model = useTradeEventModel({
    mode,
    provider,
    eventKey,
    surface,
    initialLookupKey,
  });
  const eventModel = model.eventModel;

  const selectedMarket = useMemo(
    () => getMarketByKey(eventModel, model.selectedMarketKey),
    [eventModel, model.selectedMarketKey],
  );
  const selectedOption = useMemo(
    () => getOptionByKey(selectedMarket, model.selectedOptionKey),
    [selectedMarket, model.selectedOptionKey],
  );

  const visibleProviders = useMemo(
    () =>
      getVisibleTradeProviders({
        mode,
        routeProvider: provider ?? null,
        market: selectedMarket,
      }),
    [mode, provider, selectedMarket],
  );

  const effectiveProvider = useMemo(() => {
    if (mode === "single" && provider) return provider;
    const fallback = getFallbackProvider({
      visibleProviders,
      preferred: selectedProvider,
    });
    return fallback ?? selectedProvider;
  }, [mode, provider, selectedProvider, visibleProviders]);

  const compareOrderbookProviders = useMemo(() => {
    if (mode !== "compare") return [] as TradeProvider[];
    return getCompareOrderbookProviders(visibleProviders);
  }, [mode, visibleProviders]);

  const effectiveSide = selectedSide;
  const tradePanelSelectionKey = `${selectedMarket?.marketKey ?? "none"}:${selectedOption?.optionKey ?? "none"}:${effectiveProvider}:${effectiveSide}`;

  const limitlessSlug = useMemo(() => {
    const direct = selectedOption?.providerIds.limitless?.marketId ?? null;
    if (direct) return direct;

    const marketKey = String(selectedMarket?.marketKey ?? "");
    const marker = ":limitless-";
    const idx = marketKey.indexOf(marker);
    if (idx >= 0) {
      const slug = marketKey.slice(idx + 1).replace(/^limitless-/, "");
      return slug || null;
    }
    return null;
  }, [selectedMarket?.marketKey, selectedOption]);

  const chartIds = useMemo(() => {
    const ids = resolveTradeChartIds({
      market: selectedMarket,
      option: selectedOption,
      mode,
      routeProvider: provider,
      fallbackLimitlessMarketId: limitlessSlug,
      myriadMarketSlug: null,
    });

    return {
      poly: ids.poly,
      kalshi: ids.kalshi,
      gemini: ids.gemini,
      opinion: ids.opinion,
      predictfun: ids.predictfun,
      limitless: ids.limitless,
      hydromancer: ids.hydromancer,
    };
  }, [limitlessSlug, mode, provider, selectedMarket, selectedOption]);

  const selectedChange1h =
    selectedOption?.changes.polymarket?.change1h ??
    selectedOption?.changes.kalshi?.change1h ??
    selectedOption?.changes.opinion?.change1h ??
    selectedOption?.changes.limitless?.change1h ??
    null;
  const selectedChange24h =
    selectedOption?.changes.polymarket?.change24h ??
    selectedOption?.changes.kalshi?.change24h ??
    selectedOption?.changes.gemini?.change24h ??
    selectedOption?.changes.opinion?.change24h ??
    selectedOption?.changes.predictfun?.change24h ??
    selectedOption?.changes.limitless?.change24h ??
    null;
  const selectedChange7d =
    selectedOption?.changes.polymarket?.change7d ??
    selectedOption?.changes.kalshi?.change7d ??
    selectedOption?.changes.gemini?.change7d ??
    selectedOption?.changes.opinion?.change7d ??
    selectedOption?.changes.predictfun?.change7d ??
    selectedOption?.changes.limitless?.change7d ??
    null;
  const selectedChange30d =
    selectedOption?.changes.polymarket?.change30d ??
    selectedOption?.changes.kalshi?.change30d ??
    selectedOption?.changes.gemini?.change30d ??
    selectedOption?.changes.opinion?.change30d ??
    selectedOption?.changes.predictfun?.change30d ??
    selectedOption?.changes.limitless?.change30d ??
    null;

  const hasPoly = !!chartIds.poly;
  const hasKalshi = !!chartIds.kalshi;
  const hasGemini = !!chartIds.gemini;
  const hasOpinion = !!chartIds.opinion;
  const hasPredictfun = !!chartIds.predictfun;
  const hasLimitless = !!chartIds.limitless;
  const hasHydromancer = visibleProviders.includes("hydromancer");

  // Show badge for single-provider markets (e.g. predict.fun) as well as multi-provider
  const showLegend =
    [
      hasPoly,
      hasKalshi,
      hasGemini,
      hasOpinion,
      hasPredictfun,
      hasLimitless,
      hasHydromancer,
    ].filter(Boolean).length >= 1;

  const handleQuickTrade = (
    marketKey: string,
    optionKey: string,
    side: TradeSelectionSide,
  ) => {
    model.setSelectedMarketKey(marketKey);
    model.setSelectedOptionKey(optionKey);
    setSelectedSide(side);
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 767px)").matches
    ) {
      setMobileSheetOpen(true);
    }
  };

  const handleSelectMarket = (marketKey: string) => {
    model.setSelectedMarketKey(marketKey);
    if (model.selectedMarketKey === marketKey) return;
    const market = eventModel?.markets.find(
      (entry) => entry.marketKey === marketKey,
    );
    model.setSelectedOptionKey(market?.options[0]?.optionKey ?? null);
  };

  const handleSelectOutcome = (
    marketKey: string,
    optionKey: string,
    side: TradeSelectionSide,
  ) => {
    model.setSelectedMarketKey(marketKey);
    model.setSelectedOptionKey(optionKey);
    setSelectedSide(side);
  };

  const handleProviderChange = (nextProvider: TradeProvider) => {
    if (mode === "single" && provider) return;
    setSelectedProvider(nextProvider);
  };

  return {
    model,
    eventModel,
    mode,
    provider,
    eventKey,
    surface,
    timeframe,
    setTimeframe,
    selectedSide,
    setSelectedSide,
    selectedProvider,
    setSelectedProvider,
    mobileSheetOpen,
    setMobileSheetOpen,
    selectedMarket,
    selectedOption,
    visibleProviders,
    effectiveProvider,
    compareOrderbookProviders,
    effectiveSide,
    tradePanelSelectionKey,
    chartIds,
    selectedChange1h,
    selectedChange24h,
    selectedChange7d,
    selectedChange30d,
    hasPoly,
    hasKalshi,
    hasGemini,
    hasOpinion,
    hasPredictfun,
    hasLimitless,
    hasHydromancer,
    showLegend,
    handleQuickTrade,
    handleSelectMarket,
    handleSelectOutcome,
    handleProviderChange,
  };
}
