const $ = (id) => document.getElementById(id);

const TERRAIN_COLORS = [
    { stop: 0, color: [124, 204, 22] },
    { stop: 0.28, color: [217, 249, 157] },
    { stop: 0.52, color: [250, 204, 21] },
    { stop: 0.78, color: [161, 98, 7] },
    { stop: 1, color: [66, 32, 6] }
];

const LAB_STYLE_META = {
    standard: {
        name: "표준 3봉",
        labels: ["제1봉우리 (중앙)", "제2봉우리 (우측)", "제3봉우리 (좌측)"]
    },
    baekdu: {
        name: "백두산형",
        labels: ["외곽봉우리 (칼데라)", "중앙 융기부", "바깥 산자락"]
    },
    halla: {
        name: "한라산형",
        labels: ["백록담 (주봉)", "오름 1 (우측)", "오름 2 (좌측)"]
    },
    seorak: {
        name: "설악산형",
        labels: ["대청봉 (주봉)", "울산바위 (암봉)", "공룡능선 (암봉)"]
    },
    mai: {
        name: "마이산형",
        labels: ["암마이봉 (좌)", "숫마이봉 (우)", "기단부 (밑동)"]
    }
};

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function lerp(a, b, t) {
    return a + (b - a) * t;
}

function delay(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function sanitizeFilename(text) {
    return (text || "학생")
        .trim()
        .replace(/[\\/:*?"<>|]/g, "")
        .replace(/\s+/g, "-")
        .slice(0, 32) || "학생";
}

function formatMeters(value) {
    return `${Math.round(value)}m`;
}

function getTodayLabel() {
    return new Date().toLocaleDateString("ko-KR", {
        year: "numeric",
        month: "long",
        day: "numeric"
    });
}

function setTodayLabels() {
    document.querySelectorAll(".today-label").forEach((node) => {
        node.textContent = getTodayLabel();
    });
}

function interpolateColor(value, min, max) {
    const safeMax = max <= min ? min + 1 : max;
    const t = clamp((value - min) / (safeMax - min), 0, 1);

    for (let i = 0; i < TERRAIN_COLORS.length - 1; i += 1) {
        const left = TERRAIN_COLORS[i];
        const right = TERRAIN_COLORS[i + 1];
        if (t >= left.stop && t <= right.stop) {
            const localT = (t - left.stop) / (right.stop - left.stop);
            const color = left.color.map((component, index) =>
                Math.round(lerp(component, right.color[index], localT))
            );
            return `rgb(${color.join(",")})`;
        }
    }

    const last = TERRAIN_COLORS[TERRAIN_COLORS.length - 1].color;
    return `rgb(${last.join(",")})`;
}

function createGrid(size, fillValue = 0) {
    return Array.from({ length: size }, () => Array(size).fill(fillValue));
}

function getGridRange(grid) {
    let min = Infinity;
    let max = -Infinity;

    for (let y = 0; y < grid.length; y += 1) {
        for (let x = 0; x < grid[y].length; x += 1) {
            const value = grid[y][x];
            if (value < min) min = value;
            if (value > max) max = value;
        }
    }

    return { min, max };
}

function getContourLevels(min, max, interval) {
    const start = Math.ceil(min / interval) * interval;
    const levels = [];
    for (let level = start; level <= max; level += interval) {
        levels.push(level);
    }
    return levels;
}

function edgeInterpolation(v1, v2, level) {
    if (Math.abs(v2 - v1) < 0.00001) return 0.5;
    return clamp((level - v1) / (v2 - v1), 0, 1);
}

function getEdgePoint(edge, x, y, level, a, b, c, d) {
    switch (edge) {
        case 0:
            return { x: x + edgeInterpolation(a, b, level), y };
        case 1:
            return { x: x + 1, y: y + edgeInterpolation(b, c, level) };
        case 2:
            return { x: x + edgeInterpolation(d, c, level), y: y + 1 };
        case 3:
            return { x, y: y + edgeInterpolation(a, d, level) };
        default:
            return { x, y };
    }
}

function buildContourSegments(grid, level) {
    const segments = [];
    const lookup = {
        0: [],
        1: [[3, 2]],
        2: [[2, 1]],
        3: [[3, 1]],
        4: [[0, 1]],
        5: [[0, 1], [3, 2]],
        6: [[0, 2]],
        7: [[0, 3]],
        8: [[0, 3]],
        9: [[0, 2]],
        10: [[0, 3], [1, 2]],
        11: [[0, 1]],
        12: [[3, 1]],
        13: [[2, 1]],
        14: [[3, 2]],
        15: []
    };

    for (let y = 0; y < grid.length - 1; y += 1) {
        for (let x = 0; x < grid[y].length - 1; x += 1) {
            const a = grid[y][x];
            const b = grid[y][x + 1];
            const c = grid[y + 1][x + 1];
            const d = grid[y + 1][x];
            const index =
                (a >= level ? 8 : 0) +
                (b >= level ? 4 : 0) +
                (c >= level ? 2 : 0) +
                (d >= level ? 1 : 0);

            lookup[index].forEach(([edgeA, edgeB]) => {
                segments.push([
                    getEdgePoint(edgeA, x, y, level, a, b, c, d),
                    getEdgePoint(edgeB, x, y, level, a, b, c, d)
                ]);
            });
        }
    }

    return segments;
}

function renderContourCanvas(canvas, grid, options = {}) {
    const ctx = canvas.getContext("2d");
    const width = canvas.width;
    const height = canvas.height;
    const rows = grid.length;
    const cols = grid[0].length;
    const scaleX = width / (cols - 1);
    const scaleY = height / (rows - 1);
    const { min, max } = getGridRange(grid);
    const interval = options.interval || Math.max(5, Math.round((max - min) / 8) || 5);
    const levels = getContourLevels(min, max, interval);

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = options.background || "#fff9ef";
    ctx.fillRect(0, 0, width, height);

    for (let y = 0; y < rows - 1; y += 1) {
        for (let x = 0; x < cols - 1; x += 1) {
            const avg =
                (grid[y][x] + grid[y][x + 1] + grid[y + 1][x] + grid[y + 1][x + 1]) / 4;
            ctx.fillStyle = interpolateColor(avg, min, max);
            ctx.fillRect(x * scaleX, y * scaleY, scaleX + 1, scaleY + 1);

            if (options.waterMask) {
                const water =
                    (options.waterMask[y][x] +
                        options.waterMask[y][x + 1] +
                        options.waterMask[y + 1][x] +
                        options.waterMask[y + 1][x + 1]) /
                    4;
                if (water > 0.12) {
                    ctx.fillStyle = `rgba(34, 120, 221, ${clamp(water, 0.15, 0.7)})`;
                    ctx.fillRect(x * scaleX, y * scaleY, scaleX + 1, scaleY + 1);
                }
            }
        }
    }

    levels.forEach((level, index) => {
        const segments = buildContourSegments(grid, level);
        ctx.beginPath();
        segments.forEach(([from, to]) => {
            ctx.moveTo(from.x * scaleX, from.y * scaleY);
            ctx.lineTo(to.x * scaleX, to.y * scaleY);
        });
        const isMajor = index % 5 === 0;
        ctx.strokeStyle = isMajor ? "rgba(28, 22, 12, 0.9)" : "rgba(67, 49, 19, 0.72)";
        ctx.lineWidth = isMajor ? 2.2 : 1.15;
        ctx.stroke();
    });

    ctx.fillStyle = "rgba(255, 252, 245, 0.92)";
    ctx.fillRect(12, 12, 160, 58);
    ctx.strokeStyle = "rgba(36, 51, 63, 0.12)";
    ctx.strokeRect(12, 12, 160, 58);
    ctx.fillStyle = "#24333f";
    ctx.font = "700 14px SUIT Variable";
    ctx.fillText(options.title || "등고선 지도", 22, 32);
    ctx.font = "12px SUIT Variable";
    ctx.fillStyle = "#64748b";
    ctx.fillText(`간격 ${interval}m`, 22, 50);
    ctx.fillText(`최저 ${Math.round(min)}m / 최고 ${Math.round(max)}m`, 22, 66);
}

async function downloadElementAsJpg(element, filenameBase) {
    await delay(80);
    const canvas = await window.html2canvas(element, {
        backgroundColor: "#fffaf0",
        scale: 2,
        useCORS: true
    });
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/jpeg", 0.94);
    link.download = `${sanitizeFilename(filenameBase)}.jpg`;
    link.click();
}

const topbarRefs = {
    homeScreen: $("home-screen"),
    workspace: $("workspace-shell"),
    backButton: $("back-to-home"),
    title: $("screen-title"),
    subtitle: $("screen-subtitle")
};

const SCREEN_META = {
    lab: {
        title: "개념 실험실",
        subtitle: "상단을 줄이고, 선택한 활동 하나에만 집중하도록 화면을 넓게 사용합니다."
    },
    draw: {
        title: "직접 그리기",
        subtitle: "왼쪽에서 그리고 오른쪽 결과를 바로 보도록 한 화면에 정리했습니다."
    },
    real: {
        title: "실제 지도 탐험",
        subtitle: "검색 또는 지도 클릭으로 실제 지형 등고선을 탐색합니다."
    }
};

function showHomeScreen() {
    topbarRefs.homeScreen.classList.remove("is-hidden");
    topbarRefs.workspace.classList.add("is-hidden");
    topbarRefs.backButton.classList.add("is-hidden");
    topbarRefs.title.textContent = "활동 선택";
    topbarRefs.subtitle.textContent = "원하는 활동 하나를 골라 넓은 화면으로 바로 들어가세요.";
}

function activateTab(tabName) {
    const meta = SCREEN_META[tabName];
    topbarRefs.homeScreen.classList.add("is-hidden");
    topbarRefs.workspace.classList.remove("is-hidden");
    topbarRefs.backButton.classList.remove("is-hidden");
    topbarRefs.title.textContent = meta.title;
    topbarRefs.subtitle.textContent = meta.subtitle;

    document.querySelectorAll("[data-tab-target]").forEach((button) => {
        button.classList.toggle("is-active", button.dataset.tabTarget === tabName);
    });
    document.querySelectorAll("[data-tab-panel]").forEach((panel) => {
        panel.classList.toggle("is-active", panel.dataset.tabPanel === tabName);
    });

    if (tabName === "lab") resizeLabRenderer();
    if (tabName === "draw") resizeDrawRenderer();
    if (tabName === "real") {
        ensureRealMapReady();
        window.setTimeout(() => {
            if (realState.map) realState.map.invalidateSize();
        }, 80);
    }
}

topbarRefs.backButton.addEventListener("click", showHomeScreen);

document.querySelectorAll("[data-home-target]").forEach((button) => {
    button.addEventListener("click", () => activateTab(button.dataset.homeTarget));
});

document.querySelectorAll("[data-tab-target]").forEach((button) => {
    button.addEventListener("click", () => activateTab(button.dataset.tabTarget));
});

setTodayLabels();

const labRefs = {
    nameInput: $("lab-name-input"),
    nameLabel: $("lab-sheet-name"),
    downloadButton: $("lab-download-button"),
    resetButton: $("lab-reset-button"),
    contourCanvas: $("lab-contour-canvas"),
    container: $("lab-3d-container"),
    viewCaption: $("lab-view-caption"),
    styleText: $("lab-style-text"),
    highestText: $("lab-highest-text"),
    observationText: $("lab-observation-text"),
    noteText: $("lab-note-text"),
    view2dButton: $("lab-view-2d"),
    view3dButton: $("lab-view-3d"),
    height1: $("lab-height-1"),
    height2: $("lab-height-2"),
    height3: $("lab-height-3"),
    slope: $("lab-slope"),
    ridge: $("lab-ridge"),
    valley: $("lab-valley"),
    height1Value: $("lab-height-1-value"),
    height2Value: $("lab-height-2-value"),
    height3Value: $("lab-height-3-value"),
    slopeValue: $("lab-slope-value"),
    ridgeValue: $("lab-ridge-value"),
    valleyValue: $("lab-valley-value"),
    height1Label: $("lab-height-1-label"),
    height2Label: $("lab-height-2-label"),
    height3Label: $("lab-height-3-label")
};

const labState = {
    style: "standard",
    view: "3d",
    resolution: 90,
    size: 120,
    heightGrid: createGrid(90, 0)
};

const labScene = new THREE.Scene();
labScene.background = new THREE.Color(0xd7ecfb);
labScene.fog = new THREE.FogExp2(0xd7ecfb, 0.0034);

const labCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
const labRenderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true
});
labRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
labRenderer.shadowMap.enabled = true;
labRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
labRefs.container.appendChild(labRenderer.domElement);

const labControls = new THREE.OrbitControls(labCamera, labRenderer.domElement);
labControls.enableDamping = true;
labControls.dampingFactor = 0.05;
labControls.maxPolarAngle = Math.PI / 2 - 0.05;
labControls.minDistance = 70;
labControls.maxDistance = 220;

labScene.add(new THREE.AmbientLight(0xffffff, 0.66));

const labSun = new THREE.DirectionalLight(0xfff8d9, 0.92);
labSun.position.set(60, 120, 50);
labSun.castShadow = true;
labSun.shadow.mapSize.width = 2048;
labSun.shadow.mapSize.height = 2048;
labSun.shadow.camera.near = 0.5;
labSun.shadow.camera.far = 280;
labSun.shadow.camera.left = -70;
labSun.shadow.camera.right = 70;
labSun.shadow.camera.top = 70;
labSun.shadow.camera.bottom = -70;
labScene.add(labSun);

const labGeometry = new THREE.PlaneGeometry(
    labState.size,
    labState.size,
    labState.resolution - 1,
    labState.resolution - 1
);
labGeometry.rotateX(-Math.PI / 2);
const labOriginalPositions = new Float32Array(labGeometry.attributes.position.array);

const labMaterialUniforms = {
    contourInterval: { value: 5.0 },
    lineColor: { value: new THREE.Color(0x36200d) },
    majorLineColor: { value: new THREE.Color(0x171003) }
};

const labMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
    side: THREE.FrontSide
});

labMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.contourInterval = labMaterialUniforms.contourInterval;
    shader.uniforms.lineColor = labMaterialUniforms.lineColor;
    shader.uniforms.majorLineColor = labMaterialUniforms.majorLineColor;

    shader.vertexShader = `
        varying float vElevation;
        ${shader.vertexShader}
    `.replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        vElevation = position.y;
        `
    );

    shader.fragmentShader = `
        uniform float contourInterval;
        uniform vec3 lineColor;
        uniform vec3 majorLineColor;
        varying float vElevation;

        float getContour(float h, float interval) {
            float f = fract(h / interval);
            float df = fwidth(h / interval);
            float thickness = 1.45;
            return smoothstep(df * thickness, df * (thickness - 0.45), f) +
                   smoothstep(1.0 - df * thickness, 1.0 - df * (thickness - 0.45), f);
        }

        ${shader.fragmentShader}
    `.replace(
        "#include <color_fragment>",
        `
        #include <color_fragment>

        vec3 c1 = vec3(0.49, 0.80, 0.09);
        vec3 c2 = vec3(0.85, 0.97, 0.62);
        vec3 c3 = vec3(0.98, 0.80, 0.10);
        vec3 c4 = vec3(0.64, 0.39, 0.05);
        vec3 c5 = vec3(0.26, 0.13, 0.02);

        float hNorm = clamp(vElevation / 100.0, 0.0, 1.0);
        vec3 terrainColor;
        if (hNorm < 0.25) terrainColor = mix(c1, c2, hNorm / 0.25);
        else if (hNorm < 0.5) terrainColor = mix(c2, c3, (hNorm - 0.25) / 0.25);
        else if (hNorm < 0.75) terrainColor = mix(c3, c4, (hNorm - 0.5) / 0.25);
        else terrainColor = mix(c4, c5, (hNorm - 0.75) / 0.25);

        diffuseColor.rgb = terrainColor;

        float line = getContour(vElevation, contourInterval);
        float majorLine = getContour(vElevation, contourInterval * 5.0);
        vec3 finalColor = mix(diffuseColor.rgb, lineColor, line * 0.58);
        finalColor = mix(finalColor, majorLineColor, majorLine * 0.82);
        diffuseColor.rgb = finalColor;
        `
    );
};

const labMesh = new THREE.Mesh(labGeometry, labMaterial);
labMesh.castShadow = true;
labMesh.receiveShadow = true;
labScene.add(labMesh);

const labBaseGeo = new THREE.BoxGeometry(labState.size, 10, labState.size);
labBaseGeo.translate(0, -4.5, 0);
labScene.add(
    new THREE.Mesh(
        labBaseGeo,
        new THREE.MeshStandardMaterial({ color: 0x5e4c3e, roughness: 0.95 })
    )
);

function resizeLabRenderer() {
    const width = Math.max(280, labRefs.container.clientWidth);
    const height = Math.max(280, labRefs.container.clientHeight);
    labCamera.aspect = width / height;
    labCamera.updateProjectionMatrix();
    labRenderer.setSize(width, height);
}

function setLabView(mode) {
    labState.view = mode;
    const is3d = mode === "3d";
    labRefs.view2dButton.classList.toggle("is-active", !is3d);
    labRefs.view3dButton.classList.toggle("is-active", is3d);

    if (is3d) {
        labCamera.position.set(96, 78, 112);
        labControls.target.set(0, 10, 0);
        labControls.enableRotate = true;
        labRefs.viewCaption.textContent = "3D 관찰 중";
    } else {
        labCamera.position.set(0, 180, 0.001);
        labControls.target.set(0, 0, 0);
        labControls.enableRotate = false;
        labRefs.viewCaption.textContent = "2D 관찰 중";
    }

    labControls.update();
}

function getLabParams() {
    return {
        h1: Number(labRefs.height1.value),
        h2: Number(labRefs.height2.value),
        h3: Number(labRefs.height3.value),
        slope: Number(labRefs.slope.value),
        ridge: Number(labRefs.ridge.value),
        valley: Number(labRefs.valley.value)
    };
}

function sampleLabHeight(x, z, params, style) {
    const spread = 6000 / params.slope;
    const p1 = { x: 0, z: 0 };
    const p2 = { x: 25, z: 15 };
    const p3 = { x: -20, z: -25 };
    const rSq1 = (x - p1.x) ** 2 + (z - p1.z) ** 2;
    const rSq2 = (x - p2.x) ** 2 + (z - p2.z) ** 2;
    const rSq3 = (x - p3.x) ** 2 + (z - p3.z) ** 2;
    const rSq = x ** 2 + z ** 2;
    const r = Math.sqrt(rSq);
    const theta = Math.atan2(z, x);
    let y = 0;

    if (style === "standard") {
        const y1 = params.h1 * Math.exp(-rSq1 / spread);
        const y2 = params.h2 * Math.exp(-rSq2 / spread);
        const y3 = params.h3 * Math.exp(-rSq3 / spread);
        y = Math.max(y1, y2, y3) + 0.15 * (y1 + y2 + y3);
    } else if (style === "baekdu") {
        const ring = params.h1 * Math.exp(-((r - 18) ** 2) / (spread * 0.6));
        const centerBase = params.h2 * 0.4 * Math.exp(-rSq / spread);
        const outerBase = params.h3 * 0.7 * Math.exp(-rSq / (spread * 2));
        y = Math.max(ring, centerBase) + outerBase;
        if (r < 15) y = Math.min(y, params.h1 * 0.65);
    } else if (style === "halla") {
        const mainDome = params.h1 * Math.exp(-rSq / (spread * 2.5));
        const oreum1 = params.h2 * 0.6 * Math.exp(-rSq2 / (spread * 0.4));
        const oreum2 = params.h3 * 0.6 * Math.exp(-rSq3 / (spread * 0.4));
        y = Math.max(mainDome, oreum1, oreum2) + 0.1 * (mainDome + oreum1 + oreum2);
        if (r < 6) y -= (6 - r) * (params.h1 * 0.025);
    } else if (style === "seorak") {
        const sharpSpread = spread * 0.35;
        const y1 = params.h1 * Math.exp(-rSq1 / sharpSpread);
        const y2 = params.h2 * Math.exp(-rSq2 / sharpSpread);
        const y3 = params.h3 * Math.exp(-rSq3 / sharpSpread);
        y = Math.max(y1, y2, y3);
        y += Math.sin(x * 1.5) * Math.cos(z * 1.5) * 2.0;
    } else if (style === "mai") {
        const pL = { x: -12, z: 0 };
        const pR = { x: 12, z: 0 };
        const rL = (x - pL.x) ** 2 + (z - pL.z) ** 2;
        const rR = (x - pR.x) ** 2 + (z - pR.z) ** 2;
        const mSpread = spread * 0.3;
        const ear1 = params.h1 * Math.exp(-rL / mSpread);
        const ear2 = params.h2 * Math.exp(-rR / mSpread);
        const base = params.h3 * 0.3 * Math.exp(-rSq / spread);
        y = Math.max(ear1, ear2) + base;
    }

    const topoMult = style === "seorak" ? 1.5 : 1;
    const topography = Math.cos(3 * theta);
    const ridgeMod = topography > 0 ? topography * params.ridge * topoMult : 0;
    const valleyMod = topography < 0 ? -topography * params.valley * topoMult : 0;
    const envelope = (r / 25) * Math.exp(-rSq / 1500);

    y += ridgeMod * 40 * envelope;
    y -= valleyMod * 35 * envelope;
    y += (Math.sin(x / 4) + Math.cos(z / 4)) * 0.5;
    y += Math.sin(x / 10) * Math.cos(z / 10) * 1.5;

    return Math.max(0.2, y);
}

function updateLabValueLabels() {
    const params = getLabParams();
    labRefs.height1Value.textContent = `${params.h1}m`;
    labRefs.height2Value.textContent = `${params.h2}m`;
    labRefs.height3Value.textContent = `${params.h3}m`;
    labRefs.slopeValue.textContent =
        params.slope <= 3 ? "완만함" : params.slope <= 7 ? "보통" : "가파름";
    labRefs.ridgeValue.textContent =
        params.ridge === 0 ? "없음" : params.ridge < 0.8 ? "약함" : "뚜렷함";
    labRefs.valleyValue.textContent =
        params.valley === 0 ? "없음" : params.valley < 0.8 ? "얕음" : "깊음";
}

function updateLabStyleLabels() {
    const meta = LAB_STYLE_META[labState.style];
    labRefs.height1Label.textContent = meta.labels[0];
    labRefs.height2Label.textContent = meta.labels[1];
    labRefs.height3Label.textContent = meta.labels[2];
    labRefs.styleText.textContent = meta.name;
}

function updateLabSummary() {
    const params = getLabParams();
    const { max } = getGridRange(labState.heightGrid);
    labRefs.highestText.textContent = formatMeters(max);
    labRefs.observationText.textContent =
        `${params.slope <= 3 ? "완만한" : params.slope <= 7 ? "보통" : "가파른"} 경사와 ` +
        `${params.ridge < 0.5 ? "약한 능선" : "선명한 능선"}이 보여요.`;
    labRefs.noteText.textContent =
        params.valley > 0.9
            ? "계곡이 깊어질수록 등고선이 V자 모양으로 더 분명하게 휘어요."
            : "경사도와 능선 설정에 따라 선의 간격과 모양이 달라져요.";
}

function updateLabTerrain() {
    const params = getLabParams();
    const positions = labGeometry.attributes.position.array;

    for (let i = 0; i < positions.length; i += 3) {
        const x = labOriginalPositions[i];
        const z = labOriginalPositions[i + 2];
        const y = sampleLabHeight(x, z, params, labState.style);
        positions[i + 1] = y;

        const index = i / 3;
        const row = Math.floor(index / labState.resolution);
        const col = index % labState.resolution;
        labState.heightGrid[row][col] = y;
    }

    labGeometry.computeVertexNormals();
    labGeometry.attributes.position.needsUpdate = true;
    renderContourCanvas(labRefs.contourCanvas, labState.heightGrid, {
        interval: 5,
        title: LAB_STYLE_META[labState.style].name
    });
    updateLabSummary();
}

function resetLabControls() {
    labState.style = "standard";
    labRefs.height1.value = 50;
    labRefs.height2.value = 40;
    labRefs.height3.value = 30;
    labRefs.slope.value = 5;
    labRefs.ridge.value = 0.7;
    labRefs.valley.value = 0.7;
    document.querySelectorAll("[data-lab-style]").forEach((button) => {
        button.classList.toggle("is-active", button.dataset.labStyle === "standard");
    });
    updateLabStyleLabels();
    updateLabValueLabels();
    updateLabTerrain();
    setLabView("3d");
}

labRefs.nameInput.addEventListener("input", () => {
    const name = labRefs.nameInput.value.trim();
    labRefs.nameLabel.textContent = name ? `이름: ${name}` : "이름: ______";
});

labRefs.downloadButton.addEventListener("click", async () => {
    const name = labRefs.nameInput.value.trim() || "학생";
    await downloadElementAsJpg($("lab-sheet"), `${name}-등고선-개념실험`);
});

labRefs.resetButton.addEventListener("click", resetLabControls);
labRefs.view2dButton.addEventListener("click", () => setLabView("2d"));
labRefs.view3dButton.addEventListener("click", () => setLabView("3d"));

["height1", "height2", "height3", "slope", "ridge", "valley"].forEach((key) => {
    labRefs[key].addEventListener("input", () => {
        updateLabValueLabels();
        updateLabTerrain();
    });
});

document.querySelectorAll("[data-lab-style]").forEach((button) => {
    button.addEventListener("click", () => {
        labState.style = button.dataset.labStyle;
        document.querySelectorAll("[data-lab-style]").forEach((other) => {
            other.classList.toggle("is-active", other === button);
        });
        updateLabStyleLabels();
        updateLabTerrain();
    });
});

resizeLabRenderer();
updateLabStyleLabels();
updateLabValueLabels();
updateLabTerrain();
setLabView("3d");

function animateLab() {
    requestAnimationFrame(animateLab);
    labControls.update();
    labRenderer.render(labScene, labCamera);
}

animateLab();

const drawRefs = {
    nameInput: $("draw-name-input"),
    nameLabel: $("draw-sheet-name"),
    downloadButton: $("draw-download-button"),
    sampleButton: $("draw-sample-button"),
    smoothButton: $("draw-smooth-button"),
    clearButton: $("draw-clear-button"),
    brushSize: $("draw-brush-size"),
    brushPower: $("draw-brush-power"),
    contourInterval: $("draw-contour-interval"),
    view2dButton: $("draw-view-2d"),
    view3dButton: $("draw-view-3d"),
    brushSizeValue: $("draw-brush-size-value"),
    brushPowerValue: $("draw-brush-power-value"),
    intervalValue: $("draw-interval-value"),
    editorCanvas: $("draw-editor-canvas"),
    contourCanvas: $("draw-contour-canvas"),
    container3d: $("draw-3d-container"),
    resultTitle: $("draw-result-title"),
    resultPill: $("draw-result-pill"),
    highestText: $("draw-highest-text"),
    lowestText: $("draw-lowest-text"),
    riverText: $("draw-river-text"),
    noteText: $("draw-note-text")
};

const drawState = {
    size: 96,
    tool: "mountain",
    view: "2d",
    isPainting: false,
    lastPoint: null,
    grid: createGrid(96, 6),
    waterMask: createGrid(96, 0)
};

const draw3d = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(45, 1, 0.1, 1000),
    renderer: new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true
    }),
    uniforms: {
        contourInterval: { value: 6.0 },
        lineColor: { value: new THREE.Color(0x36200d) },
        majorLineColor: { value: new THREE.Color(0x171003) }
    }
};

draw3d.scene.background = new THREE.Color(0xd8edf8);
draw3d.scene.fog = new THREE.FogExp2(0xd8edf8, 0.0036);
draw3d.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
draw3d.renderer.shadowMap.enabled = true;
draw3d.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
drawRefs.container3d.appendChild(draw3d.renderer.domElement);

draw3d.controls = new THREE.OrbitControls(draw3d.camera, draw3d.renderer.domElement);
draw3d.controls.enableDamping = true;
draw3d.controls.dampingFactor = 0.05;
draw3d.controls.maxPolarAngle = Math.PI / 2 - 0.05;
draw3d.controls.minDistance = 65;
draw3d.controls.maxDistance = 220;
draw3d.camera.position.set(98, 74, 110);
draw3d.controls.target.set(0, 10, 0);
draw3d.controls.update();

draw3d.scene.add(new THREE.AmbientLight(0xffffff, 0.68));

const drawSun = new THREE.DirectionalLight(0xfff9de, 0.9);
drawSun.position.set(70, 110, 55);
drawSun.castShadow = true;
drawSun.shadow.mapSize.width = 2048;
drawSun.shadow.mapSize.height = 2048;
drawSun.shadow.camera.near = 0.5;
drawSun.shadow.camera.far = 260;
drawSun.shadow.camera.left = -70;
drawSun.shadow.camera.right = 70;
drawSun.shadow.camera.top = 70;
drawSun.shadow.camera.bottom = -70;
draw3d.scene.add(drawSun);

draw3d.geometry = new THREE.PlaneGeometry(120, 120, drawState.size - 1, drawState.size - 1);
draw3d.geometry.rotateX(-Math.PI / 2);

draw3d.material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.FrontSide
});

draw3d.material.onBeforeCompile = (shader) => {
    shader.uniforms.contourInterval = draw3d.uniforms.contourInterval;
    shader.uniforms.lineColor = draw3d.uniforms.lineColor;
    shader.uniforms.majorLineColor = draw3d.uniforms.majorLineColor;

    shader.vertexShader = `
        varying float vElevation;
        ${shader.vertexShader}
    `.replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        vElevation = position.y;
        `
    );

    shader.fragmentShader = `
        uniform float contourInterval;
        uniform vec3 lineColor;
        uniform vec3 majorLineColor;
        varying float vElevation;

        float getContour(float h, float interval) {
            float f = fract(h / interval);
            float df = fwidth(h / interval);
            float thickness = 1.45;
            return smoothstep(df * thickness, df * (thickness - 0.45), f) +
                   smoothstep(1.0 - df * thickness, 1.0 - df * (thickness - 0.45), f);
        }

        ${shader.fragmentShader}
    `.replace(
        "#include <color_fragment>",
        `
        #include <color_fragment>

        vec3 c1 = vec3(0.49, 0.80, 0.09);
        vec3 c2 = vec3(0.85, 0.97, 0.62);
        vec3 c3 = vec3(0.98, 0.80, 0.10);
        vec3 c4 = vec3(0.64, 0.39, 0.05);
        vec3 c5 = vec3(0.26, 0.13, 0.02);

        float hNorm = clamp(vElevation / 100.0, 0.0, 1.0);
        vec3 terrainColor;
        if (hNorm < 0.25) terrainColor = mix(c1, c2, hNorm / 0.25);
        else if (hNorm < 0.5) terrainColor = mix(c2, c3, (hNorm - 0.25) / 0.25);
        else if (hNorm < 0.75) terrainColor = mix(c3, c4, (hNorm - 0.5) / 0.25);
        else terrainColor = mix(c4, c5, (hNorm - 0.75) / 0.25);

        diffuseColor.rgb = terrainColor;

        float line = getContour(vElevation, contourInterval);
        float majorLine = getContour(vElevation, contourInterval * 5.0);
        vec3 finalColor = mix(diffuseColor.rgb, lineColor, line * 0.58);
        finalColor = mix(finalColor, majorLineColor, majorLine * 0.82);
        diffuseColor.rgb = finalColor;
        `
    );
};

draw3d.mesh = new THREE.Mesh(draw3d.geometry, draw3d.material);
draw3d.mesh.castShadow = true;
draw3d.mesh.receiveShadow = true;
draw3d.scene.add(draw3d.mesh);

const drawBaseGeo = new THREE.BoxGeometry(120, 10, 120);
drawBaseGeo.translate(0, -4.5, 0);
draw3d.scene.add(
    new THREE.Mesh(
        drawBaseGeo,
        new THREE.MeshStandardMaterial({ color: 0x5e4c3e, roughness: 0.95 })
    )
);

function resizeDrawRenderer() {
    if (drawRefs.container3d.classList.contains("is-hidden")) return;
    const width = Math.max(280, drawRefs.container3d.clientWidth);
    const height = Math.max(280, drawRefs.container3d.clientHeight);
    draw3d.camera.aspect = width / height;
    draw3d.camera.updateProjectionMatrix();
    draw3d.renderer.setSize(width, height);
}

function setDrawView(mode) {
    drawState.view = mode;
    const is2d = mode === "2d";
    drawRefs.view2dButton.classList.toggle("is-active", is2d);
    drawRefs.view3dButton.classList.toggle("is-active", !is2d);
    drawRefs.contourCanvas.classList.toggle("is-hidden", !is2d);
    drawRefs.container3d.classList.toggle("is-hidden", is2d);
    drawRefs.resultTitle.textContent = is2d ? "자동 등고선 결과" : "입체 지형 결과";
    drawRefs.resultPill.textContent = is2d ? "2D 보기" : "3D 보기";

    if (!is2d) {
        draw3d.camera.position.set(98, 74, 110);
        draw3d.controls.target.set(0, 10, 0);
        draw3d.controls.update();
        resizeDrawRenderer();
    }
}

function updateDraw3DTerrain() {
    const positions = draw3d.geometry.attributes.position.array;
    const size = drawState.size;

    for (let row = 0; row < size; row += 1) {
        for (let col = 0; col < size; col += 1) {
            const index = row * size + col;
            const y = drawState.grid[row][col];
            positions[index * 3 + 1] = y;
        }
    }

    draw3d.geometry.computeVertexNormals();
    draw3d.geometry.attributes.position.needsUpdate = true;
    draw3d.uniforms.contourInterval.value = Number(drawRefs.contourInterval.value);
}

function animateDraw3D() {
    requestAnimationFrame(animateDraw3D);
    draw3d.controls.update();
    draw3d.renderer.render(draw3d.scene, draw3d.camera);
}

function getDrawBrushPower() {
    return Number(drawRefs.brushPower.value) / 10;
}

function setActiveDrawTool(tool) {
    drawState.tool = tool;
    document.querySelectorAll("[data-draw-tool]").forEach((button) => {
        button.classList.toggle("is-active", button.dataset.drawTool === tool);
    });
}

function updateDrawValueLabels() {
    const powerValue = Number(drawRefs.brushPower.value);
    drawRefs.brushSizeValue.textContent = `${drawRefs.brushSize.value}칸`;
    drawRefs.brushPowerValue.textContent =
        powerValue <= 3 ? "약함" : powerValue <= 7 ? "보통" : "강함";
    drawRefs.intervalValue.textContent = `${drawRefs.contourInterval.value}m`;
}

function clearDrawTerrain() {
    drawState.grid = createGrid(drawState.size, 6);
    drawState.waterMask = createGrid(drawState.size, 0);
    renderDrawCanvases();
}

function applyBrushAt(gridX, gridY) {
    const radius = Number(drawRefs.brushSize.value);
    const strength = getDrawBrushPower();
    const minY = Math.max(0, Math.floor(gridY - radius));
    const maxY = Math.min(drawState.size - 1, Math.ceil(gridY + radius));
    const minX = Math.max(0, Math.floor(gridX - radius));
    const maxX = Math.min(drawState.size - 1, Math.ceil(gridX + radius));

    for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
            const dx = x - gridX;
            const dy = y - gridY;
            const distance = Math.sqrt(dx * dx + dy * dy);
            if (distance > radius) continue;

            const falloff = (1 - distance / radius) ** 2;
            const current = drawState.grid[y][x];
            const currentWater = drawState.waterMask[y][x];

            if (drawState.tool === "mountain") {
                drawState.grid[y][x] = clamp(current + 2.8 * strength * falloff, 0, 120);
                drawState.waterMask[y][x] = currentWater * 0.96;
            } else if (drawState.tool === "plateau") {
                const target = clamp(current + 18 * strength, 0, 120);
                drawState.grid[y][x] = Math.max(current, lerp(current, target, 0.18 + falloff * 0.36));
                drawState.waterMask[y][x] = currentWater * 0.94;
            } else if (drawState.tool === "river") {
                drawState.grid[y][x] = clamp(current - 3.6 * strength * falloff - 0.15, 0, 120);
                drawState.waterMask[y][x] = clamp(Math.max(currentWater, falloff * 1.1), 0, 1);
            } else if (drawState.tool === "flatten") {
                drawState.grid[y][x] = lerp(current, 8, 0.18 + falloff * 0.28);
                drawState.waterMask[y][x] = currentWater * 0.82;
            }
        }
    }
}

function cloneGrid(grid) {
    return grid.map((row) => [...row]);
}

function smoothDrawTerrain(iterations = 1) {
    for (let step = 0; step < iterations; step += 1) {
        const nextGrid = cloneGrid(drawState.grid);
        const nextWater = cloneGrid(drawState.waterMask);

        for (let y = 1; y < drawState.size - 1; y += 1) {
            for (let x = 1; x < drawState.size - 1; x += 1) {
                let total = 0;
                let waterTotal = 0;
                for (let oy = -1; oy <= 1; oy += 1) {
                    for (let ox = -1; ox <= 1; ox += 1) {
                        total += drawState.grid[y + oy][x + ox];
                        waterTotal += drawState.waterMask[y + oy][x + ox];
                    }
                }
                nextGrid[y][x] = lerp(drawState.grid[y][x], total / 9, 0.4);
                nextWater[y][x] = lerp(drawState.waterMask[y][x], waterTotal / 9, 0.22);
            }
        }

        drawState.grid = nextGrid;
        drawState.waterMask = nextWater;
    }

    renderDrawCanvases();
}

function seedDrawTerrain() {
    clearDrawTerrain();
    const center = drawState.size / 2;

    for (let y = 0; y < drawState.size; y += 1) {
        for (let x = 0; x < drawState.size; x += 1) {
            const dx1 = x - center * 0.7;
            const dy1 = y - center * 0.55;
            const dx2 = x - center * 1.18;
            const dy2 = y - center * 1.08;
            const dx3 = x - center * 0.92;
            const dy3 = y - center * 1.42;
            let value = 5;
            value += 52 * Math.exp(-(dx1 * dx1 + dy1 * dy1) / 360);
            value += 38 * Math.exp(-(dx2 * dx2 + dy2 * dy2) / 260);
            value += 22 * Math.exp(-(dx3 * dx3 + dy3 * dy3) / 210);
            value += 4 * Math.sin(x / 9) * Math.cos(y / 11);

            const riverCurve = Math.abs((x - center) * 0.22 + Math.sin(y / 7) * 3 - (y - center * 0.95));
            if (riverCurve < 2.8) {
                value -= 14 - riverCurve * 3.6;
                drawState.waterMask[y][x] = clamp(0.9 - riverCurve * 0.12, 0, 1);
            }

            drawState.grid[y][x] = clamp(value, 0, 120);
        }
    }

    smoothDrawTerrain(2);
}

function drawEditorCanvas() {
    const ctx = drawRefs.editorCanvas.getContext("2d");
    const width = drawRefs.editorCanvas.width;
    const height = drawRefs.editorCanvas.height;
    const cellW = width / drawState.size;
    const cellH = height / drawState.size;
    const { min, max } = getGridRange(drawState.grid);

    ctx.clearRect(0, 0, width, height);

    for (let y = 0; y < drawState.size; y += 1) {
        for (let x = 0; x < drawState.size; x += 1) {
            ctx.fillStyle = interpolateColor(drawState.grid[y][x], min, max);
            ctx.fillRect(x * cellW, y * cellH, cellW + 0.6, cellH + 0.6);

            if (drawState.waterMask[y][x] > 0.1) {
                ctx.fillStyle = `rgba(34, 120, 221, ${clamp(drawState.waterMask[y][x], 0.18, 0.75)})`;
                ctx.fillRect(x * cellW, y * cellH, cellW + 0.6, cellH + 0.6);
            }
        }
    }

    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 0.5;
    for (let x = 0; x <= drawState.size; x += 8) {
        ctx.beginPath();
        ctx.moveTo(x * cellW, 0);
        ctx.lineTo(x * cellW, height);
        ctx.stroke();
    }
    for (let y = 0; y <= drawState.size; y += 8) {
        ctx.beginPath();
        ctx.moveTo(0, y * cellH);
        ctx.lineTo(width, y * cellH);
        ctx.stroke();
    }

    ctx.fillStyle = "rgba(255, 251, 244, 0.92)";
    ctx.fillRect(12, 12, 182, 80);
    ctx.strokeStyle = "rgba(36, 51, 63, 0.12)";
    ctx.strokeRect(12, 12, 182, 80);
    ctx.fillStyle = "#24333f";
    ctx.font = "700 14px SUIT Variable";
    ctx.fillText("높이 지도", 22, 32);
    ctx.font = "12px SUIT Variable";
    ctx.fillStyle = "#64748b";
    ctx.fillText(`도구: ${document.querySelector("[data-draw-tool].is-active").textContent}`, 22, 52);
    ctx.fillText(`낮은 곳 ${Math.round(min)}m / 높은 곳 ${Math.round(max)}m`, 22, 70);
    ctx.fillText("파란 부분은 강이나 낮은 물길", 22, 86);
}

function updateDrawSummary() {
    const { min, max } = getGridRange(drawState.grid);
    let riverCount = 0;
    for (let y = 0; y < drawState.size; y += 1) {
        for (let x = 0; x < drawState.size; x += 1) {
            if (drawState.waterMask[y][x] > 0.18) riverCount += 1;
        }
    }

    drawRefs.highestText.textContent = formatMeters(max);
    drawRefs.lowestText.textContent = formatMeters(min);
    drawRefs.riverText.textContent = `${riverCount}칸`;
    drawRefs.noteText.textContent =
        riverCount > 240
            ? "강이 길어질수록 주변 등고선이 강 쪽으로 휘어집니다."
            : max > 60
              ? "높은 산을 만들수록 선이 더 좁고 촘촘해집니다."
              : "산과 강을 함께 배치하면 지도 읽기가 더 재미있어집니다.";
}

function renderDrawCanvases() {
    drawEditorCanvas();
    renderContourCanvas(drawRefs.contourCanvas, drawState.grid, {
        interval: Number(drawRefs.contourInterval.value),
        title: "자동 등고선 결과",
        waterMask: drawState.waterMask
    });
    updateDraw3DTerrain();
    updateDrawSummary();
}

function getCanvasGridPoint(canvas, event) {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * (drawState.size - 1);
    const y = ((event.clientY - rect.top) / rect.height) * (drawState.size - 1);
    return {
        x: clamp(x, 0, drawState.size - 1),
        y: clamp(y, 0, drawState.size - 1)
    };
}

function paintDrawStroke(from, to) {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const steps = Math.max(1, Math.ceil(distance / 1.6));
    for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        applyBrushAt(lerp(from.x, to.x, t), lerp(from.y, to.y, t));
    }
    renderDrawCanvases();
}

drawRefs.editorCanvas.addEventListener("pointerdown", (event) => {
    drawState.isPainting = true;
    drawRefs.editorCanvas.setPointerCapture(event.pointerId);
    const point = getCanvasGridPoint(drawRefs.editorCanvas, event);
    drawState.lastPoint = point;
    paintDrawStroke(point, point);
});

drawRefs.editorCanvas.addEventListener("pointermove", (event) => {
    if (!drawState.isPainting) return;
    const point = getCanvasGridPoint(drawRefs.editorCanvas, event);
    paintDrawStroke(drawState.lastPoint, point);
    drawState.lastPoint = point;
});

function stopPainting(event) {
    if (event && drawRefs.editorCanvas.hasPointerCapture(event.pointerId)) {
        drawRefs.editorCanvas.releasePointerCapture(event.pointerId);
    }
    drawState.isPainting = false;
    drawState.lastPoint = null;
}

drawRefs.editorCanvas.addEventListener("pointerup", stopPainting);
drawRefs.editorCanvas.addEventListener("pointerleave", stopPainting);

drawRefs.nameInput.addEventListener("input", () => {
    const name = drawRefs.nameInput.value.trim();
    drawRefs.nameLabel.textContent = name ? `이름: ${name}` : "이름: ______";
});

drawRefs.downloadButton.addEventListener("click", async () => {
    const name = drawRefs.nameInput.value.trim() || "학생";
    await downloadElementAsJpg($("draw-sheet"), `${name}-등고선-직접그리기`);
});

drawRefs.sampleButton.addEventListener("click", seedDrawTerrain);
drawRefs.smoothButton.addEventListener("click", () => smoothDrawTerrain(1));
drawRefs.clearButton.addEventListener("click", clearDrawTerrain);
drawRefs.view2dButton.addEventListener("click", () => setDrawView("2d"));
drawRefs.view3dButton.addEventListener("click", () => setDrawView("3d"));
drawRefs.brushSize.addEventListener("input", updateDrawValueLabels);
drawRefs.brushPower.addEventListener("input", updateDrawValueLabels);
drawRefs.contourInterval.addEventListener("input", () => {
    updateDrawValueLabels();
    renderDrawCanvases();
});

document.querySelectorAll("[data-draw-tool]").forEach((button) => {
    button.addEventListener("click", () => setActiveDrawTool(button.dataset.drawTool));
});

updateDrawValueLabels();
setActiveDrawTool("mountain");
seedDrawTerrain();
setDrawView("2d");
animateDraw3D();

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
            const lonRadius = halfMeters / (111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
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

window.addEventListener("resize", () => {
    resizeLabRenderer();
    resizeDrawRenderer();
    if (realState.mapReady) realState.map.invalidateSize();
});
