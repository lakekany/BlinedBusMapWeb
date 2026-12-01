
// ========================================
// 1. 기본 설정
// ========================================

let apiKey = sessionStorage.getItem("ors_api_key") || "";

let currentPosition = null;
let currentMarker = null;
let accuracyCircle = null;
let destinationMarker = null;
let routeLayer = null;
let fontSize = 16;
let lastMessage = "";
let firstLocation = true;

const $ = id => document.getElementById(id);

// ========================================
// ========================================
// 1. 기본 설정
// ========================================

const API_BASE = "https://api.heigit.org";

let apiKey = sessionStorage.getItem("ors_api_key") || "";

let currentPosition = null;
let currentMarker = null;
let accuracyCircle = null;
let destinationMarker = null;
let routeLayer = null;
let fontSize = 16;
let lastMessage = "";
let firstLocation = true;
let searchResults = [];

const $ = id => document.getElementById(id);

// ========================================
// 2. 지도 생성
// ========================================

const map = L.map("map", {
    zoomControl: false,
    keyboard: false
}).setView([37.5665, 126.9780], 15);

L.tileLayer(
    "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors"
    }
).addTo(map);

// ========================================
// 3. 음성 안내
// ========================================

function speak(message) {
    if (!("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();

    const speech = new SpeechSynthesisUtterance(message);

    speech.lang = "ko-KR";
    speech.rate = 0.95;
    speech.pitch = 1;
    speech.volume = 1;

    window.speechSynthesis.speak(speech);
}

function announce(message) {
    lastMessage = message;
    $("status").textContent = message;
    speak(message);
}

$("repeatBtn").onclick = () => {
    speak(lastMessage || $("status").textContent);
};

// ========================================
// 4. API 키 설정
// ========================================

function getApiKey() {
    if (!apiKey) {
        apiKey = (
            prompt("OpenRouteService API 키를 입력하세요.") || ""
        ).trim();

        if (apiKey) {
            sessionStorage.setItem("ors_api_key", apiKey);
        }
    }

    if (!apiKey) {
        throw new Error("API 키가 입력되지 않았습니다.");
    }

    return apiKey;
}

// API 응답 오류 확인

async function checkResponse(response) {
    if (response.ok) return;

    if (response.status === 401 ||
        response.status === 403) {

        apiKey = "";
        sessionStorage.removeItem("ors_api_key");

        throw new Error(
            "API 인증 오류입니다. 다시 검색하여 API 키를 입력해주세요."
        );
    }

    if (response.status === 429) {
        throw new Error("API 사용량을 초과했습니다.");
    }

    if (response.status === 410) {
        throw new Error("폐쇄된 API 주소입니다.");
    }

    const detail = await response.text();

    console.error("API 응답:", detail);

    throw new Error("API 오류: " + response.status);
}

// ========================================
// 5. 현재 위치 표시
// ========================================

function updateLocation(position) {
    const lat = position.coords.latitude;
    const lng = position.coords.longitude;
    const accuracy = position.coords.accuracy;

    currentPosition = {
        lat: lat,
        lng: lng,
        accuracy: accuracy
    };

    if (!currentMarker) {
        currentMarker = L.circleMarker([lat, lng], {
            radius: 9,
            color: "#ffffff",
            weight: 3,
            fillColor: "#1565ff",
            fillOpacity: 1
        }).addTo(map);

        accuracyCircle = L.circle([lat, lng], {
            radius: accuracy,
            color: "#1565ff",
            weight: 1,
            fillOpacity: 0.12
        }).addTo(map);

    } else {
        currentMarker.setLatLng([lat, lng]);
        accuracyCircle.setLatLng([lat, lng]);
        accuracyCircle.setRadius(accuracy);
    }

    if (firstLocation) {
        map.setView([lat, lng], 17);
        firstLocation = false;

        $("status").textContent =
            "현재 위치를 확인했습니다. 목적지를 입력해주세요.";
    }
}

function locationError(error) {
    currentPosition = null;

    if (currentMarker) {
        map.removeLayer(currentMarker);
        currentMarker = null;
    }

    if (accuracyCircle) {
        map.removeLayer(accuracyCircle);
        accuracyCircle = null;
    }

    $("status").textContent =
        "현재 위치를 확인할 수 없습니다. 위치 권한을 확인해주세요.";

    console.error(error);
}

if ("geolocation" in navigator) {
    navigator.geolocation.watchPosition(
        updateLocation,
        locationError,
        {
            enableHighAccuracy: true,
            maximumAge: 5000,
            timeout: 20000
        }
    );
}

$("locationBtn").onclick = () => {
    if (!currentPosition) {
        announce("아직 현재 위치를 확인하지 못했습니다.");
        return;
    }

    map.setView([
        currentPosition.lat,
        currentPosition.lng
    ], 17);

    announce(
        "현재 위치를 표시했습니다. 위치 오차는 약 " +
        Math.round(currentPosition.accuracy) +
        "미터입니다."
    );
};

// ========================================
// 6. 목적지 검색
// ========================================

async function searchDestination() {
    const destination = $("destination").value.trim();

    if (!destination) {
        announce("목적지를 입력해주세요.");
        return;
    }

    $("results").replaceChildren();
    searchResults = [];

    try {
        const key = getApiKey();

        announce(destination + "을 검색합니다.");

        const params = new URLSearchParams({
            api_key: key,
            text: destination,
            "boundary.country": "KR",
            size: "5"
        });

        if (currentPosition) {
            params.set(
                "focus.point.lat",
                currentPosition.lat
            );

            params.set(
                "focus.point.lon",
                currentPosition.lng
            );
        }

        // 새로운 목적지 검색 API 주소

        const response = await fetch(
            API_BASE + "/pelias/v1/search?" +
            params.toString()
        );

        await checkResponse(response);

        const data = await response.json();

        if (!data.features || data.features.length === 0) {
            announce(
                "검색 결과가 없습니다. 정확한 주소나 장소 이름을 입력해주세요."
            );
            return;
        }

        const names = [];

        data.features.forEach((feature, index) => {
            const [lng, lat] = feature.geometry.coordinates;

            const name =
                feature.properties.label ||
                feature.properties.name ||
                destination;

            searchResults.push({
                lat: lat,
                lng: lng,
                name: name
            });

            names.push((index + 1) + "번, " + name);

            const button = document.createElement("button");

            button.textContent =
                (index + 1) + ". " + name;

            button.onclick = () => {
                calculateRoute(lat, lng, name);
            };

            $("results").appendChild(button);
        });

        announce(
            "검색 결과 " + data.features.length +
            "개입니다. " + names.join(". ") +
            ". 원하는 목적지 번호를 말씀하거나 선택해주세요."
        );

        $("results").firstElementChild?.focus();

    } catch (error) {
        announce(
            "목적지 검색에 실패했습니다. " +
            error.message
        );

        console.error(error);
    }
}

$("searchBox").addEventListener("submit", event => {
    event.preventDefault();
    searchDestination();
});

// ========================================
// 7. 도보 길 찾기
// ========================================

async function calculateRoute(lat, lng, name) {

    if (!currentPosition) {
        announce("현재 위치를 먼저 확인해주세요.");
        return;
    }

    if (currentPosition.accuracy > 100) {
        announce(
            "현재 위치의 오차가 너무 큽니다. " +
            "위치가 정확해진 후 다시 시도해주세요."
        );
        return;
    }

    try {
        const key = getApiKey();

        $("results").replaceChildren();
        searchResults = [];

        announce(name + "까지 도보 경로를 계산합니다.");

        // 새로운 도보 길 찾기 API 주소

        const response = await fetch(
            API_BASE +
            "/openrouteservice/v2/directions/foot-walking/geojson",
            {
                method: "POST",

                headers: {
                    "Authorization": key,
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    coordinates: [
                        [
                            currentPosition.lng,
                            currentPosition.lat
                        ],
                        [lng, lat]
                    ],
                    language: "ko",
                    instructions: true
                })
            }
        );

        await checkResponse(response);

        const data = await response.json();

        if (!data.features?.length) {
            throw new Error("이동 가능한 경로가 없습니다.");
        }

        if (routeLayer) {
            map.removeLayer(routeLayer);
        }

        if (destinationMarker) {
            map.removeLayer(destinationMarker);
        }

        routeLayer = L.geoJSON(data, {
            style: {
                color: "#145be0",
                weight: 7,
                opacity: 0.9
            }
        }).addTo(map);

        destinationMarker = L.marker([lat, lng]).addTo(map);

        const popup = document.createElement("span");
        popup.textContent = name;

        destinationMarker.bindPopup(popup);

        map.fitBounds(routeLayer.getBounds(), {
            paddingTopLeft: [25, 100],
            paddingBottomRight: [75, 160],
            maxZoom: 18
        });

        const properties = data.features[0].properties;

        const distance = properties.summary.distance;
        const duration = properties.summary.duration;

        const minutes = Math.max(
            1,
            Math.ceil(duration / 60)
        );

        const distanceText = distance >= 1000
            ? (distance / 1000).toFixed(1) + "킬로미터"
            : Math.round(distance) + "미터";

        const steps = properties.segments
            .flatMap(segment => segment.steps);

        const firstInstruction =
            steps[0]?.instruction || "";

        announce(
            name + "까지 도보 거리 " +
            distanceText +
            ", 예상 소요 시간은 " +
            minutes + "분입니다. " +
            firstInstruction
        );

        const detailButton = document.createElement("button");

        detailButton.textContent = "전체 이동 경로 듣기";

        detailButton.onclick = () => {
            speak(
                steps.map(step => step.instruction)
                     .join(". ")
            );
        };

        $("results").appendChild(detailButton);

    } catch (error) {
        announce(
            "길 찾기에 실패했습니다. " +
            error.message
        );

        console.error(error);
    }
}

// ========================================
// 8. 음성 인식
// ========================================

const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

let listening = false;

$("micBtn").onclick = () => {

    if (!SpeechRecognition) {
        announce(
            "이 브라우저는 음성인식을 지원하지 않습니다."
        );
        return;
    }

    if (listening) return;

    window.speechSynthesis?.cancel();

    const recognition = new SpeechRecognition();

    recognition.lang = "ko-KR";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
        listening = true;

        $("micBtn").classList.add("listening");

        $("status").textContent =
            "목적지 또는 검색 결과 번호를 말씀해주세요.";
    };

    recognition.onresult = event => {
        const text = event.results[0][0].transcript.trim();

        // 숫자 및 한국어 번호 인식

        const numberWords = {
            "일번": 1,
            "이번": 2,
            "삼번": 3,
            "사번": 4,
            "오번": 5,
            "첫번째": 1,
            "두번째": 2,
            "세번째": 3,
            "네번째": 4,
            "다섯번째": 5
        };

        const normalized = text.replace(/[\s.!?]/g, "");

        const numberMatch = normalized.match(/^([1-5])번?$/);

        const selectedNumber = numberMatch
            ? Number(numberMatch[1])
            : numberWords[normalized];

        if (selectedNumber && searchResults.length > 0) {

            const result = searchResults[selectedNumber - 1];

            if (result) {
                calculateRoute(
                    result.lat,
                    result.lng,
                    result.name
                );
            } else {
                announce("해당 번호의 검색 결과가 없습니다.");
            }

            return;
        }

        if (normalized.includes("다시듣기")) {
            speak(lastMessage);
            return;
        }

        if (normalized === "현재위치") {
            $("locationBtn").click();
            return;
        }

        if (normalized === "고대비") {
            $("contrastBtn").click();
            return;
        }

        if (normalized === "글자크게") {
            $("increaseBtn").click();
            return;
        }

        if (normalized === "글자작게") {
            $("decreaseBtn").click();
            return;
        }

        $("destination").value = text
            .replace(/까지 안내해\s*줘[요.]?$/, "")
            .replace(/까지 가고 싶어[요.]?$/, "")
            .trim();

        searchDestination();
    };

    recognition.onerror = () => {
        announce(
            "음성인식에 실패했습니다. 다시 시도해주세요."
        );
    };

    recognition.onend = () => {
        listening = false;
        $("micBtn").classList.remove("listening");
    };

    try {
        recognition.start();

    } catch (error) {
        announce("마이크를 실행할 수 없습니다.");
    }
};

// ========================================
// 9. 고대비 기능
// ========================================

$("contrastBtn").onclick = () => {

    const enabled = document.body.classList.toggle(
        "high-contrast"
    );

    $("contrastBtn").setAttribute(
        "aria-pressed",
        String(enabled)
    );

    announce(
        enabled
            ? "고대비 모드를 켰습니다."
            : "고대비 모드를 껐습니다."
    );
};

// ========================================
// 10. 글자 크기 조절
// ========================================

function changeFontSize(amount) {

    fontSize = Math.min(
        30,
        Math.max(14, fontSize + amount)
    );

    document.documentElement.style.setProperty(
        "--font-size",
        fontSize + "px"
    );

    announce(
        "글자 크기를 " + fontSize + "으로 변경했습니다."
    );
}

$("increaseBtn").onclick = () => changeFontSize(2);
$("decreaseBtn").onclick = () => changeFontSize(-2);

// 2. 지도 생성
// ========================================

const map = L.map("map", {
    zoomControl: false,
    keyboard: false
}).setView([37.5665, 126.9780], 15);

L.tileLayer(
    "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors"
    }
).addTo(map);

// ========================================
// 3. 음성 안내
// ========================================

function speak(message) {
    if (!("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();

    const speech = new SpeechSynthesisUtterance(message);

    speech.lang = "ko-KR";
    speech.rate = 0.95;
    speech.pitch = 1;
    speech.volume = 1;

    window.speechSynthesis.speak(speech);
}

function announce(message) {
    lastMessage = message;
    $("status").textContent = message;
    speak(message);
}

$("repeatBtn").onclick = () => {
    speak(lastMessage || $("status").textContent);
};

// ========================================
// 4. API 키 설정
// ========================================

function getApiKey() {
    if (!apiKey) {
        apiKey = (
            prompt("OpenRouteService API 키를 입력하세요.") || ""
        ).trim();

        if (apiKey) {
            sessionStorage.setItem("ors_api_key", apiKey);
        }
    }

    if (!apiKey) {
        throw new Error("API 키가 입력되지 않았습니다.");
    }

    return apiKey;
}

// ========================================
// 5. 현재 위치 표시
// ========================================

function updateLocation(position) {
    const lat = position.coords.latitude;
    const lng = position.coords.longitude;
    const accuracy = position.coords.accuracy;

    currentPosition = {
        lat: lat,
        lng: lng,
        accuracy: accuracy
    };

    if (!currentMarker) {
        currentMarker = L.circleMarker([lat, lng], {
            radius: 9,
            color: "#ffffff",
            weight: 3,
            fillColor: "#1565ff",
            fillOpacity: 1
        }).addTo(map);

        accuracyCircle = L.circle([lat, lng], {
            radius: accuracy,
            color: "#1565ff",
            weight: 1,
            fillOpacity: 0.12
        }).addTo(map);

    } else {
        currentMarker.setLatLng([lat, lng]);
        accuracyCircle.setLatLng([lat, lng]);
        accuracyCircle.setRadius(accuracy);
    }

    if (firstLocation) {
        map.setView([lat, lng], 17);
        firstLocation = false;

        $("status").textContent =
            "현재 위치를 확인했습니다. 목적지를 입력해주세요.";
    }
}

function locationError(error) {
    if (!currentPosition) {
        $("status").textContent =
            "현재 위치를 확인할 수 없습니다. 위치 권한을 확인해주세요.";
    }

    console.error(error);
}

if ("geolocation" in navigator) {
    navigator.geolocation.watchPosition(
        updateLocation,
        locationError,
        {
            enableHighAccuracy: true,
            maximumAge: 5000,
            timeout: 20000
        }
    );
}

$("locationBtn").onclick = () => {
    if (!currentPosition) {
        announce("아직 현재 위치를 확인하지 못했습니다.");
        return;
    }

    map.setView([
        currentPosition.lat,
        currentPosition.lng
    ], 17);

    announce(
        "현재 위치를 표시했습니다. 위치 오차는 약 " +
        Math.round(currentPosition.accuracy) +
        "미터입니다."
    );
};

// ========================================
// 6. 목적지 검색
// ========================================

async function searchDestination() {
    const destination = $("destination").value.trim();

    if (!destination) {
        announce("목적지를 입력해주세요.");
        return;
    }

    $("results").replaceChildren();

    try {
        const key = getApiKey();

        announce(destination + "을 검색합니다.");

        const params = new URLSearchParams({
            api_key: key,
            text: destination,
            "boundary.country": "KR",
            size: "5"
        });

        if (currentPosition) {
            params.set(
                "focus.point.lat",
                currentPosition.lat
            );

            params.set(
                "focus.point.lon",
                currentPosition.lng
            );
        }

        const response = await fetch(
            "https://api.openrouteservice.org/geocode/search?" +
            params.toString()
        );

        if (!response.ok) {
            throw new Error("검색 오류: " + response.status);
        }

        const data = await response.json();

        if (!data.features || data.features.length === 0) {
            announce(
                "검색 결과가 없습니다. 정확한 주소나 장소 이름을 입력해주세요."
            );
            return;
        }

        const names = [];

        data.features.forEach((feature, index) => {
            const [lng, lat] = feature.geometry.coordinates;

            const name =
                feature.properties.label ||
                feature.properties.name ||
                destination;

            names.push((index + 1) + "번, " + name);

            const button = document.createElement("button");

            button.textContent =
                (index + 1) + ". " + name;

            button.onclick = () => {
                calculateRoute(lat, lng, name);
            };

            $("results").appendChild(button);
        });

        announce(
            "검색 결과 " + data.features.length +
            "개입니다. " + names.join(". ") +
            ". 원하는 목적지를 선택해주세요."
        );

        $("results").firstElementChild?.focus();

    } catch (error) {
        announce("목적지 검색에 실패했습니다. " + error.message);
        console.error(error);
    }
}

$("searchBox").addEventListener("submit", event => {
    event.preventDefault();
    searchDestination();
});

// ========================================
// 7. 도보 길 찾기
// ========================================

async function calculateRoute(lat, lng, name) {

    if (!currentPosition) {
        announce("현재 위치를 먼저 확인해주세요.");
        return;
    }

    if (currentPosition.accuracy > 100) {
        announce(
            "현재 위치의 오차가 너무 큽니다. " +
            "위치가 정확해진 후 다시 시도해주세요."
        );
        return;
    }

    try {
        const key = getApiKey();

        $("results").replaceChildren();

        announce(name + "까지 도보 경로를 계산합니다.");

        const response = await fetch(
            "https://api.openrouteservice.org/v2/directions/foot-walking/geojson",
            {
                method: "POST",

                headers: {
                    "Authorization": key,
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    coordinates: [
                        [
                            currentPosition.lng,
                            currentPosition.lat
                        ],
                        [lng, lat]
                    ],
                    language: "ko",
                    instructions: true
                })
            }
        );

        if (!response.ok) {
            throw new Error("경로 탐색 오류: " + response.status);
        }

        const data = await response.json();

        if (!data.features?.length) {
            throw new Error("이동 가능한 경로가 없습니다.");
        }

        if (routeLayer) {
            map.removeLayer(routeLayer);
        }

        if (destinationMarker) {
            map.removeLayer(destinationMarker);
        }

        routeLayer = L.geoJSON(data, {
            style: {
                color: "#145be0",
                weight: 7,
                opacity: 0.9
            }
        }).addTo(map);

        destinationMarker = L.marker([lat, lng]).addTo(map);

        const popup = document.createElement("span");
        popup.textContent = name;

        destinationMarker.bindPopup(popup);

        map.fitBounds(routeLayer.getBounds(), {
            paddingTopLeft: [25, 100],
            paddingBottomRight: [75, 160],
            maxZoom: 18
        });

        const properties = data.features[0].properties;

        const distance = properties.summary.distance;
        const duration = properties.summary.duration;

        const minutes = Math.max(
            1,
            Math.ceil(duration / 60)
        );

        const distanceText = distance >= 1000
            ? (distance / 1000).toFixed(1) + "킬로미터"
            : Math.round(distance) + "미터";

        const steps = properties.segments
            .flatMap(segment => segment.steps);

        const firstInstruction =
            steps[0]?.instruction || "";

        announce(
            name + "까지 도보 거리 " +
            distanceText +
            ", 예상 소요 시간은 " +
            minutes + "분입니다. " +
            firstInstruction
        );

        // 전체 이동 지시를 확인하는 버튼

        const detailButton = document.createElement("button");

        detailButton.textContent = "전체 이동 경로 듣기";

        detailButton.onclick = () => {
            speak(
                steps.map(step => step.instruction)
                     .join(". ")
            );
        };

        $("results").appendChild(detailButton);

    } catch (error) {
        announce("길 찾기에 실패했습니다. " + error.message);
        console.error(error);
    }
}

// ========================================
// 8. 음성 인식
// ========================================

const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

let listening = false;

$("micBtn").onclick = () => {

    if (!SpeechRecognition) {
        announce(
            "이 브라우저는 음성인식을 지원하지 않습니다."
        );
        return;
    }

    if (listening) return;

    window.speechSynthesis?.cancel();

    const recognition = new SpeechRecognition();

    recognition.lang = "ko-KR";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
        listening = true;

        $("micBtn").classList.add("listening");
        $("status").textContent = "목적지를 말씀해주세요.";
    };

    recognition.onresult = event => {
        const text = event.results[0][0].transcript.trim();

        // 검색 결과 번호를 음성으로 선택
        const number = text.match(/^([1-5])\s*번?$/);

        if (number) {
            const buttons = $("results").querySelectorAll("button");
            const button = buttons[Number(number[1]) - 1];

            if (button) {
                button.click();
                return;
            }
        }

        if (text.includes("다시 듣기")) {
            speak(lastMessage);
            return;
        }

        if (text === "현재 위치") {
            $("locationBtn").click();
            return;
        }

        $("destination").value = text
            .replace(/까지 안내해\s*줘[요.]?$/, "")
            .replace(/까지 가고 싶어[요.]?$/, "")
            .trim();

        searchDestination();
    };

    recognition.onerror = () => {
        announce("음성인식에 실패했습니다. 다시 시도해주세요.");
    };

    recognition.onend = () => {
        listening = false;
        $("micBtn").classList.remove("listening");
    };

    try {
        recognition.start();
    } catch (error) {
        announce("마이크를 실행할 수 없습니다.");
    }
};

// ========================================
// 9. 고대비 기능
// ========================================

$("contrastBtn").onclick = () => {

    const enabled = document.body.classList.toggle(
        "high-contrast"
    );

    $("contrastBtn").setAttribute(
        "aria-pressed",
        String(enabled)
    );

    announce(
        enabled
            ? "고대비 모드를 켰습니다."
            : "고대비 모드를 껐습니다."
    );
};

// ========================================
// 10. 글자 크기 조절
// ========================================

function changeFontSize(amount) {

    fontSize = Math.min(
        30,
        Math.max(14, fontSize + amount)
    );

    document.documentElement.style.setProperty(
        "--font-size",
        fontSize + "px"
    );

    announce("글자 크기를 " + fontSize + "으로 변경했습니다.");
}

$("increaseBtn").onclick = () => changeFontSize(2);
$("decreaseBtn").onclick = () => changeFontSize(-2);
