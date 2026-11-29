// USGS supplies GeoJSON feeds. The monthly feed lets us filter locally
    // between the past hour, day, week and month.
    const USGS_FEED = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_month.geojson";

let referencia = {};

async function loadDataReferencia() {
    console.log("b");
    try {
        const response = await fetch("data/referencia.json");

        if (!response.ok) {
            throw new Error(`HTTP error: ${response.status}`);
        }

        referencia = await response.json();

        console.log("Data loaded:", referencia);

    } catch (error) {
        console.error("Error loading JSON:", error);
    }
}

// Execute when the page loads



    const map = L.map("map", { scrollWheelZoom: true }).setView([20, 0], 2);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    const markers = L.layerGroup().addTo(map);
    let allEvents = [];
    let visibleEvents = [];
    let selectedId = null;

    const periodMs = {
      hour: 60 * 60 * 1000,
      day: 24 * 60 * 60 * 1000,
      week: 7 * 24 * 60 * 60 * 1000,
      month: 30 * 24 * 60 * 60 * 1000
    };

    const $ = id => document.getElementById(id);
    const number = (value, digits = 1) =>
      Number.isFinite(value) ? value.toFixed(digits) : "—";

    function magnitudeColor(mag) {
      if (mag >= 6) return "#ff5364";
      if (mag >= 5) return "#ff8a65";
      if (mag >= 3) return "#f4c95d";
      return "#55c2b4";
    }

    function relativeTime(timestamp) {
      const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
      if (seconds < 60) return `${seconds}s ago`;
      if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
      if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
      return `${Math.floor(seconds / 86400)}d ago`;
    }

    function formatDate(timestamp) {
      return new Date(timestamp).toLocaleString(undefined, {
        year: "numeric", month: "short", day: "numeric",
        hour: "2-digit", minute: "2-digit", second: "2-digit",
        timeZone: "UTC", timeZoneName: "short"
      });
    }

    function renderDetails(feature) {
      const p = feature.properties;
      const [longitude, latitude, depth] = feature.geometry.coordinates;
      const mag = p.mag;
      $("selection-label").textContent = `M ${number(mag)}`;
      $("details").innerHTML = `
        <div class="magnitude" style="background:${magnitudeColor(mag)}22;color:${magnitudeColor(mag)}">
          ${number(mag)}
        </div>
        <h4 class="event-title">${escapeHtml(p.place || "Location unavailable")}</h4>
        <div class="event-time">${formatDate(p.time)} · ${relativeTime(p.time)}</div>
        <div class="detail-grid">
          <div class="detail-cell"><small>Depth</small><strong>${number(depth)} km</strong></div>
          <div class="detail-cell"><small>Latitude</small><strong>${number(latitude, 4)}°</strong></div>
          <div class="detail-cell"><small>Longitude</small><strong>${number(longitude, 4)}°</strong></div>
          <div class="detail-cell"><small>Significance</small><strong>${p.sig ?? "—"}</strong></div>
          <div class="detail-cell"><small>Stations (nst)</small><strong>${p.nst ?? "—"}</strong></div>
          <div class="detail-cell"><small>Gap</small><strong>${p.gap == null ? "—" : number(p.gap) + "°"}</strong></div>
          <div class="detail-cell"><small>RMS</small><strong>${p.rms == null ? "—" : number(p.rms) + " s"}</strong></div>
          <div class="detail-cell"><small>Horizontal error</small><strong>${p.horizontalError == null ? "—" : number(p.horizontalError) + " km"}</strong></div>
          <div class="detail-cell"><small>Minimum distance</small><strong>${p.dmin == null ? "—" : number(p.dmin) + "°"}</strong></div>
          <div class="detail-cell"><small>Magnitude type</small><strong>${escapeHtml(p.magType || "—")}</strong></div>
        </div>
        <a class="usgs-link" href="${p.url}" target="_blank" rel="noopener noreferrer">Open event on USGS ↗</a>
      `;
    }

    function escapeHtml(value) {
      return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      })[char]);
    }

    function selectEvent(feature, shouldPan = false) {
      selectedId = feature.id;
      renderDetails(feature);
      document.querySelectorAll("#events-table tr[data-id]").forEach(row => {
        row.classList.toggle("selected", row.dataset.id === selectedId);
      });
      if (shouldPan) {
        const [lon, lat] = feature.geometry.coordinates;
        map.setView([lat, lon], Math.max(map.getZoom(), 5));
      }
    }

    function render() {
      const period = $("period").value;
      const minMag = Number($("minimum").value);
      const cutoff = Date.now() - periodMs[period];

      visibleEvents = allEvents.filter(f =>
        f.properties.time >= cutoff &&
        Number.isFinite(f.properties.mag) &&
        f.properties.mag >= minMag
      ).sort((a, b) => b.properties.time - a.properties.time);

      markers.clearLayers();
      visibleEvents.forEach(feature => {
        const p = feature.properties;
        const [lon, lat] = feature.geometry.coordinates;
        const mag = p.mag;
        const marker = L.circleMarker([lat, lon], {
          radius: Math.max(4, Math.min(17, 3 + mag * 1.6)),
          color: magnitudeColor(mag),
          weight: 1.5,
          fillColor: magnitudeColor(mag),
          fillOpacity: 0.72
        });
        marker.bindTooltip(`M ${number(mag)} · ${escapeHtml(p.place || "Unknown location")}`);
        marker.on("click", () => selectEvent(feature));
        marker.addTo(markers);
      });

      $("event-count").textContent = visibleEvents.length.toLocaleString();
      const largest = visibleEvents.reduce((best, f) =>
        !best || f.properties.mag > best.properties.mag ? f : best, null);
      $("largest").textContent = largest ? number(largest.properties.mag) : "—";

      const averageDepth = visibleEvents.length
        ? visibleEvents.reduce((sum, f) => sum + (f.geometry.coordinates[2] || 0), 0) / visibleEvents.length
        : null;
      $("depth").textContent = averageDepth === null ? "—" : `${number(averageDepth)} km`;
      $("latest").textContent = visibleEvents.length ? relativeTime(visibleEvents[0].properties.time) : "—";

      $("table-count").textContent = `${visibleEvents.length.toLocaleString()} events`;
      const rows = visibleEvents.slice(0, 150).map(f => {
        const p = f.properties;
        const depth = f.geometry.coordinates[2];
        const color = magnitudeColor(p.mag);
        return `<tr data-id="${f.id}" class="${f.id === selectedId ? "selected" : ""}">
          <td><span class="mag-pill" style="background:${color}22;color:${color}">M ${number(p.mag)}</span></td>
          <td>${escapeHtml(p.place || "Unknown")}</td>
          <td>${new Date(p.time).toLocaleString()}</td>
          <td>${number(depth)} km</td>
          <td>${p.sig ?? "—"}</td>
        </tr>`;
      }).join("");

      $("events-table").innerHTML = rows ||
        '<tr><td colspan="5" class="muted">No events match these filters.</td></tr>';

      document.querySelectorAll("#events-table tr[data-id]").forEach(row => {
        row.addEventListener("click", () => {
          const feature = visibleEvents.find(f => f.id === row.dataset.id);
          if (feature) selectEvent(feature, true);
        });
      });

      if (selectedId && !visibleEvents.some(f => f.id === selectedId)) {
        selectedId = null;
        $("selection-label").textContent = "No event selected";
        $("details").innerHTML = '<div class="empty-state">The selected event is outside the current filters. Choose another marker or table row.</div>';
      }
    }

    async function loadData() {
      $("refresh").disabled = true;
      $("refresh").textContent = "Loading…";
      $("updated").textContent = "Fetching the latest USGS feed…";
      try {
        const response = await fetch(USGS_FEED, { cache: "no-store" });
        if (!response.ok) throw new Error(`USGS returned HTTP ${response.status}`);
        const data = await response.json();
        allEvents = data.features.filter(f =>
          f.geometry && Array.isArray(f.geometry.coordinates) &&
          f.geometry.coordinates.length >= 3
        );
        render();
        $("updated").textContent = `Feed updated ${new Date().toLocaleTimeString()} · ${allEvents.length.toLocaleString()} events in the USGS monthly feed`;
      } catch (error) {
        $("updated").textContent = "Could not load earthquake data.";
        $("events-table").innerHTML = `<tr><td colspan="5" class="error">${escapeHtml(error.message)}. Check your internet connection and try again.</td></tr>`;
      } finally {
        $("refresh").disabled = false;
        $("refresh").textContent = "↻ Refresh data";
      }
    }

    $("period").addEventListener("change", render);
    $("minimum").addEventListener("change", render);
    $("refresh").addEventListener("click", loadData);

    loadData();
    // Refresh the feed every five minutes while the page is open.
    setInterval(loadData, 5 * 60 * 1000);










    // JSON validation

function validateEarthquakeData(dataA, dataB) {
    // Extract earthquakes from your monthly JSON format
    function extractFromMonthlyJSON(data) {
        if (!data?.por_mes) return [];

        return data.por_mes.flatMap(month => month.sismos ?? []);
    }

    // Extract earthquakes from USGS GeoJSON
    function extractFromUSGS(data) {
        if (!data?.features) return [];

        return data.features.map(feature => ({
            id: feature.id,
            time: new Date(feature.properties.time).toISOString(),
            lat: feature.geometry.coordinates[1],
            lon: feature.geometry.coordinates[0],
            depth: feature.geometry.coordinates[2],
            mag: feature.properties.mag,
            place: feature.properties.place
        }));
    }

    // Detect format
    function extractEarthquakes(data) {
    // Parse JSON string if needed
    if (typeof data === "string") {
        data = JSON.parse(data);
    }

    // Monthly JSON: { por_mes: [...] }
    if (data && Array.isArray(data.por_mes)) {
        return data.por_mes.flatMap(m => m.sismos || []);
    }

    // USGS FeatureCollection: { features: [...] }
    if (data && Array.isArray(data.features)) {
        data = data.features;
    }

    // Array of USGS features OR normalized earthquake records
    if (Array.isArray(data)) {
        if (data.length === 0) return [];

        // USGS Feature objects
        if (data[0]?.properties && data[0]?.geometry?.coordinates) {
            return data.map(f => ({
                id: f.id,
                time: f.properties.time,
                lat: f.geometry.coordinates[1],
                lon: f.geometry.coordinates[0],
                depth: f.geometry.coordinates[2],
                mag: f.properties.mag,
                place: f.properties.place
            }));
        }

        // Already normalized records
        if (data[0]?.id !== undefined && data[0]?.mag !== undefined) {
            return data;
        }
    }

    console.error("Input received by extractEarthquakes:", data);
    throw new Error("Unknown JSON format");
}

    const earthquakesA = extractEarthquakes(dataA);
    const earthquakesB = extractEarthquakes(dataB);

    // Index earthquakes by ID
    const mapA = new Map(earthquakesA.map(e => [e.id, e]));
    const mapB = new Map(earthquakesB.map(e => [e.id, e]));

    const idsA = new Set(mapA.keys());
    const idsB = new Set(mapB.keys());

    // IDs in A but not B
    const missingInB = [...idsA].filter(id => !idsB.has(id));

    // IDs in B but not A
    const missingInA = [...idsB].filter(id => !idsA.has(id));

    // Compare shared earthquakes
    const sharedIds = [...idsA].filter(id => idsB.has(id));

    const fields = ["mag", "time", "lat", "lon", "depth", "place"];

    const differences = [];

    for (const id of sharedIds) {
        const a = mapA.get(id);
        const b = mapB.get(id);

        for (const field of fields) {
            if (a[field] === undefined || b[field] === undefined) continue;

            let valueA = a[field];
            let valueB = b[field];

            // Normalize time
            if (field === "time") {
                valueA = new Date(valueA).getTime();
                valueB = new Date(valueB).getTime();
            }

            // Floating-point tolerance
            if (typeof valueA === "number" && typeof valueB === "number") {
                if (Math.abs(valueA - valueB) > 1e-6) {
                    differences.push({
                        id,
                        field,
                        valueA: a[field],
                        valueB: b[field]
                    });
                }
            } else if (valueA !== valueB) {
                differences.push({
                    id,
                    field,
                    valueA: a[field],
                    valueB: b[field]
                });
            }
        }
    }

    return {
        identical: missingInB.length === 0 &&
                   missingInA.length === 0 &&
                   differences.length === 0,

        totalA: earthquakesA.length,
        totalB: earthquakesB.length,

        shared: sharedIds.length,

        missingInB,
        missingInA,
        differences
    };
}

async function initialize() {
    try {
        // Load both datasets and wait until both are ready
        const response = await fetch("data/referencia.json");

        if (!response.ok) {
            throw new Error(`Reference JSON HTTP error: ${response.status}`);
        }

        referencia = await response.json();

        // Load USGS data
        await loadData();

        // Now both datasets should be available
        console.log("First input:", referencia);
        console.log("Second input:", allEvents);

        const result = validateEarthquakeData(referencia, allEvents);

        console.log("Validation result:", result);

    } catch (error) {
        console.error("Initialization failed:", error);
    }
}

document.addEventListener("DOMContentLoaded", initialize);
