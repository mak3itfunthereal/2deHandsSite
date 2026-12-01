import { useId, useState } from "react";
import type { LocationPreference } from "../types";
import { cityAt, searchDutchPlace } from "../api/location";
import { distanceBetween, locations } from "../utils/marketplace";
import { RADIUS_MAX, RADIUS_MIN, RADIUS_STEP } from "../utils/location";
import { Icon } from "./Icon";

/**
 * Pick where you are and how far you want to look (work item 517).
 * - Type a Dutch city or postcode, or use your current location
 * - Distance slider from 5 to 50 km
 * Used in the header location menu and in the search filters.
 */
export function LocationControls({
  location,
  onChange,
  onDone,
}: {
  location: LocationPreference;
  onChange: (location: LocationPreference) => void;
  onDone?: () => void;
}) {
  const id = useId();
  const [query, setQuery] = useState(
    location.postcode === "GPS" ? location.city : `${location.postcode} ${location.city}`.trim(),
  );
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");

  const findLocation = async () => {
    if (query.trim().length < 2) {
      setError("Enter at least two characters.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const place = await searchDutchPlace(query);
      if (!place) {
        setError("No Dutch city or postcode found.");
        return;
      }
      onChange({ ...place, radius: location.radius });
      setQuery(`${place.postcode ? `${place.postcode} ` : ""}${place.city}`);
      onDone?.();
    } catch {
      setError("Could not find the location. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const useCurrentLocation = () => {
    setError("");
    if (!navigator.geolocation) {
      setError("Your browser does not support location services.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const lat = coords.latitude;
        const lon = coords.longitude;
        // Ask PDOK for the real town name; if that fails, use the nearest known city
        let city: string | null = null;
        try {
          city = await cityAt(lat, lon);
        } catch {
          city = null;
        }
        if (!city) {
          city = locations.reduce((best, candidate) =>
            distanceBetween({ lat, lon }, candidate) < distanceBetween({ lat, lon }, best)
              ? candidate
              : best,
          ).city;
        }
        onChange({ city, postcode: "GPS", radius: location.radius, lat, lon });
        setQuery(`Current location · ${city}`);
        setLocating(false);
        onDone?.();
      },
      (geolocationError) => {
        setLocating(false);
        setError(
          geolocationError.code === geolocationError.PERMISSION_DENIED
            ? "Location access was denied. Allow location access in your browser."
            : "Your current location could not be determined.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 120000 },
    );
  };

  return (
    <div className="location-controls">
      <div className="location-field">
        <label htmlFor={`${id}-place`}>City or postcode</label>
        <form
          className="location-search-field"
          onSubmit={(event) => {
            event.preventDefault();
            void findLocation();
          }}
        >
          <Icon name="search" size={18} />
          <input
            id={`${id}-place`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="e.g. Utrecht or 3511"
            autoComplete="postal-code"
            aria-describedby={error ? `${id}-error` : undefined}
          />
          <button type="submit" disabled={loading}>
            {loading ? "Searching…" : "Search"}
          </button>
        </form>
        {error && (
          <small className="location-error" id={`${id}-error`} role="alert">
            {error}
          </small>
        )}
      </div>

      <button
        type="button"
        className="current-location-button"
        onClick={useCurrentLocation}
        disabled={locating}
      >
        <Icon name="pin" size={18} />
        {locating ? "Finding current location…" : "Use my current location"}
      </button>

      <div className="location-field">
        <div className="radius-label">
          <label htmlFor={`${id}-radius`}>Maximum distance</label>
          <output htmlFor={`${id}-radius`}>{location.radius} km</output>
        </div>
        <input
          id={`${id}-radius`}
          className="radius-slider"
          type="range"
          min={RADIUS_MIN}
          max={RADIUS_MAX}
          step={RADIUS_STEP}
          value={location.radius}
          aria-valuetext={`${location.radius} kilometres`}
          onChange={(event) => onChange({ ...location, radius: Number(event.target.value) })}
          style={{
            // Fills the track up to the thumb (see .radius-slider in header.css)
            ["--fill" as string]: `${((location.radius - RADIUS_MIN) / (RADIUS_MAX - RADIUS_MIN)) * 100}%`,
          }}
        />
        <div className="range-label" aria-hidden="true">
          <span>{RADIUS_MIN} km</span>
          <span>{RADIUS_MAX} km</span>
        </div>
      </div>

      <div className="radius-preview">
        <span>
          <Icon name="pin" size={18} />
        </span>
        <div>
          <b>{location.city}</b>
          <small>Only listings within {location.radius} km are shown</small>
        </div>
      </div>
    </div>
  );
}
