import React from "react";

export default function LocateButton({ onClick }) {
    return (
        <button type="button" className="map-button locate-button" aria-label="Centre on my location" onClick={onClick}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="6.5" />
                <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
                <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
            </svg>
        </button>
    );
}
