"use strict";

/* ================================================
   Salah Time - Marine Edition
   Version 1.1
================================================ */

const APP = {

    calculationMethod: "AUTO",

    asrMethod: "HANAFI",

    language: "en",

    timeFormat: 24,

    autoLocation: true,
   
   shipUtcOffset: 0,

    shipMode: false,

    prayerAdjustment: {

        fajr: 0,

        dhuhr: 0,

        asr: 0,

        maghrib: 0,

        isha: 0

    }

};

const STATE = {

    latitude: null,

    longitude: null,

    country: "",

    city: "",

    timezone: "",

    prayerTimes: null,

    nextPrayer: null,

    // GPS request management
    gpsRequestInProgress: false,

    // GPS success status
    gpsLastSuccess: false,

    // Current GPS status message
    gpsStatusMessage: "",

    // Last GPS error
    gpsLastError: null

};
const ui = {

    location:
        document.getElementById("location"),

    position:
        document.getElementById("position"),

    localTime:
        document.getElementById("localTime"),

    timeZone:
        document.getElementById("timeZone"),

    todayDate:
        document.getElementById("todayDate"),

    nextPrayer:
        document.getElementById("nextPrayerName"),

    countdown:
        document.getElementById("countdown"),

    fajr:
        document.getElementById("fajr"),

    sunrise:
        document.getElementById("sunrise"),

    dhuhr:
        document.getElementById("dhuhr"),

    asr:
        document.getElementById("asr"),

    sunset:
        document.getElementById("sunset"),

    maghrib:
        document.getElementById("maghrib"),

    isha:
        document.getElementById("isha"),

    sunriseProhibited:
        document.getElementById("sunriseProhibited"),

    zawalProhibited:
        document.getElementById("zawalProhibited"),

    sunsetProhibited:
        document.getElementById("sunsetProhibited"),

    hijri:
        document.getElementById("hijriDate"),

    calculation:
        document.getElementById("calculationMethod"),

    asrMethod:
        document.getElementById("asrMethod")

};
window.addEventListener("load", () => {

    initializeApp();

});



/* ================================================
   Initialize App - Saved Country Support Version 2.1
================================================ */

async function initializeApp() {

    if (typeof adhan === "undefined") {
        alert("Adhan.js failed to load.");
        return;
    }

    loadSettings();

    updateTodayDate();
    updateShipTime();

    setInterval(updateShipTime, 1000);

    if (ui.asrMethod) {
        ui.asrMethod.textContent = APP.asrMethod;
    }

    /*
     * Restore Last Known Location
     */

    const hasLastLocation =
        loadLastKnownLocation();

    /*
     * Restore country information if missing.
     * This does not request GPS permission.
     */

    if (
        hasLastLocation &&
        APP.calculationMethod === "AUTO" &&
        !STATE.country
    ) {

        await reverseGeocode();

    }

    if (hasLastLocation) {

        updateLocationInfo();
        updateGPSStatus();

        calculatePrayerTimes();
        updateHijriDate();
        startCountdown();

    }

    /*
     * Auto Location OFF
     */

    if (!APP.autoLocation) {

        if (!hasLastLocation) {

            if (ui.location) {
                ui.location.textContent =
                    "Location unavailable";
            }

            if (ui.position) {
                ui.position.textContent = "--";
            }

        }

        updateGPSStatus();
        updateLastLocationStatus();

        return;
    }

    /*
     * Auto Location ON
     */

    try {

        await getCurrentLocation();

        updateLocationInfo();
        calculatePrayerTimes();
        updateHijriDate();
        startCountdown();

        updateLastLocationStatus();

    }

    catch (err) {

        console.error(
            "Location initialization error:",
            err
        );

        if (hasLastLocation) {

            updateLocationInfo();
            calculatePrayerTimes();
            updateHijriDate();
            startCountdown();

        } else {

            if (ui.location) {
                ui.location.textContent =
                    "Location unavailable";
            }

            if (ui.position) {
                ui.position.textContent = "--";
            }

        }

        updateGPSStatus();
        updateLastLocationStatus();

    }

}

/* ================================================
   Settings
================================================ */

function loadSettings() {

    const saved =
        localStorage.getItem("salahTimeSettings");

    if (!saved) return;

    try {

        Object.assign(APP, JSON.parse(saved));

    }

    catch (err) {

        console.error(err);

    }

}

function saveSettings() {

    localStorage.setItem(

        "salahTimeSettings",

        JSON.stringify(APP)

    );

}

/* ================================================
   GPS Location - Version 2.1
================================================ */

async function getCurrentLocation() {

    const statusElement =
        document.getElementById("lastLocationStatus");

    function showStatus(message) {
        STATE.gpsStatusMessage = message;

        if (statusElement) {
            statusElement.textContent = message;
        }
    }

    // Prevent simultaneous GPS requests
    if (STATE.gpsRequestInProgress) {
        throw new Error("GPS request already in progress");
    }

    // Check browser support
    if (!navigator.geolocation) {
        const error = new Error(
            "Geolocation is not supported by this browser."
        );

        STATE.gpsLastSuccess = false;
        STATE.gpsLastError = error;

        showStatus("🔴 GPS is not supported by this browser.");

        updateGPSStatus();

        throw error;
    }

    STATE.gpsRequestInProgress = true;
    STATE.gpsLastSuccess = false;
    STATE.gpsLastError = null;

    showStatus("📡 Requesting GPS location...");

    updateGPSStatus();

    try {

        // Request fresh GPS coordinates
        const position = await new Promise(
            (resolve, reject) => {

                navigator.geolocation.getCurrentPosition(
                    resolve,
                    reject,
                    {
                        enableHighAccuracy: true,
                        timeout: 30000,
                        maximumAge: 0
                    }
                );

            }
        );

        const latitude =
            position.coords.latitude;

        const longitude =
            position.coords.longitude;

        // Validate received coordinates
        if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < -90 ||
            latitude > 90 ||
            longitude < -180 ||
            longitude > 180
        ) {
            throw new Error("Invalid GPS coordinates");
        }

        // Update application state
        STATE.latitude = latitude;
        STATE.longitude = longitude;

        // Resolve the timezone from the actual GPS coordinates.
        // tzlookup is provided by the locally cached offline database.
        if (typeof tzlookup === "function") {
            STATE.timezone = tzlookup(latitude, longitude);
        } else {
            STATE.timezone =
                Intl.DateTimeFormat()
                    .resolvedOptions()
                    .timeZone;

            console.warn(
                "Offline timezone database is not loaded; using device timezone."
            );
        }

        STATE.gpsLastSuccess = true;
        STATE.gpsLastError = null;

        // Save successful GPS position
        localStorage.setItem(
            "lastKnownLocation",
            JSON.stringify({
                latitude: latitude,
                longitude: longitude,
                timezone: STATE.timezone,
                savedAt: new Date().toISOString()
            })
        );

        // Update location display
        updateLocationInfo();

        showStatus("🟢 GPS position received successfully.");

        updateGPSStatus();

        // Resolve GPS independently of reverse geocoding
        reverseGeocode()
            .then(() => {
                updateLocationInfo();
                updateCalculationInfo();
            })
            .catch(error => {
                console.warn(
                    "Reverse geocoding failed:",
                    error
                );
            });

        return position;

    } catch (error) {

        STATE.gpsLastSuccess = false;
        STATE.gpsLastError = error;

        console.error(
            "GPS request failed:",
            error
        );

        if (error.code === 1) {

            showStatus("🔴 GPS permission denied.");

        } else if (error.code === 2) {

            showStatus("🔴 GPS position unavailable.");

        } else if (error.code === 3) {

            showStatus("🟡 GPS request timed out.");

        } else {

            showStatus(
                "🔴 GPS error: " +
                (error.message || "Unknown error")
            );

        }

        updateGPSStatus();

        throw error;

    } finally {

        STATE.gpsRequestInProgress = false;

        updateGPSStatus();
    }
}
/* ================================================
   Last Known Location
================================================ */


function loadLastKnownLocation() {

    const saved =
        localStorage.getItem("lastKnownLocation");

    if (!saved) {
        return false;
    }

    try {

        const location =
            JSON.parse(saved);

        if (
            typeof location.latitude !== "number" ||
            typeof location.longitude !== "number"
        ) {
            return false;
        }

        STATE.latitude =
            location.latitude;

        STATE.longitude =
            location.longitude;

        // Always resolve saved coordinates again with the offline
        // database. Older app versions may have saved the phone's
        // timezone here instead of the GPS location's timezone.
        STATE.timezone =
            typeof tzlookup === "function"
                ? tzlookup(location.latitude, location.longitude)
                : (
                    location.timezone ||
                    Intl.DateTimeFormat()
                        .resolvedOptions()
                        .timeZone
                );

        // Refresh the cached timezone for the next offline startup.
        location.timezone = STATE.timezone;
        localStorage.setItem(
            "lastKnownLocation",
            JSON.stringify(location)
        );

        // Restore previously saved location details
        STATE.city =
            location.city || "";

        STATE.country =
            location.country || "";

        return true;

    }

    catch (error) {

        console.error(
            "Last known location error:",
            error
        );

        return false;

    }

}



/* ================================================
   Last Known Location Status
================================================ */

function getLastKnownLocationInfo() {

    const saved =
        localStorage.getItem("lastKnownLocation");

    if (!saved) {

        return null;

    }

    try {

        const location =
            JSON.parse(saved);

        if (!location.savedAt) {

            return null;

        }

        const savedTime =
            new Date(location.savedAt);

        if (isNaN(savedTime.getTime())) {

            return null;

        }

        const now =
            new Date();

        const diffMs =
            now.getTime() -
            savedTime.getTime();

        const diffMinutes =
            Math.floor(
                diffMs / 60000
            );

        return {

            savedAt: savedTime,

            minutesAgo: diffMinutes

        };

    }

    catch (error) {

        console.error(
            "Last location status error:",
            error
        );

        return null;

    }

}



/* ================================================
   GPS Status Display - Version 2.1
================================================ */

function updateLastLocationStatus() {
    const statusElement =
        document.getElementById("lastLocationStatus");

    if (!statusElement) return;

    // Do not overwrite the status while GPS is running.
    if (STATE.gpsRequestInProgress) {
        statusElement.textContent =
            STATE.gpsStatusMessage ||
            "📡 Requesting GPS location...";
        return;
    }

    // Preserve the most recent GPS error.
    if (STATE.gpsLastError) {
        statusElement.textContent =
            STATE.gpsStatusMessage ||
            "🔴 GPS request failed.";
        return;
    }

    const info = getLastKnownLocationInfo();

    if (!info) {
        statusElement.textContent =
            "GPS Update: No saved position.";
        return;
    }

    const minutes = info.minutesAgo;

    if (STATE.gpsLastSuccess) {
        statusElement.textContent =
            minutes < 1
                ? "🟢 GPS received: Just now"
                : `🟢 GPS received: ${minutes} min ago`;
        return;
    }

    if (minutes < 30) {
        statusElement.textContent =
            `🟡 Using saved position: ${minutes} min ago`;
    } else {
        const hours = Math.floor(minutes / 60);

        statusElement.textContent =
            hours < 1
                ? `🔴 GPS stale: ${minutes} min ago — saved position in use`
                : `🔴 GPS stale: ${hours} hr ago — saved position in use`;
    }
}




/* ================================================
   Reverse Geocode
================================================ */


async function reverseGeocode() {

    try {

        const url =
            `https://nominatim.openstreetmap.org/reverse` +
            `?format=jsonv2` +
            `&lat=${STATE.latitude}` +
            `&lon=${STATE.longitude}` +
            `&zoom=10` +
            `&addressdetails=1`;

        const response = await fetch(url, {
            headers: {
                "Accept": "application/json"
            }
        });

        if (!response.ok) {
            throw new Error(
                `Reverse geocoding failed: ${response.status}`
            );
        }

        const data = await response.json();

        const address = data.address || {};

        STATE.country =
            address.country || "";

        STATE.city =
            address.city ||
            address.town ||
            address.village ||
            address.municipality ||
            address.county ||
            address.state ||
            "";

        if (!STATE.city) {

            if (data.name) {
                STATE.city = data.name;
            }
            else if (data.display_name) {

                const firstPart =
                    data.display_name.split(",")[0].trim();

                if (firstPart) {
                    STATE.city = firstPart;
                }

            }

        }

        // Save country and city for future offline startup
        const saved =
            localStorage.getItem("lastKnownLocation");

        if (saved) {

            const location =
                JSON.parse(saved);

            location.city = STATE.city;
            location.country = STATE.country;

            localStorage.setItem(
                "lastKnownLocation",
                JSON.stringify(location)
            );

        }

    }

    catch (error) {

        console.error(
            "Reverse geocoding error:",
            error
        );

        // Keep previously saved country/city if lookup fails.

    }

}


/* ================================================
   Update Location
================================================ */

/* ================================================
   Update Location - GPS Aware Position Label
================================================ */

/* =========================================
   Update Location Information
   Version 1.6
========================================= */

function updateLocationInfo() {

    const positionLabel =
        document.getElementById("positionLabel");

    const hasPosition =
        Number.isFinite(STATE.latitude) &&
        Number.isFinite(STATE.longitude);

    const gpsAvailable =
        STATE.gpsLastSuccess === true;

    // Update position label
    if (positionLabel) {
        positionLabel.textContent = gpsAvailable
            ? "📍 Current Position"
            : "📍 Last Received Position";
    }

    // Display coordinates
    if (ui.position) {
        if (hasPosition) {
            ui.position.textContent =
                `${STATE.latitude.toFixed(4)}, ` +
                `${STATE.longitude.toFixed(4)}`;
        } else {
            ui.position.textContent =
                "Position unavailable";
        }
    }

    // Display nearest location
    if (ui.location) {
        if (STATE.city && STATE.country) {
            ui.location.textContent =
                `${STATE.city}, ${STATE.country}`;
        } else if (STATE.city) {
            ui.location.textContent = STATE.city;
        } else if (STATE.country) {
            ui.location.textContent = STATE.country;
        } else {
            ui.location.textContent = "Location unknown";
        }
    }
}
/* ================================================
   Calculation Method
================================================ */

function selectCalculationMethod() {

    if (APP.calculationMethod !== "AUTO") {

        return APP.calculationMethod;

    }

    const country =
        (STATE.country || "").toLowerCase();

    const karachiCountries = [

        "bangladesh",
        "india",
        "pakistan"

    ];

    if (karachiCountries.includes(country)) {

        return "KARACHI";

    }

    return "MWL";

}

function createCalculationParameters() {

    let params;

    switch (selectCalculationMethod()) {

        case "KARACHI":

            params =
                adhan.CalculationMethod.Karachi();

            break;

        default:

            params =
                adhan.CalculationMethod
                .MuslimWorldLeague();

    }

    params.madhab =

        APP.asrMethod === "HANAFI"

        ? adhan.Madhab.Hanafi

        : adhan.Madhab.Shafi;

    return params;

}

/* ================================================
   Prayer Times
================================================ */


function calculatePrayerTimes() {

    if (
        STATE.latitude === null ||
        STATE.longitude === null
    ) {
        return;
    }

    STATE.prayerTimes =
        calculatePrayerTimesForDate(0);

    applyPrayerAdjustments();

    updatePrayerTable();

    findNextPrayer();

    updateCalculationInfo();

}

function updateCalculationInfo() {

    ui.calculation.textContent =

        selectCalculationMethod();

}







/* ================================================
   Date & Time Format
================================================ */

/* ================================================
   Date & Time Format - Version 1.6
================================================ */


/* ================================================
   Ship Timezone Engine
   Manual UTC Offset Support
================================================ */


/*
 * GPS timezone helpers.
 * tzlookup() is supplied by the offline tz-lookup.js file.
 */

function getGpsTimeZone() {
    return STATE.timezone ||
        Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function getZonedDateParts(date, timeZone = getGpsTimeZone()) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(date);

    const values = {};
    parts.forEach(part => {
        if (part.type !== "literal") {
            values[part.type] = Number(part.value);
        }
    });

    return {
        year: values.year,
        month: values.month,
        day: values.day
    };
}

function getTimeZoneOffsetMinutes(
    date = new Date(),
    timeZone = getGpsTimeZone()
) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23"
    }).formatToParts(date);

    const values = {};
    parts.forEach(part => {
        if (part.type !== "literal") {
            values[part.type] = Number(part.value);
        }
    });

    const zonedAsUtc = Date.UTC(
        values.year,
        values.month - 1,
        values.day,
        values.hour,
        values.minute,
        values.second
    );

    return Math.round(
        (zonedAsUtc - date.getTime()) / 60000
    );
}

/*
 * Convert a wall-clock date produced by Adhan.js into
 * the real UTC instant for the GPS location's IANA timezone.
 */
function gpsWallTimeToUtc(date, timeZone = getGpsTimeZone()) {
    if (!(date instanceof Date) || isNaN(date.getTime())) {
        return date;
    }

    const wallUtc = Date.UTC(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
        date.getHours(),
        date.getMinutes(),
        date.getSeconds(),
        date.getMilliseconds()
    );

    let utcGuess = wallUtc;

    // Iterate to account for the timezone offset and DST.
    for (let i = 0; i < 4; i++) {
        const offset = getTimeZoneOffsetMinutes(
            new Date(utcGuess),
            timeZone
        );

        const nextGuess = wallUtc - offset * 60000;

        if (nextGuess === utcGuess) break;
        utcGuess = nextGuess;
    }

    return new Date(utcGuess);
}

function getEffectiveUtcOffsetMinutes(now = new Date()) {

    if (APP.shipMode) {
        const offset = Number(APP.shipUtcOffset);
        if (Number.isFinite(offset)) {
            return offset * 60;
        }
    }

    const timezone =
        STATE.timezone ||
        Intl.DateTimeFormat().resolvedOptions().timeZone;

    return getTimeZoneOffsetMinutes(now, timezone);
}


/*
 * Returns current wall-clock date in selected
 * ship timezone, represented as a shifted Date.
 */

function getShipWallClockDate(now = new Date()) {

    const offset =
        getEffectiveUtcOffsetMinutes(now);

    return new Date(
        now.getTime() + offset * 60000
    );

}


/*
 * Returns the Adhan calculation date at local noon.
 * Noon avoids accidental date rollover caused by
 * differences between device and ship timezone.
 */

function getPrayerCalculationDate(dayOffset = 0) {

    const now = new Date();
    const gpsDate = getZonedDateParts(now, getGpsTimeZone());

    // Adhan.js reads the Date's local calendar fields.
    // Noon avoids DST/date-boundary edge cases.
    return new Date(
        gpsDate.year,
        gpsDate.month - 1,
        gpsDate.day + dayOffset,
        12,
        0,
        0,
        0
    );
}


/*
 * Adhan returns Date objects using the device's
 * local timezone. Convert those timestamps to the
 * correct real-world instants for the selected
 * ship UTC offset.
 */

function convertPrayerTimesToGpsInstants(prayerTimes) {

    if (!prayerTimes) return prayerTimes;

    const prayerKeys = [
        "fajr",
        "sunrise",
        "dhuhr",
        "asr",
        "sunset",
        "maghrib",
        "isha",
        "imsak",
        "midnight"
    ];

    prayerKeys.forEach(key => {
        const value = prayerTimes[key];

        if (
            value instanceof Date &&
            !isNaN(value.getTime())
        ) {
            prayerTimes[key] =
                gpsWallTimeToUtc(value, getGpsTimeZone());
        }
    });

    return prayerTimes;
}


/*
 * Calculate prayer times for the GPS location's
 * local calendar date.
 */

function calculatePrayerTimesForDate(dayOffset = 0) {

    const coordinates =
        new adhan.Coordinates(
            STATE.latitude,
            STATE.longitude
        );

    const calculationDate =
        getPrayerCalculationDate(dayOffset);

    const prayerTimes =
        new adhan.PrayerTimes(
            coordinates,
            calculationDate,
            createCalculationParameters()
        );

    return convertPrayerTimesToGpsInstants(prayerTimes);
}


/* ================================================
   Time Formatting
================================================ */

function formatTime(date) {

    if (
        !(date instanceof Date) ||
        isNaN(date.getTime())
    ) {
        return "--:--";
    }

    // Prayer instants remain absolute UTC instants.
    // Only their displayed wall-clock time changes in Ship Mode.
    if (APP.shipMode) {
        const offsetMinutes = Number(APP.shipUtcOffset) * 60;
        const shipWallDate = new Date(
            date.getTime() + offsetMinutes * 60000
        );

        return shipWallDate.toLocaleTimeString("en-US", {
            timeZone: "UTC",
            hour: "2-digit",
            minute: "2-digit",
            hour12: Number(APP.timeFormat) === 12
        });
    }

    return date.toLocaleTimeString("en-US", {
        timeZone: getGpsTimeZone(),
        hour: "2-digit",
        minute: "2-digit",
        hour12: Number(APP.timeFormat) === 12
    });
}

function getDisplayWallClockDate(date = new Date()) {
    if (APP.shipMode) {
        return new Date(
            date.getTime() + Number(APP.shipUtcOffset) * 60 * 60000
        );
    }
    return date;
}

function getDisplayDateParts(date = new Date()) {
    const wallDate = getDisplayWallClockDate(date);
    if (APP.shipMode) {
        return {
            year: wallDate.getUTCFullYear(),
            month: wallDate.getUTCMonth() + 1,
            day: wallDate.getUTCDate()
        };
    }
    return getZonedDateParts(date, getGpsTimeZone());
}

function getPrayerDayLabel(prayerInstant) {
    const today = getDisplayDateParts(new Date());
    const prayerDay = getDisplayDateParts(prayerInstant);

    return (
        today.year === prayerDay.year &&
        today.month === prayerDay.month &&
        today.day === prayerDay.day
    ) ? "Today" : "Tomorrow";
}

/* ================================================
   Ship Date Display
================================================ */

function updateTodayDate() {

    if (!ui.todayDate) return;

    const now = new Date();

    if (APP.shipMode) {
        const shipDate = getDisplayWallClockDate(now);
        ui.todayDate.textContent = shipDate.toLocaleDateString(
            "en-US",
            {
                timeZone: "UTC",
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric"
            }
        );
        return;
    }

    ui.todayDate.textContent = now.toLocaleDateString(
        "en-US",
        {
            timeZone: getGpsTimeZone(),
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric"
        }
    );
}


/* ================================================
   Ship Local Time
================================================ */

function updateShipTime() {

    const now = new Date();

    const displayOffsetMinutes = APP.shipMode
        ? Number(APP.shipUtcOffset) * 60
        : getTimeZoneOffsetMinutes(now, getGpsTimeZone());

    const sign =
        displayOffsetMinutes >= 0 ? "+" : "-";

    const hours =
        String(
            Math.floor(Math.abs(displayOffsetMinutes) / 60)
        ).padStart(2, "0");

    const minutes =
        String(
            Math.abs(displayOffsetMinutes) % 60
        ).padStart(2, "0");

    if (ui.localTime) {

        if (APP.shipMode) {

            const shipDate = new Date(
                now.getTime() + displayOffsetMinutes * 60000
            );

            ui.localTime.textContent =
                shipDate.toLocaleTimeString(
                    "en-US",
                    {
                        timeZone: "UTC",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                        hour12: Number(APP.timeFormat) === 12
                    }
                );

        } else {

            ui.localTime.textContent =
                now.toLocaleTimeString(
                    "en-US",
                    {
                        timeZone: getGpsTimeZone(),
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                        hour12: Number(APP.timeFormat) === 12
                    }
                );
        }
    }

    if (ui.timeZone) {

        if (APP.shipMode) {
            ui.timeZone.textContent =
                `Manual UTC${sign}${hours}:${minutes}`;
        } else {
            ui.timeZone.textContent =
                `${getGpsTimeZone()} (UTC${sign}${hours}:${minutes})`;
        }
    }

    updateTodayDate();
}


/* ================================================
   Prayer Table
================================================ */

/* ================================================
   Prayer Table and Prohibited Prayer Times
================================================ */

function updatePrayerTable() {

    if (!STATE.prayerTimes) return;

    const times = STATE.prayerTimes;

    // Display regular prayer times
    if (ui.fajr) {
        ui.fajr.textContent = formatTime(times.fajr);
    }

    if (ui.sunrise) {
        ui.sunrise.textContent = formatTime(times.sunrise);
    }

    if (ui.dhuhr) {
        ui.dhuhr.textContent = formatTime(times.dhuhr);
    }

    if (ui.asr) {
        ui.asr.textContent = formatTime(times.asr);
    }

    if (ui.maghrib) {
        ui.maghrib.textContent = formatTime(times.maghrib);
    }

    if (ui.isha) {
        ui.isha.textContent = formatTime(times.isha);
    }

    /*
     * Sunset
     *
     * Maghrib adjustment is removed to estimate
     * the astronomical sunset time.
     */

    const maghribAdjustment =
        Number(APP.prayerAdjustment?.maghrib || 0);

    const sunsetTime = new Date(
        times.maghrib.getTime() -
        maghribAdjustment * 60000
    );

    if (ui.sunset) {
        ui.sunset.textContent = formatTime(sunsetTime);
    }

    /*
     * Sunrise prohibition
     * Approximate precaution: sunrise to +15 minutes
     */

    const sunriseStart = new Date(times.sunrise);

    const sunriseEnd = new Date(
        sunriseStart.getTime() + 15 * 60000
    );

    if (ui.sunriseProhibited) {
        ui.sunriseProhibited.textContent =
            `${formatTime(sunriseStart)} – ${formatTime(sunriseEnd)}`;
    }

    /*
     * Zawal precaution
     * Approximate window: 5 minutes before Dhuhr
     * until Dhuhr begins.
     */

    const zawalEnd = new Date(times.dhuhr);

    const zawalStart = new Date(
        zawalEnd.getTime() - 5 * 60000
    );

    if (ui.zawalProhibited) {
        ui.zawalProhibited.textContent =
            `${formatTime(zawalStart)} – ${formatTime(zawalEnd)}`;
    }

    /*
     * Sunset precaution
     * Display an approximate 15-minute precautionary
     * window ending at sunset.
     */

    const sunsetStart = new Date(
        sunsetTime.getTime() - 15 * 60000
    );

    if (ui.sunsetProhibited) {
        ui.sunsetProhibited.textContent =
            `${formatTime(sunsetStart)} – ${formatTime(sunsetTime)}`;
    }

}


/* ================================================
   Next Prayer
================================================ */

/* ================================================
   Next Prayer - Version 2.5
================================================ */


function findNextPrayer() {

    if (!STATE.prayerTimes) return;

    const now = new Date();
    const times = STATE.prayerTimes;

    const prayers = [
        { name: "Fajr", time: times.fajr },
        { name: "Sunrise", time: times.sunrise },
        { name: "Dhuhr", time: times.dhuhr },
        { name: "Asr", time: times.asr },
        { name: "Maghrib", time: times.maghrib },
        { name: "Isha", time: times.isha }
    ];

    for (const prayer of prayers) {

        if (prayer.time > now) {

            STATE.nextPrayer = {
                name: prayer.name,
                time: prayer.time,
                dayLabel: getPrayerDayLabel(prayer.time)
            };

            updateNextPrayer();
            updateCountdown();

            return;

        }

    }

    /*
     * All today's prayers have passed.
     * Calculate tomorrow's Fajr using GPS local date.
     */

    const tomorrowTimes =
        calculatePrayerTimesForDate(1);

    let tomorrowFajr =
        new Date(tomorrowTimes.fajr);

    const fajrAdjustment =
        Number(
            APP.prayerAdjustment?.fajr || 0
        );

    tomorrowFajr = new Date(
        tomorrowFajr.getTime() +
        fajrAdjustment * 60000
    );

    STATE.nextPrayer = {
        name: "Fajr",
        time: tomorrowFajr,
        dayLabel: getPrayerDayLabel(tomorrowFajr)
    };

    updateNextPrayer();
    updateCountdown();

}

/* ================================================
   Update Next Prayer Card
   Version 2.4
================================================ */

function updateNextPrayer() {
    if (!STATE.nextPrayer) return;

    if (ui.nextPrayer) {
        const prayerName = STATE.nextPrayer.name;
        const dayLabel = STATE.nextPrayer.dayLabel;

        if (dayLabel === "Tomorrow") {
            ui.nextPrayer.textContent =
                `${prayerName} (Tomorrow)`;
        } else {
            ui.nextPrayer.textContent = prayerName;
        }
    }

    const prayerTimeElement =
        document.getElementById("nextPrayerTime");

    if (
        prayerTimeElement &&
        STATE.nextPrayer.time instanceof Date &&
        !isNaN(STATE.nextPrayer.time.getTime())
    ) {
        prayerTimeElement.textContent =
            formatTime(STATE.nextPrayer.time);
    }
}


/* ================================================
   Countdown
================================================ */

function updateCountdown() {

    if (!STATE.nextPrayer) return;

    const now = new Date();

    let diff = STATE.nextPrayer.time.getTime() - now.getTime();

    if (diff <= 0) {

        findNextPrayer();

        diff = STATE.nextPrayer.time.getTime() - new Date().getTime();

    }

    const hours = Math.floor(diff / 3600000);

    const minutes = Math.floor((diff % 3600000) / 60000);

    const seconds = Math.floor((diff % 60000) / 1000);

    ui.countdown.textContent =
        `${String(hours).padStart(2, "0")}:` +
        `${String(minutes).padStart(2, "0")}:` +
        `${String(seconds).padStart(2, "0")}`;

}

function startCountdown() {

    updateCountdown();

    updateLastLocationStatus();


    if (window.countdownTimer) {

        clearInterval(window.countdownTimer);

    }


    window.countdownTimer =
        setInterval(() => {

            updateCountdown();

            updateLastLocationStatus();

        }, 1000);

}

/* ================================================
   Hijri Date
================================================ */


function updateHijriDate() {

    if (!ui.hijri) return;

    const now = new Date();
    const dateToFormat = getDisplayWallClockDate(now);

    ui.hijri.textContent =
        new Intl.DateTimeFormat(
            "en-TN-u-ca-islamic",
            {
                timeZone: APP.shipMode ? "UTC" : getGpsTimeZone(),
                day: "numeric",
                month: "long",
                year: "numeric"
            }
        ).format(dateToFormat);
}


/* ================================================
   Refresh Button
================================================ */

/* ================================================
   Refresh Location - GPS Diagnostic
================================================ */

/* ================================================
   Refresh Location - Version 2.2
================================================ */

const refreshButton =
    document.getElementById("refreshLocation");

if (refreshButton) {

    refreshButton.addEventListener("click", async () => {

        // Prevent repeated clicks during a GPS request
        if (STATE.gpsRequestInProgress) {
            return;
        }

        const originalText = refreshButton.textContent;

        refreshButton.disabled = true;
        refreshButton.textContent = "Locating...";

        try {

            // Request a fresh GPS position
            await getCurrentLocation();

            // Update location-dependent information
            updateLocationInfo();
            calculatePrayerTimes();
            updateHijriDate();
            updateCalculationInfo();

            if (typeof updateQibla === "function") {
                updateQibla();
            }

            updateLastLocationStatus();
            updateGPSStatus();

        } catch (error) {

            console.warn(
                "Refresh location failed:",
                error
            );

            // Continue using the saved position if available
            const hasLastLocation =
                loadLastKnownLocation();

            if (
                hasLastLocation &&
                STATE.latitude !== null &&
                STATE.longitude !== null
            ) {

                updateLocationInfo();
                calculatePrayerTimes();
                updateHijriDate();
                updateCalculationInfo();

                if (typeof updateQibla === "function") {
                    updateQibla();
                }

                updateGPSStatus();

            } else {

                updateGPSStatus();
            }

            // Preserve the GPS error message
            updateLastLocationStatus();

        } finally {

            refreshButton.disabled = false;
            refreshButton.textContent = originalText;
        }
    });
}
/* ================================================
   Version 1.3 - Settings
================================================ */

const settingsPanel =
    document.getElementById("settingsPanel");

const openSettingsButton =
    document.getElementById("openSettings");

const closeSettingsButton =
    document.getElementById("closeSettings");

const saveSettingsButton =
    document.getElementById("saveSettings");

const calculationSelect =
    document.getElementById("calculationSelect");

const asrSelect =
    document.getElementById("asrSelect");

const timeFormatSelect =
    document.getElementById("timeFormatSelect");

const autoLocationToggle =
    document.getElementById("autoLocationToggle");

const shipModeToggle =
    document.getElementById("shipModeToggle");

const shipUtcOffsetInput =
    document.getElementById("shipUtcOffset");

/* ================================================
   Ship Mode Toggle Control
================================================ */

if (shipModeToggle && shipUtcOffsetInput) {

    shipModeToggle.addEventListener("change", () => {

        shipUtcOffsetInput.disabled =
            !shipModeToggle.checked;

    });

}

/* ================================================
   Open Settings
================================================ */

if (openSettingsButton) {

    openSettingsButton.addEventListener(
        "click",
        () => {

            if (!settingsPanel) return;

            settingsPanel.classList.add("active");

            loadSettingsIntoUI();

            settingsPanel.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });

        }
    );

}


/* ================================================
   Close Settings
================================================ */

if (closeSettingsButton) {

    closeSettingsButton.addEventListener(
        "click",
        () => {

            if (!settingsPanel) return;

            settingsPanel.classList.remove("active");

        }
    );

}


/* ================================================
   Load APP Settings into UI
================================================ */


function loadSettingsIntoUI() {

    if (calculationSelect) {
        calculationSelect.value =
            APP.calculationMethod;
    }

    if (asrSelect) {
        asrSelect.value =
            APP.asrMethod;
    }

    if (timeFormatSelect) {
        timeFormatSelect.value =
            String(APP.timeFormat);
    }

    if (autoLocationToggle) {
        autoLocationToggle.checked =
            APP.autoLocation;
    }

    if (shipModeToggle) {
        shipModeToggle.checked =
            Boolean(APP.shipMode);
    }

    if (shipUtcOffsetInput) {
        shipUtcOffsetInput.value =
            String(Number(APP.shipUtcOffset || 0));

        shipUtcOffsetInput.disabled =
            !APP.shipMode;
    }

    loadAdjustmentSettings();

}



/* ================================================
   Save Settings
================================================ */






/* ================================================
   Version 1.3 - Settings Open / Close
================================================ */

function openSettingsPanel() {

    const panel =
        document.getElementById("settingsPanel");

    if (!panel) return;

    panel.classList.add("active");

    loadSettingsIntoUI();

    panel.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });

}


function closeSettingsPanel() {

    const panel =
        document.getElementById("settingsPanel");

    if (!panel) return;

    panel.classList.remove("active");

}



/* ================================================
   Version 1.3 - Settings Save
================================================ */


function saveSettingsPanel() {

    /* Calculation Method */

    const calculation =
        document.getElementById("calculationSelect");

    if (calculation) {
        APP.calculationMethod =
            calculation.value;
    }


    /* Asr Method */

    const asr =
        document.getElementById("asrSelect");

    if (asr) {
        APP.asrMethod =
            asr.value;
    }


    /* Time Format */

    const timeFormat =
        document.getElementById("timeFormatSelect");

    if (timeFormat) {
        APP.timeFormat =
            Number(timeFormat.value);
    }


    /* Automatic Location */

    const autoLocation =
        document.getElementById("autoLocationToggle");

    if (autoLocation) {
        APP.autoLocation =
            autoLocation.checked;
    }


    /* Ship Mode */

    const shipMode =
        document.getElementById("shipModeToggle");

    if (shipMode) {
        APP.shipMode =
            shipMode.checked;
    }


    /* Manual UTC Offset */

    const shipOffset =
        document.getElementById("shipUtcOffset");

    if (shipOffset) {

        const offset =
            Number(shipOffset.value);

        if (
            !Number.isFinite(offset) ||
            offset < -12 ||
            offset > 14 ||
            Math.round(offset * 4) !== offset * 4
        ) {

            alert(
                "Invalid UTC offset. " +
                "Enter a value from -12 to +14 " +
                "in 15-minute increments."
            );

            return;

        }

        APP.shipUtcOffset = offset;

    }


    /* Save Settings */

    localStorage.setItem(
        "salahTimeSettings",
        JSON.stringify(APP)
    );


    /* Update Visible Asr Method */

    if (ui.asrMethod) {
        ui.asrMethod.textContent =
            APP.asrMethod;
    }


    /* Recalculate and Refresh */

    if (
        STATE.latitude !== null &&
        STATE.longitude !== null
    ) {

        calculatePrayerTimes();

        updateQiblaBearing();

        updateHijriDate();

        updateShipTime();

        startCountdown();

    } else {

        updateShipTime();

        updateHijriDate();

    }


    /* Close Settings */

    const panel =
        document.getElementById("settingsPanel");

    if (panel) {
        panel.classList.remove("active");
    }


    alert("Settings saved successfully.");

}


/* ================================================
   Prayer Time Adjustment
   Version 1.3.1
================================================ */

function changePrayerAdjustment(prayer, amount) {

    if (!APP.prayerAdjustment) {

        APP.prayerAdjustment = {
            fajr: 0,
            dhuhr: 0,
            asr: 0,
            maghrib: 0,
            isha: 0
        };

    }

    APP.prayerAdjustment[prayer] =
        Number(APP.prayerAdjustment[prayer] || 0)
        + amount;

    updateAdjustmentDisplay(prayer);

}


/* ================================================
   Adjustment Display
================================================ */

function updateAdjustmentDisplay(prayer) {

    const element =
        document.getElementById(
            "adjust" +
            prayer.charAt(0).toUpperCase() +
            prayer.slice(1)
        );

    if (!element) return;

    const value =
        Number(APP.prayerAdjustment[prayer] || 0);

    element.textContent =
        value > 0
            ? `+${value} min`
            : `${value} min`;

}


/* ================================================
   Load Adjustment Values
================================================ */

function loadAdjustmentSettings() {

    if (!APP.prayerAdjustment) {

        APP.prayerAdjustment = {

            fajr: 0,
            dhuhr: 0,
            asr: 0,
            maghrib: 0,
            isha: 0

        };

    }

    [
        "fajr",
        "dhuhr",
        "asr",
        "maghrib",
        "isha"

    ].forEach(updateAdjustmentDisplay);

}


/* ================================================
   Apply Adjustments
================================================ */

function applyPrayerAdjustments() {

    if (!STATE.prayerTimes) return;

    const adjustments =
        APP.prayerAdjustment || {};

    [
        "fajr",
        "dhuhr",
        "asr",
        "maghrib",
        "isha"

    ].forEach(prayer => {

        const minutes =
            Number(adjustments[prayer]) || 0;

        if (minutes === 0) return;

        STATE.prayerTimes[prayer] =
            new Date(
                STATE.prayerTimes[prayer].getTime()
                +
                minutes * 60000
            );

    });

}



/* ================================================
   Version 1.4 - Qibla Compass
================================================ */

const qiblaPanel =
    document.getElementById("qiblaPanel");

const openQiblaButton =
    document.getElementById("openQibla");

const closeQiblaButton =
    document.getElementById("closeQibla");

const enableCompassButton =
    document.getElementById("enableCompass");

const qiblaBearingDisplay =
    document.getElementById("qiblaBearing");

const currentHeadingDisplay =
    document.getElementById("currentHeading");

const qiblaArrow =
    document.getElementById("qiblaArrow");

const qiblaStatus =
    document.getElementById("qiblaStatus");


let qiblaBearing = null;
let compassEnabled = false;


/* ================================================
   Kaaba Coordinates
================================================ */

const KAABA_LATITUDE =
    21.422487;

const KAABA_LONGITUDE =
    39.826206;


/* ================================================
   Calculate Qibla Bearing
================================================ */

function calculateQiblaBearing() {

    if (
        STATE.latitude === null ||
        STATE.longitude === null
    ) {

        return null;

    }

    const lat1 =
        STATE.latitude * Math.PI / 180;

    const lon1 =
        STATE.longitude * Math.PI / 180;

    const lat2 =
        KAABA_LATITUDE * Math.PI / 180;

    const lon2 =
        KAABA_LONGITUDE * Math.PI / 180;


    const deltaLon =
        lon2 - lon1;


    const y =
        Math.sin(deltaLon) *
        Math.cos(lat2);


    const x =
        Math.cos(lat1) *
        Math.sin(lat2)
        -
        Math.sin(lat1) *
        Math.cos(lat2) *
        Math.cos(deltaLon);


    let bearing =
        Math.atan2(y, x) *
        180 / Math.PI;


    bearing =
        (bearing + 360) % 360;


    return bearing;

}


/* ================================================
   Update Qibla Bearing
================================================ */

function updateQiblaBearing() {

    qiblaBearing =
        calculateQiblaBearing();

    if (qiblaBearing === null) {

        if (qiblaBearingDisplay) {

            qiblaBearingDisplay.textContent =
                "--°";

        }

        return;

    }


    if (qiblaBearingDisplay) {

        qiblaBearingDisplay.textContent =
            `${qiblaBearing.toFixed(1)}°`;

    }

}


/* ================================================
   Open Qibla
================================================ */

if (openQiblaButton) {

    openQiblaButton.addEventListener(
        "click",
        () => {

            if (!qiblaPanel) return;

            qiblaPanel.classList.add("active");

            updateQiblaBearing();

            qiblaPanel.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });

        }
    );

}


/* ================================================
   Close Qibla
================================================ */

if (closeQiblaButton) {

    closeQiblaButton.addEventListener(
        "click",
        () => {

            if (!qiblaPanel) return;

            qiblaPanel.classList.remove("active");

        }
    );

}


/* ================================================
   Compass Permission
================================================ */

async function enableCompass() {

    try {

        if (
            typeof DeviceOrientationEvent !==
            "undefined" &&
            typeof DeviceOrientationEvent
                .requestPermission === "function"
        ) {

            const permission =
                await DeviceOrientationEvent
                    .requestPermission();

            if (permission !== "granted") {

                throw new Error(
                    "Compass permission denied"
                );

            }

        }

        window.addEventListener(
            "deviceorientation",
            handleCompass,
            true
        );

        compassEnabled = true;

       updateCompassStatus();

        if (qiblaStatus) {

            qiblaStatus.textContent =
                "🧭 Compass active";

        }

    }

    catch (error) {

        console.error(error);

        if (qiblaStatus) {

            qiblaStatus.textContent =
                "Compass permission unavailable";

        }

    }

}


/* ================================================
   Compass Heading
================================================ */

function handleCompass(event) {

    let heading = null;


    /* ============================================
       iPhone / iOS Compass
    ============================================ */

    if (
        typeof event.webkitCompassHeading === "number"
    ) {

        heading =
            event.webkitCompassHeading;

    }


    /* ============================================
       Other Devices
    ============================================ */

    else if (
        typeof event.alpha === "number"
    ) {

        heading =
            360 - event.alpha;

    }


    if (heading === null) return;


    heading =
        (heading + 360) % 360;


    /* ============================================
       Display Current Heading
    ============================================ */

    if (currentHeadingDisplay) {

        currentHeadingDisplay.textContent =
            `${heading.toFixed(1)}°`;

    }


    /* ============================================
       Rotate Compass Dial
       
       N / E / S / W will now follow
       the phone's physical orientation.
    ============================================ */

    const compassCircle =
        document.querySelector(".compassCircle");

    if (compassCircle) {

        compassCircle.style.transform =
            `rotate(${-heading}deg)`;

    }


    /* ============================================
       Keep Qibla Arrow Independent
       
       Arrow always points toward Qibla.
    ============================================ */

    /* ============================================
   Qibla Arrow
============================================ */

if (
    qiblaArrow &&
    qiblaBearing !== null
) {

    qiblaArrow.style.transform =
        `rotate(${qiblaBearing}deg)`;

}

}


if (enableCompassButton) {

    enableCompassButton.addEventListener(
        "click",
        enableCompass
    );

}


/* ================================================
   Version 1.5 - System Status
================================================ */

const systemStatusUI = {

    gps:
        document.getElementById("gpsStatus"),

    internet:
        document.getElementById("internetStatus"),

    compass:
        document.getElementById("compassStatus"),

    position:
        document.getElementById("positionStatus")

};


/* ================================================
   Status Helper
================================================ */

function setSystemStatus(element, text, good) {

    if (!element) return;

    element.textContent = text;

    element.classList.remove(
        "statusGood",
        "statusBad",
        "statusChecking"
    );

    element.classList.add(
        good ? "statusGood" : "statusBad"
    );

}


/* ================================================
   GPS / Position
================================================ */

/* ================================================
   GPS System Status - Version 2.2
================================================ */

function updateGPSStatus() {

    // GPS request is running
    if (STATE.gpsRequestInProgress) {

        setSystemStatus(
            systemStatusUI.gps,
            "🟡 Requesting",
            false
        );

        setSystemStatus(
            systemStatusUI.position,
            "🟡 Waiting",
            false
        );

        return;
    }

    // GPS successfully received
    if (STATE.gpsLastSuccess) {

        setSystemStatus(
            systemStatusUI.gps,
            "🟢 Position received",
            true
        );

        setSystemStatus(
            systemStatusUI.position,
            "🟢 Updated",
            true
        );

        return;
    }

    // Saved coordinates are available, but GPS
    // has not successfully updated the position
    if (
        STATE.latitude !== null &&
        STATE.longitude !== null
    ) {

        setSystemStatus(
            systemStatusUI.gps,
            "🟡 Saved position",
            false
        );

        setSystemStatus(
            systemStatusUI.position,
            "🟡 Last known",
            false
        );

        return;
    }

    // No GPS position available
    setSystemStatus(
        systemStatusUI.gps,
        "🔴 Unavailable",
        false
    );

    setSystemStatus(
        systemStatusUI.position,
        "🔴 Not updated",
        false
    );
}


/* ================================================
   Internet
================================================ */

function updateInternetStatus() {

    if (navigator.onLine) {

        setSystemStatus(
            systemStatusUI.internet,
            "🟢 Online",
            true
        );

    }

    else {

        setSystemStatus(
            systemStatusUI.internet,
            "🔴 Offline",
            false
        );

    }

}


/* ================================================
   Compass
================================================ */

function updateCompassStatus() {

    if (compassEnabled) {

        setSystemStatus(
            systemStatusUI.compass,
            "🟢 Available",
            true
        );

        return;

    }


    if (
        typeof DeviceOrientationEvent !==
        "undefined"
    ) {

        setSystemStatus(
            systemStatusUI.compass,
            "🟡 Ready",
            true
        );

    }

    else {

        setSystemStatus(
            systemStatusUI.compass,
            "🔴 Unavailable",
            false
        );

    }

}


/* ================================================
   All Status
================================================ */

function updateSystemStatus() {

    updateGPSStatus();

    updateInternetStatus();

    updateCompassStatus();

}


/* ================================================
   Internet Events
================================================ */

window.addEventListener(
    "online",
    updateInternetStatus
);

window.addEventListener(
    "offline",
    updateInternetStatus
);


/* ================================================
   Initial Status
================================================ */

updateSystemStatus();





/* ================================================
   Service Worker - Offline PWA
================================================ */

if ("serviceWorker" in navigator) {

    window.addEventListener("load", () => {

        navigator.serviceWorker
            .register("./service-worker.js")
            .then(registration => {

                console.log(
                    "Service Worker registered:",
                    registration.scope
                );

            })
            .catch(error => {

                console.error(
                    "Service Worker registration failed:",
                    error
                );

            });

    });

}











