"use client";

import * as React from "react";

type FeatureFlagsValue = {
  inviteGateAppEntryEnabled: boolean;
  inviteGateArbitrageEnabled: boolean;
};

const FeatureFlagsContext = React.createContext<FeatureFlagsValue>({
  inviteGateAppEntryEnabled: false,
  inviteGateArbitrageEnabled: false,
});

export default function FeatureFlagsProvider({
  children,
  value,
}: {
  children: React.ReactNode;
  value: FeatureFlagsValue;
}) {
  return (
    <FeatureFlagsContext.Provider value={value}>
      {children}
    </FeatureFlagsContext.Provider>
  );
}

export function useFeatureFlags() {
  return React.useContext(FeatureFlagsContext);
}
