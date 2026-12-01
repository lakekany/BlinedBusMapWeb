
(() => {
    "use strict";

    // 중복 실행 방지

    if (window.busGuideInitialized) return;
    window.busGuideInitialized = true;

    const $ = id => document.getElementById(id);

    const API_BASE = "https://api.heigit.org";

    let accessToken = "";
    let map = null;
    let position = null;
    let userMarker = null;
    let accuracyCircle = null;
    let destinationMarker = null;
    let routeLayer = null;
    let choices = [];
    let fontSize = 16;
    let lastMessage = "";
    let recognition = null;
    let listening = false;
    let busy = false;
    let firstLocation = true;

    // ========================================
    // 1. 음성 안내
    // ========================================

    function speak(message) {
        if (!window.speechSynthesis) return;

        window.speechSynthesis.cancel();

        const voice =
            new SpeechSynthesisUtterance(message);

        voice.lang = "ko-KR";
        voice.rate = 0.95;
        voice.volume = 1;

        window.speechSynthesis.speak(voice);
    }

    function announce(message) {
        lastMessage = message;
        $("status").textContent = message;
        speak(message);
    }

    $("repeatBtn").onclick = () => {
        speak(
            lastMessage ||
            $("status").textContent
        );
    };

    // ========================================
    // 2. API 키 설정
    // ========================================

    function setApiKey() {

        const value = prompt(
            "발급받은 OpenRouteService API 키를 입력하세요."
        );

        if (value === null) return false;

        accessToken = value.trim();

        if (!accessToken) {
            announce("API 키가 입력되지 않았습니다.");
            return false;
        }

        announce("API 키를 설정했습니다.");
        return true;
    }

    $("keyBtn").onclick = setApiKey;

    function getApiKey() {
        if (!accessToken && !setApiKey()) {
            throw new Error("API 키를 설정해주세요.");
        }

        return accessToken;
    }

    // ========================================
    // 3. 접근성 기능
    // ========================================

    $("contrastBtn").onclick = () => {

        const enabled =
            document.body.classList.toggle(
                "high-contrast"
            );

        $("contrastBtn").setAttribute(
            "aria-pressed",
            String(enabled)
        );

        if (routeLayer) {
            routeLayer.setStyle({
                color: enabled ? "#ffff00" : "#145be0"
            });
        }

        announce(
            enabled
                ? "고대비 모드를 켰습니다."
                : "고대비 모드를 껐습니다."
        );
    };

    function changeFont(amount) {

        fontSize = Math.max(
            14,
            Math.min(30, fontSize + amount)
        );

        document.documentElement.style.setProperty(
            "--font-size",
            fontSize + "px"
        );

        announce(
            "글자 크기를 " + fontSize + "으로 변경했습니다."
        );
    }

    $("largeBtn").onclick = () => changeFont(2);
    $("smallBtn").onclick = () => changeFont(-2);

    // ========================================
    // 4. 지도 생성
    // ========================================

    function initMap() {

        if (typeof L === "undefined") {
            throw new Error(
                "Leaflet 지도 프로그램을 불러오지 못했습니다."
            );
        }

        map = L.map("map", {
            zoomControl: false
        }).setView(
            [37.5665, 126.9780],
            15
        );

        L.tileLayer(
            "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
            {
                maxZoom: 19,
                attribution:
                    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            }
        ).addTo(map);
    }

    // ========================================
    // 5. GPS 위치 확인
    // ========================================

    function updatePosition(data) {

        position = {
            lat: data.coords.latitude,
            lng: data.coords.longitude,
            accuracy: data.coords.accuracy,
            timestamp: data.timestamp
        };

        if (!map) return;

        const point = [
            position.lat,
            position.lng
        ];

        if (!userMarker) {

            userMarker = L.circleMarker(
                point,
                {
                    radius: 10,
                    color: "#ffffff",
                    weight: 3,
                    fillColor: "#1565ff",
                    fillOpacity: 1
                }
            ).addTo(map);

            accuracyCircle = L.circle(
                point,
                {
                    radius: position.accuracy,
                    color: "#1565ff",
                    fillOpacity: 0.1
                }
            ).addTo(map);

        } else {

            userMarker.setLatLng(point);

            accuracyCircle.setLatLng(point);

            accuracyCircle.setRadius(
                position.accuracy
            );
        }

        if (firstLocation) {

            firstLocation = false;

            map.setView(point, 16);

            if (!busy && !lastMessage) {
                $("status").textContent =
                    "현재 위치를 확인했습니다. 목적지를 입력해주세요.";
            }
        }
    }

    function initLocation() {

        if (!navigator.geolocation) {
            $("status").textContent =
                "이 브라우저는 GPS를 지원하지 않습니다.";
            return;
        }

        navigator.geolocation.watchPosition(

            updatePosition,

            error => {

                position = null;

                if (map && userMarker) {
                    map.removeLayer(userMarker);
                    userMarker = null;
                }

                if (map && accuracyCircle) {
                    map.removeLayer(accuracyCircle);
                    accuracyCircle = null;
                }

                console.error(
                    "GPS 오류:",
                    error.message
                );

                if (!busy) {
                    $("status").textContent =
                        "현재 위치를 확인할 수 없습니다. 위치 권한을 확인해주세요.";
                }
            },

            {
                enableHighAccuracy: true,
                maximumAge: 5000,
                timeout: 20000
            }
        );
    }

    $("locationBtn").onclick = () => {

        if (!position) {
            announce(
                "현재 위치를 확인하지 못했습니다."
            );
            return;
        }

        if (map) {
            map.setView(
                [position.lat, position.lng],
                17
            );
        }

        announce(
            "현재 위치를 확인했습니다. 위치 오차는 약 " +
            Math.round(position.accuracy) +
            "미터입니다."
        );
    };

    // ========================================
    // 6. API 요청 및 오류 처리
    // ========================================

    async function request(url, options = {}) {

        let response;

        try {
            response = await fetch(url, options);
        } catch (error) {

            throw new Error(
                "API 서버에 연결하지 못했습니다. 네트워크 또는 CORS 문제일 수 있습니다."
            );
        }

        if (response.status === 401 ||
            response.status === 403) {

            accessToken = "";

            throw new Error(
                "API 인증에 실패했습니다. API 키를 다시 설정해주세요."
            );
        }

        if (response.status === 429) {
            throw new Error(
                "무료 API 사용량을 초과했습니다."
            );
        }

        if (!response.ok) {
            throw new Error(
                "API 서버 오류. HTTP " +
                response.status
            );
        }

        return await response.json();
    }

    // ========================================
    // 7. 목적지 검색
    // ========================================

    async function searchDestination() {

        if (busy) return;

        const destination =
            $("destination").value.trim();

        if (!destination) {
            announce("목적지를 입력해주세요.");
            return;
        }

        busy = true;
        choices = [];

        $("results").replaceChildren();

        try {

            const key = getApiKey();

            announce(destination + " 검색 중입니다.");

            const params = new URLSearchParams({
                api_key: key,
                text: destination,
                "boundary.country": "KR",
                size: "5"
            });

            if (position) {

                params.set(
                    "focus.point.lat",
                    position.lat
                );

                params.set(
                    "focus.point.lon",
                    position.lng
                );
            }

            const data = await request(
                API_BASE +
                "/pelias/v1/search?" +
                params.toString()
            );

            if (!data.features?.length) {
                announce(
                    "검색 결과가 없습니다. 다른 장소 이름이나 주소를 입력해주세요."
                );
                return;
            }

            const names = [];

            data.features.forEach(
                (feature, index) => {

                    const [lng, lat] =
                        feature.geometry.coordinates;

                    const name =
                        feature.properties.label ||
                        feature.properties.name ||
                        destination;

                    const result = {
                        lat,
                        lng,
                        name
                    };

                    choices.push(result);

                    const button =
                        document.createElement("button");

                    button.textContent =
                        (index + 1) + ". " + name;

                    button.onclick = () =>
                        calculateRoute(result);

                    $("results").appendChild(button);

                    names.push(
                        (index + 1) + "번 " + name
                    );
                }
            );

            announce(
                choices.length +
                "개의 검색 결과입니다. " +
                names.join(". ") +
                ". 원하는 번호를 말씀해주세요."
            );

        } catch (error) {

            announce(
                "목적지 검색 실패. " +
                error.message
            );

            console.error(error.message);

        } finally {
            busy = false;
        }
    }

    $("searchForm").onsubmit = event => {
        event.preventDefault();
        searchDestination();
    };

    // ========================================
    // 8. 도보 경로 탐색
    // ========================================

    async function calculateRoute(result) {

        if (busy) return;

        if (!position ||
            Date.now() - position.timestamp > 30000) {

            announce(
                "현재 위치를 확인한 후 다시 시도해주세요."
            );
            return;
        }

        if (position.accuracy > 100) {

            announce(
                "현재 GPS 오차가 " +
                Math.round(position.accuracy) +
                "미터로 너무 큽니다. 위치가 정확해진 후 다시 시도해주세요."
            );
            return;
        }

        busy = true;

        try {

            const key = getApiKey();

            announce(
                result.name +
                "까지 도보 경로를 계산합니다."
            );

            const data = await request(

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
                                position.lng,
                                position.lat
                            ],
                            [
                                result.lng,
                                result.lat
                            ]
                        ],

                        language: "ko",
                        instructions: true
                    })
                }
            );

            const feature = data.features?.[0];

            if (!feature) {
                throw new Error(
                    "이동 가능한 경로가 없습니다."
                );
            }

            if (map) {

                if (routeLayer) {
                    map.removeLayer(routeLayer);
                }

                if (destinationMarker) {
                    map.removeLayer(destinationMarker);
                }

                const highContrast =
                    document.body.classList.contains(
                        "high-contrast"
                    );

                routeLayer = L.geoJSON(data, {
                    style: {
                        color: highContrast
                            ? "#ffff00"
                            : "#145be0",
                        weight: 7,
                        opacity: 0.95
                    }
                }).addTo(map);

                destinationMarker = L.marker([
                    result.lat,
                    result.lng
                ]).addTo(map);

                map.fitBounds(
                    routeLayer.getBounds(),
                    {
                        paddingTopLeft: [20, 90],
                        paddingBottomRight: [70, 160],
                        maxZoom: 18
                    }
                );
            }

            const properties = feature.properties;
            const summary = properties.summary;

            const distance =
                summary.distance >= 1000

                    ? (summary.distance / 1000)
                        .toFixed(1) + "킬로미터"

                    : Math.round(summary.distance)
                        + "미터";

            const minutes = Math.max(
                1,
                Math.ceil(summary.duration / 60)
            );

            const steps =
                (properties.segments || [])
                    .flatMap(segment => segment.steps || []);

            choices = [];

            $("results").replaceChildren();

            announce(
                result.name +
                "까지 도보 거리 " +
                distance +
                ", 예상 시간 " +
                minutes +
                "분입니다."
            );

            const button =
                document.createElement("button");

            button.textContent =
                "전체 이동 경로 듣기";

            button.onclick = () => {

                if (!steps.length) {
                    announce("상세 경로 정보가 없습니다.");
                    return;
                }

                announce(
                    steps.map(step =>
                        step.instruction +
                        ", " +
                        Math.round(step.distance || 0) +
                        "미터"
                    ).join(". ")
                );
            };

            $("results").appendChild(button);

        } catch (error) {

            announce(
                "길 찾기 실패. " +
                error.message
            );

            console.error(error.message);

        } finally {
            busy = false;
        }
    }

    // ========================================
    // 9. 음성 명령 처리
    // ========================================

    function handleVoice(text) {

        const command =
            text.replace(/[\s.!?]/g, "");

        const numbers = {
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

        const match = command.match(/^([1-5])번?$/);

        const number = match
            ? Number(match[1])
            : numbers[command];

        if (number && choices.length) {

            const result = choices[number - 1];

            if (result) {
                calculateRoute(result);
            } else {
                announce("해당 번호가 없습니다.");
            }

            return;
        }

        if (command === "음성테스트") {
            announce(
                "음성인식과 음성안내가 정상적으로 작동합니다."
            );
            return;
        }

        if (command === "현재위치") {
            $("locationBtn").click();
            return;
        }

        if (command === "고대비") {
            $("contrastBtn").click();
            return;
        }

        if (command === "글자크게") {
            $("largeBtn").click();
            return;
        }

        if (command === "글자작게") {
            $("smallBtn").click();
            return;
        }

        if (command === "다시듣기") {
            $("repeatBtn").click();
            return;
        }

        $("destination").value = text
            .replace(/[.!?]+$/, "")
            .replace(/까지 안내해\s*줘요?$/, "")
            .replace(/까지 가고 싶어요?$/, "")
            .trim();

        searchDestination();
    }

    // ========================================
    // 10. 마이크
    // ========================================

    $("micBtn").onclick = () => {

        const Recognition =
            window.SpeechRecognition ||
            window.webkitSpeechRecognition;

        if (!Recognition) {
            announce(
                "음성인식을 지원하지 않는 브라우저입니다."
            );
            return;
        }

        if (listening) {
            recognition?.stop();
            return;
        }

        window.speechSynthesis?.cancel();

        recognition = new Recognition();

        recognition.lang = "ko-KR";
        recognition.continuous = false;
        recognition.interimResults = false;

        listening = true;

        recognition.onstart = () => {

            $("micBtn").classList.add("listening");

            $("micBtn").setAttribute(
                "aria-pressed",
                "true"
            );

            $("status").textContent =
                "말씀해주세요.";
        };

        recognition.onresult = event => {

            const text =
                event.results[0][0].transcript.trim();

            handleVoice(text);
        };

        recognition.onerror = event => {

            const messages = {
                "not-allowed":
                    "마이크 권한을 허용해주세요.",
                "no-speech":
                    "음성이 감지되지 않았습니다.",
                "network":
                    "음성인식 서버 연결에 실패했습니다."
            };

            announce(
                messages[event.error] ||
                "음성인식에 실패했습니다."
            );
        };

        recognition.onend = () => {

            listening = false;

            $("micBtn").classList.remove("listening");

            $("micBtn").setAttribute(
                "aria-pressed",
                "false"
            );
        };

        try {
            recognition.start();
        } catch (error) {

            listening = false;

            announce(
                "마이크를 실행하지 못했습니다."
            );
        }
    };

    // ========================================
    // 11. 프로그램 실행
    // ========================================

    try {
        initMap();
    } catch (error) {

        $("status").textContent =
            "지도 초기화 실패. " + error.message;

        console.error(error.message);
    }

    try {
        initLocation();
    } catch (error) {

        console.error(
            "위치 초기화 실패:",
            error.message
        );
    }

    console.log("Bus Guide V2 initialized.");

})();
