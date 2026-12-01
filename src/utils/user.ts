import type { LocationPreference, UserProfile } from "../types";
import { defaultUser, locations } from "./mockData";
import { clampRadius } from "./location";

export function userInitials(user: UserProfile) {
  return `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();
}

export function userFullName(user: UserProfile) {
  return `${user.firstName} ${user.lastName}`.trim();
}

export function loadStoredUser() {
  try {
    const stored = window.localStorage.getItem("bidzaar-user");
    return stored ? (JSON.parse(stored) as UserProfile) : defaultUser;
  } catch {
    return defaultUser;
  }
}

export function loadStoredLocation(): LocationPreference {
  try {
    const stored = window.localStorage.getItem("bidzaar-location");
    if (!stored) return locations[0];
    const parsed = JSON.parse(stored) as LocationPreference;
    // Older versions allowed 100 km; the slider now goes from 5 to 50 km
    return { ...parsed, radius: clampRadius(parsed.radius) };
  } catch {
    return locations[0];
  }
}
