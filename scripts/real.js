(function registerRealModule() {
    const App = window.ContourApp;
    const { $, getGridRange, renderContourCanvas } = App.shared;

    function initReal() {
        const realRefs = {
            searchInput: $("real-search-input"),
            searchButton: $("real-search-button"),
            searchResults: $("real-search-results"),
            areaSize: $("real-area-size"),
            contourInterval: $("real-contour-interval"),
            intervalValue: $("real-interval-value"),
            contourCanvas: $("real-contour-canvas"),
            locationText: $("real-location-text"),
            rangeText: $("real-range-text"),
            centerText: $("real-center-text"),
            statusText: $("real-status-text")
        };

        const realState = {
            map: null,
            marker: null,
            rectangle: null,
            grid: null,
            mapReady: false,
            loading: false,
            cache: new Map(),
            lastRequestedAt: 0
        };

        function setRealStatus(text) {
            realRefs.statusText.textContent = text;
        }

        function updateRealIntervalLabel() {
            realRefs.intervalValue.textContent = `${realRefs.contourInterval.value}m`;
        }

        function ensureRealMapReady() {
            if (realState.mapReady) return;

            realState.map = L.map("real-map", {
                zoomControl: true
            }).setView([36.35, 127.8], 7);

            L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            }).addTo(realState.map);

            realState.map.on("click", (event) => {
                loadRealTerrain(event.latlng.lat, event.latlng.lng, "지도에서 선택한 지점");
            });

            realState.mapReady = true;
        }

        function invalidateMapSize() {
            if (!realState.mapReady) return;
            realState.map.invalidateSize();
        }

        function updateRealSummary(grid, label) {
            const { min, max } = getGridRange(grid);
            const center = grid[Math.floor(grid.length / 2)][Math.floor(grid[0].length / 2)];
            realRefs.locationText.textContent = label;
            realRefs.rangeText.textContent = `${Math.round(max)}m / ${Math.round(min)}m`;
            realRefs.centerText.textContent = `${Math.round(center)}m`;
        }

        function drawRealMapSelection(lat, lon, latRadius, lonRadius, label) {
            const bounds = [
                [lat - latRadius, lon - lonRadius],
                [lat + latRadius, lon + lonRadius]
            ];

            if (!realState.marker) {
                realState.marker = L.marker([lat, lon]).addTo(realState.map);
            } else {
                realState.marker.setLatLng([lat, lon]);
            }

            if (!realState.rectangle) {
                realState.rectangle = L.rectangle(bounds, {
                    color: "#0f766e",
                    weight: 2,
                    fillColor: "#0f766e",
                    fillOpacity: 0.08
                }).addTo(realState.map);
            } else {
                realState.rectangle.setBounds(bounds);
            }

            realState.marker.bindPopup(label).openPopup();
        }

        async function loadRealTerrain(lat, lon, label) {
            ensureRealMapReady();

            try {
                if (realState.loading) {
                    setRealStatus("이미 다른 위치를 불러오는 중입니다. 잠시만 기다려 주세요.");
                    return;
                }

                setRealStatus("실제 고도 자료를 불러오는 중입니다...");
                const areaKm = Number(realRefs.areaSize.value);
                const cacheKey = `${lat.toFixed(4)}:${lon.toFixed(4)}:${areaKm}`;
                const now = Date.now();

                if (now - realState.lastRequestedAt < 800) {
                    setRealStatus("연속 클릭이 너무 빠릅니다. 잠깐 뒤 다시 선택해 주세요.");
                    return;
                }
                realState.lastRequestedAt = now;

                if (realState.cache.has(cacheKey)) {
                    const cachedGrid = realState.cache.get(cacheKey);
                    renderContourCanvas(realRefs.contourCanvas, cachedGrid, {
                        interval: Number(realRefs.contourInterval.value),
                        title: "실제 지형 등고선"
                    });
                    updateRealSummary(cachedGrid, `${label} (${lat.toFixed(4)}, ${lon.toFixed(4)})`);

                    const halfMeters = (areaKm * 1000) / 2;
                    const latRadius = halfMeters / 111320;
                    const lonRadius =
                        halfMeters /
                        (111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
                    drawRealMapSelection(lat, lon, latRadius, lonRadius, label);
                    realState.map.setView([lat, lon], areaKm <= 2 ? 12 : areaKm <= 4 ? 11 : 10);
                    realState.grid = cachedGrid;
                    setRealStatus("방금 불러온 같은 범위라서 저장된 결과를 바로 보여줍니다.");
                    return;
                }

                realState.loading = true;
                const halfMeters = (areaKm * 1000) / 2;
                const latRadius = halfMeters / 111320;
                const lonRadius = halfMeters / (111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
                const gridSize = 10;
                const latitudes = [];
                const longitudes = [];

                for (let row = 0; row < gridSize; row += 1) {
                    const rowT = row / (gridSize - 1);
                    const sampleLat = lat + latRadius - rowT * latRadius * 2;
                    for (let col = 0; col < gridSize; col += 1) {
                        const colT = col / (gridSize - 1);
                        const sampleLon = lon - lonRadius + colT * lonRadius * 2;
                        latitudes.push(sampleLat.toFixed(6));
                        longitudes.push(sampleLon.toFixed(6));
                    }
                }

                const url =
                    `https://api.open-meteo.com/v1/elevation?latitude=${latitudes.join(",")}` +
                    `&longitude=${longitudes.join(",")}`;
                const response = await fetch(url);
                if (!response.ok) {
                    throw new Error(`고도 API 응답 실패 (${response.status})`);
                }

                const data = await response.json();
                if (!data.elevation || data.elevation.length !== gridSize * gridSize) {
                    throw new Error("고도 데이터 형식이 예상과 다릅니다.");
                }

                const grid = [];
                for (let row = 0; row < gridSize; row += 1) {
                    const start = row * gridSize;
                    grid.push(data.elevation.slice(start, start + gridSize));
                }

                realState.cache.set(cacheKey, grid);
                realState.grid = grid;
                renderContourCanvas(realRefs.contourCanvas, grid, {
                    interval: Number(realRefs.contourInterval.value),
                    title: "실제 지형 등고선"
                });
                updateRealSummary(grid, `${label} (${lat.toFixed(4)}, ${lon.toFixed(4)})`);
                drawRealMapSelection(lat, lon, latRadius, lonRadius, label);
                realState.map.setView([lat, lon], areaKm <= 2 ? 12 : areaKm <= 4 ? 11 : 10);
                setRealStatus(`${label} 주변 ${areaKm}km 범위의 실제 고도를 바탕으로 등고선을 만들었습니다.`);
            } catch (error) {
                console.error(error);
                setRealStatus("실제 지형을 불러오지 못했습니다. 인터넷 연결이나 API 응답 상태를 확인해 주세요.");
            } finally {
                realState.loading = false;
            }
        }

        function renderSearchResults(results) {
            realRefs.searchResults.innerHTML = "";

            if (!results.length) {
                const empty = document.createElement("p");
                empty.className = "sheet-subcopy";
                empty.textContent = "검색 결과가 없습니다.";
                realRefs.searchResults.appendChild(empty);
                return;
            }

            results.forEach((place) => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "search-result-button";
                button.innerHTML = `
                    <strong>${place.name}</strong>
                    <span>${[place.admin1, place.country].filter(Boolean).join(" · ")}</span>
                `;
                button.addEventListener("click", () => {
                    loadRealTerrain(place.latitude, place.longitude, place.name);
                });
                realRefs.searchResults.appendChild(button);
            });
        }

        async function searchRealPlace() {
            const query = realRefs.searchInput.value.trim();
            if (!query) {
                setRealStatus("먼저 지역 이름을 입력해 주세요.");
                return;
            }

            try {
                setRealStatus("장소를 검색하는 중입니다...");
                const url =
                    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}` +
                    "&count=5&language=ko&format=json";
                const response = await fetch(url);
                if (!response.ok) {
                    throw new Error(`검색 API 응답 실패 (${response.status})`);
                }
                const data = await response.json();
                renderSearchResults(data.results || []);
                setRealStatus("검색 결과를 눌러 실제 지형을 불러오세요.");
            } catch (error) {
                console.error(error);
                setRealStatus("장소를 검색하지 못했습니다. 잠시 후 다시 시도해 주세요.");
            }
        }

        realRefs.searchButton.addEventListener("click", searchRealPlace);
        realRefs.searchInput.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                searchRealPlace();
            }
        });

        realRefs.contourInterval.addEventListener("input", () => {
            updateRealIntervalLabel();
            if (realState.grid) {
                renderContourCanvas(realRefs.contourCanvas, realState.grid, {
                    interval: Number(realRefs.contourInterval.value),
                    title: "실제 지형 등고선"
                });
            }
        });

        document.querySelectorAll("[data-real-preset]").forEach((button) => {
            button.addEventListener("click", () => {
                loadRealTerrain(Number(button.dataset.lat), Number(button.dataset.lon), button.textContent);
            });
        });

        updateRealIntervalLabel();

        return {
            activate() {
                ensureRealMapReady();
                window.setTimeout(invalidateMapSize, 80);
            },
            invalidateMapSize
        };
    }

    App.real = { initReal };
})();
