(function registerLabModule() {
    const App = window.ContourApp;
    const {
        $,
        LAB_STYLE_META,
        createGrid,
        downloadElementAsJpg,
        formatMeters,
        getGridRange,
        renderContourCanvas
    } = App.shared;

    function initLab() {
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

        let isActive = false;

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

        function getSlopeLabel(slope) {
            return slope <= 3 ? "완만함" : slope <= 7 ? "보통" : "가파름";
        }

        function getRidgeLabel(ridge) {
            return ridge === 0 ? "없음" : ridge < 0.8 ? "약함" : "선명함";
        }

        function getValleyLabel(valley) {
            return valley === 0 ? "없음" : valley < 0.8 ? "얕음" : "깊음";
        }

        function updateLabValueLabels() {
            const params = getLabParams();
            labRefs.height1Value.textContent = `${params.h1}m`;
            labRefs.height2Value.textContent = `${params.h2}m`;
            labRefs.height3Value.textContent = `${params.h3}m`;
            labRefs.slopeValue.textContent = getSlopeLabel(params.slope);
            labRefs.ridgeValue.textContent = getRidgeLabel(params.ridge);
            labRefs.valleyValue.textContent = getValleyLabel(params.valley);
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
                `${getSlopeLabel(params.slope)} 경사와 ${getRidgeLabel(params.ridge)} 능선이 보입니다.`;
            labRefs.noteText.textContent =
                params.valley > 0.9
                    ? "골짜기가 깊어질수록 등고선이 V 모양으로 더 또렷하게 모입니다."
                    : "경사와 능선 값을 바꾸며 등고선 간격과 모양 변화를 비교해 보세요.";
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

        function animateLab() {
            requestAnimationFrame(animateLab);
            if (!isActive) return;
            labControls.update();
            labRenderer.render(labScene, labCamera);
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
        animateLab();

        return {
            resizeRenderer: resizeLabRenderer,
            setActive(active) {
                isActive = active;
                if (active) resizeLabRenderer();
            }
        };
    }

    App.lab = { initLab };
})();
