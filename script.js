let map;
let originMarker;
let destinationMarker;
let routeLayer;
let originCoords = null;
let destinationCoords = null;

// Initialize the map
function initMap() {
    map = L.map('map').setView([20, 0], 2);
    
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19
    }).addTo(map);
}

// Debounce function to limit API calls
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// Search for location using Nominatim (OpenStreetMap's geocoding service)
async function searchLocation(query, suggestionsId) {
    if (query.length < 3) {
        document.getElementById(suggestionsId).classList.remove('show');
        return;
    }

    try {
        const response = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`
        );
        const data = await response.json();
        
        displaySuggestions(data, suggestionsId);
    } catch (error) {
        console.error('Error searching location:', error);
    }
}

// Display location suggestions
function displaySuggestions(results, suggestionsId) {
    const suggestionsDiv = document.getElementById(suggestionsId);
    
    if (results.length === 0) {
        suggestionsDiv.classList.remove('show');
        return;
    }

    suggestionsDiv.innerHTML = results.map(result => `
        <div class="suggestion-item" onclick="selectLocation('${result.lat}', '${result.lon}', '${result.display_name.replace(/'/g, "\\'")}', '${suggestionsId}')">
            <strong>${result.display_name.split(',')[0]}</strong><br>
            <small>${result.display_name}</small>
        </div>
    `).join('');
    
    suggestionsDiv.classList.add('show');
}

// Select a location from suggestions
function selectLocation(lat, lon, displayName, suggestionsId) {
    const inputId = suggestionsId.replace('Suggestions', '');
    document.getElementById(inputId).value = displayName;
    
    if (suggestionsId === 'originSuggestions') {
        originCoords = { lat: parseFloat(lat), lon: parseFloat(lon) };
    } else {
        destinationCoords = { lat: parseFloat(lat), lon: parseFloat(lon) };
    }
    
    document.getElementById(suggestionsId).classList.remove('show');
}

// Calculate straight line distance using Haversine formula
function calculateStraightDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Earth's radius in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
}

// Get route using OSRM (Open Source Routing Machine)
async function getRoute(originCoords, destCoords) {
    try {
        const response = await fetch(
            `https://router.project-osrm.org/route/v1/driving/${originCoords.lon},${originCoords.lat};${destCoords.lon},${destCoords.lat}?overview=full&geometries=geojson`
        );
        const data = await response.json();
        
        if (data.code === 'Ok') {
            return data.routes[0];
        }
        return null;
    } catch (error) {
        console.error('Error getting route:', error);
        return null;
    }
}

// Main calculate distance function
async function calculateDistance() {
    const origin = document.getElementById('origin').value;
    const destination = document.getElementById('destination').value;
    const errorDiv = document.getElementById('error');
    const resultsDiv = document.getElementById('results');
    const loadingDiv = document.getElementById('loading');

    errorDiv.classList.remove('show');
    resultsDiv.classList.remove('show');

    if (!origin || !destination) {
        showError('Please enter both origin and destination');
        return;
    }

    // If coordinates not set, search for them
    if (!originCoords) {
        const originResults = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(origin)}&limit=1`
        ).then(r => r.json());
        
        if (originResults.length === 0) {
            showError('Could not find origin location');
            return;
        }
        originCoords = { lat: parseFloat(originResults[0].lat), lon: parseFloat(originResults[0].lon) };
    }

    if (!destinationCoords) {
        const destResults = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(destination)}&limit=1`
        ).then(r => r.json());
        
        if (destResults.length === 0) {
            showError('Could not find destination location');
            return;
        }
        destinationCoords = { lat: parseFloat(destResults[0].lat), lon: parseFloat(destResults[0].lon) };
    }

    loadingDiv.classList.add('show');

    // Calculate straight line distance
    const straightDistance = calculateStraightDistance(
        originCoords.lat, originCoords.lon,
        destinationCoords.lat, destinationCoords.lon
    );

    // Get route
    const route = await getRoute(originCoords, destinationCoords);

    loadingDiv.classList.remove('show');

    if (route) {
        // Display route on map
        if (routeLayer) {
            map.removeLayer(routeLayer);
        }
        
        routeLayer = L.geoJSON(route.geometry, {
            style: {
                color: '#667eea',
                weight: 5,
                opacity: 0.7
            }
        }).addTo(map);

        // Add markers
        if (originMarker) map.removeLayer(originMarker);
        if (destinationMarker) map.removeLayer(destinationMarker);

        originMarker = L.marker([originCoords.lat, originCoords.lon])
            .addTo(map)
            .bindPopup('Origin');
        
        destinationMarker = L.marker([destinationCoords.lat, destinationCoords.lon])
            .addTo(map)
            .bindPopup('Destination');

        // Fit map to show entire route
        map.fitBounds(routeLayer.getBounds(), { padding: [50, 50] });

        // Display results
        document.getElementById('distance').textContent = `${straightDistance.toFixed(2)} km`;
        document.getElementById('routeDistance').textContent = `${(route.distance / 1000).toFixed(2)} km`;
        document.getElementById('duration').textContent = formatDuration(route.duration);
        
        resultsDiv.classList.add('show');
    } else {
        // Just show straight line distance if routing fails
        document.getElementById('distance').textContent = `${straightDistance.toFixed(2)} km`;
        document.getElementById('routeDistance').textContent = 'Route not available';
        document.getElementById('duration').textContent = 'N/A';
        
        resultsDiv.classList.add('show');
        showError('Could not calculate driving route, showing straight line distance only');
    }
}

// Format duration in seconds to readable format
function formatDuration(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    
    if (hours > 0) {
        return `${hours} hr ${minutes} min`;
    }
    return `${minutes} min`;
}

// Show error message
function showError(message) {
    const errorDiv = document.getElementById('error');
    errorDiv.textContent = message;
    errorDiv.classList.add('show');
}

// Clear all inputs and map
function clearAll() {
    document.getElementById('origin').value = '';
    document.getElementById('destination').value = '';
    document.getElementById('results').classList.remove('show');
    document.getElementById('error').classList.remove('show');
    document.getElementById('originSuggestions').classList.remove('show');
    document.getElementById('destinationSuggestions').classList.remove('show');
    
    originCoords = null;
    destinationCoords = null;
    
    if (originMarker) map.removeLayer(originMarker);
    if (destinationMarker) map.removeLayer(destinationMarker);
    if (routeLayer) map.removeLayer(routeLayer);
    
    map.setView([20, 0], 2);
}

// Event listeners
const debouncedOriginSearch = debounce((query) => {
    searchLocation(query, 'originSuggestions');
}, 500);

const debouncedDestinationSearch = debounce((query) => {
    searchLocation(query, 'destinationSuggestions');
}, 500);

document.getElementById('origin').addEventListener('input', function(e) {
    debouncedOriginSearch(e.target.value);
});

document.getElementById('destination').addEventListener('input', function(e) {
    debouncedDestinationSearch(e.target.value);
});

document.getElementById('origin').addEventListener('keypress', function(e) {
    if (e.key === 'Enter') calculateDistance();
});

document.getElementById('destination').addEventListener('keypress', function(e) {
    if (e.key === 'Enter') calculateDistance();
});

// Close suggestions when clicking outside
document.addEventListener('click', function(e) {
    if (!e.target.closest('.input-group')) {
        document.getElementById('originSuggestions').classList.remove('show');
        document.getElementById('destinationSuggestions').classList.remove('show');
    }
});

// Initialize map on load
window.onload = initMap;