
// ==========================================
// EARTHQUAKE DATA
// ==========================================

let referencia = {};
let earthquakes = [];
let visibleEvents = [];
let selectedId = null;

// ==========================================
// MAP INITIALIZATION
// ==========================================

const map = L.map("map", {
    scrollWheelZoom: true
}).setView([20, 0], 2);

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);

const markers = L.layerGroup().addTo(map);

// ==========================================
// CONFIGURATION
// ==========================================

const periodMs = {
    hour: 60 * 60 * 1000,
    day: 24 * 60 * 60 * 1000,
    week: 7 * 24 * 60 * 60 * 1000,
    month: 30 * 24 * 60 * 60 * 1000
};

const $ = id => document.getElementById(id);

const number = (value, digits = 1) =>
    Number.isFinite(Number(value))
        ? Number(value).toFixed(digits)
        : "—";

// ==========================================
// VISUAL UTILITIES
// ==========================================

function magnitudeColor(mag) {
    if (mag >= 6) return "#ff5364";
    if (mag >= 5) return "#ff8a65";
    if (mag >= 3) return "#f4c95d";
    return "#55c2b4";
}

function relativeTime(time) {
    const timestamp = new Date(time).getTime();

    const seconds = Math.max(
        0,
        Math.floor((Date.now() - timestamp) / 1000)
    );

    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;

    return `${Math.floor(seconds / 86400)}d ago`;
}

function formatDate(time) {
    return new Date(time).toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZone: "UTC",
        timeZoneName: "short"
    });
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// ==========================================
// LOAD REFERENCE JSON
// ==========================================

async function loadDataReferencia() {
    $("refresh").disabled = true;
    $("refresh").textContent = "Loading…";
    $("updated").textContent = "Loading reference data…";

    try {
        const response = await fetch("data/observatorio.json", {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(`HTTP error: ${response.status}`);
        }

        referencia = await response.json();

        if (!Array.isArray(referencia.por_mes)) {
            throw new Error("Invalid JSON format: por_mes is missing.");
        }

        // Extract all earthquakes from the monthly groups
        earthquakes = referencia.por_mes.flatMap(month =>
            month.sismos ?? []
        );

        // Remove records without valid coordinates
        earthquakes = earthquakes.filter(event =>
            Number.isFinite(Number(event.lat)) &&
            Number.isFinite(Number(event.lon)) &&
            Number.isFinite(Number(event.mag)) &&
            Number.isFinite(new Date(event.time).getTime())
        );

        render();

        $("updated").textContent =
            `Reference data loaded · ${earthquakes.length.toLocaleString()} earthquakes`;

        console.log("Reference data:", referencia);
        console.log("Earthquakes:", earthquakes);

    } catch (error) {
        console.error("Error loading reference data:", error);

        $("updated").textContent = "Could not load reference data.";

        $("events-table").innerHTML =
            `<tr><td colspan="5" class="error">${escapeHtml(error.message)}</td></tr>`;

    } finally {
        $("refresh").disabled = false;
        $("refresh").textContent = "↻ Refresh data";
    }
}

// ==========================================
// EVENT DETAILS
// ==========================================

function renderDetails(event) {
    const mag = Number(event.mag);

    $("selection-label").textContent = `M ${number(mag)}`;

    $("details").innerHTML = `
        <div class="magnitude"
             style="background:${magnitudeColor(mag)}22;color:${magnitudeColor(mag)}">
            ${number(mag)}
        </div>

        <h4 class="event-title">
            ${escapeHtml(event.place || "Location unavailable")}
        </h4>

        <div class="event-time">
            ${formatDate(event.time)} · ${relativeTime(event.time)}
        </div>

        <div class="detail-grid">

            <div class="detail-cell">
                <small>Depth</small>
                <strong>${number(Number(event.depth))} km</strong>
            </div>

            <div class="detail-cell">
                <small>Latitude</small>
                <strong>${number(Number(event.lat), 4)}°</strong>
            </div>

            <div class="detail-cell">
                <small>Longitude</small>
                <strong>${number(Number(event.lon), 4)}°</strong>
            </div>

            <div class="detail-cell">
                <small>Depth category</small>
                <strong>${escapeHtml(event.categoria_profundidad || "—")}</strong>
            </div>

        </div>
    `;
}

// ==========================================
// SELECT EARTHQUAKE
// ==========================================

function selectEvent(event, shouldPan = false) {
    selectedId = event.id;

    renderDetails(event);

    document.querySelectorAll("#events-table tr[data-id]").forEach(row => {
        row.classList.toggle(
            "selected",
            row.dataset.id === String(selectedId)
        );
    });

    if (shouldPan) {
        map.setView(
            [Number(event.lat), Number(event.lon)],
            Math.max(map.getZoom(), 5)
        );
    }
}

// ==========================================
// RENDER MAP, STATISTICS AND TABLE
// ==========================================

function render() {
    //const period = $("period").value;
    const minMag = Number($("minimum").value);

    //const cutoff = Date.now() - (periodMs[period] ?? periodMs.month);

    // Filter and sort earthquakes
// new Date(event.time).getTime() >= cutoff &&

    visibleEvents = earthquakes
        .filter(event =>
            Number.isFinite(Number(event.mag)) &&
            Number(event.mag) >= minMag
        )
        .sort((a, b) =>
            new Date(b.time).getTime() -
            new Date(a.time).getTime()
        );

    console.log(visibleEvents);

    // --------------------------------------
    // MAP MARKERS
    // --------------------------------------

    markers.clearLayers();

    visibleEvents.forEach(event => {
        const mag = Number(event.mag);
        const lat = Number(event.lat);
        const lon = Number(event.lon);

        const marker = L.circleMarker([lat, lon], {
            radius: Math.max(4, Math.min(17, 3 + mag * 1.6)),
            color: magnitudeColor(mag),
            weight: 1.5,
            fillColor: magnitudeColor(mag),
            fillOpacity: 0.72
        });

        marker.bindTooltip(
            `M ${number(mag)} · ${escapeHtml(event.place || "Unknown location")}`
        );

        marker.on("click", () => selectEvent(event));

        marker.addTo(markers);
    });

    // --------------------------------------
    // STATISTICS
    // --------------------------------------

    $("event-count").textContent =
        visibleEvents.length.toLocaleString();

    const largest = visibleEvents.reduce((best, event) =>
        !best || Number(event.mag) > Number(best.mag)
            ? event
            : best,
        null
    );

    $("largest").textContent =
        largest ? number(Number(largest.mag)) : "—";

    const averageDepth = visibleEvents.length
        ? visibleEvents.reduce(
            (sum, event) => sum + (Number(event.depth) || 0),
            0
        ) / visibleEvents.length
        : null;

    $("depth").textContent =
        averageDepth === null
            ? "—"
            : `${number(averageDepth)} km`;

    $("latest").textContent =
        visibleEvents.length
            ? relativeTime(visibleEvents[0].time)
            : "—";

    // --------------------------------------
    // EVENTS TABLE
    // --------------------------------------

    $("table-count").textContent =
        `${visibleEvents.length.toLocaleString()} events`;

    const rows = visibleEvents.slice(0, 150).map(event => {
        const color = magnitudeColor(Number(event.mag));

        return `
            <tr data-id="${escapeHtml(event.id)}"
                class="${String(event.id) === String(selectedId) ? "selected" : ""}">

                <td>
                    <span class="mag-pill"
                          style="background:${color}22;color:${color}">
                        M ${number(Number(event.mag))}
                    </span>
                </td>

                <td>${escapeHtml(event.place || "Unknown")}</td>

                <td>${new Date(event.time).toLocaleString()}</td>

                <td>${number(Number(event.depth))} km</td>

                <td>${escapeHtml(event.categoria_profundidad || "—")}</td>

            </tr>
        `;
    }).join("");

    $("events-table").innerHTML = rows ||
        '<tr><td colspan="5" class="muted">No events match these filters.</td></tr>';

    // --------------------------------------
    // TABLE CLICK EVENTS
    // --------------------------------------

    document.querySelectorAll("#events-table tr[data-id]").forEach(row => {
        row.addEventListener("click", () => {
            const event = visibleEvents.find(
                event => String(event.id) === row.dataset.id
            );

            if (event) {
                selectEvent(event, true);
            }
        });
    });

    // --------------------------------------
    // RESET SELECTION IF FILTERED OUT
    // --------------------------------------

    if (
        selectedId !== null &&
        !visibleEvents.some(event =>
            String(event.id) === String(selectedId)
        )
    ) {
        selectedId = null;

        $("selection-label").textContent = "No event selected";

        $("details").innerHTML = `
            <div class="empty-state">
                The selected event is outside the current filters.
                Choose another marker or table row.
            </div>
        `;
    }
}

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener("DOMContentLoaded", () => {

    //$("period").addEventListener("change", render);

    $("minimum").addEventListener("change", render);

    $("refresh").addEventListener("click", loadDataReferencia);

    loadDataReferencia();

});
