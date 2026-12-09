import { parseAvailabilityDate } from "./availability-date.ts";

export type AvailabilityValue = "green" | "yellow" | "red";

type WorkerPlacementProfile = {
  name: string;
  primaryTrade: string;
  workArea: string;
  preferredWork: string;
  preferredShifts: string;
};

export function agencyPlacementDetails(profile: WorkerPlacementProfile) {
  const primaryTrade = profile.primaryTrade.trim();
  return {
    displayName: profile.name.trim(),
    primaryTrade,
    location: profile.workArea.trim(),
    targetRoles: primaryTrade ? [primaryTrade] : [],
    preferredWork: profile.preferredWork.trim(),
    preferredShifts: profile.preferredShifts.trim(),
  };
}

export function availabilityForAgency(status: AvailabilityValue | null, date: string) {
  if (status === "green") return { status: "available", availableFrom: null } as const;
  if (status === "red") return { status: "busy", availableFrom: null } as const;
  const availableFrom = status === "yellow" ? parseAvailabilityDate(date) : null;
  return availableFrom ? { status: "ready_on_date", availableFrom } as const : null;
}
