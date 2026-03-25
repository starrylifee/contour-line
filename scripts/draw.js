(function registerDrawModule() {
    const App = window.ContourApp;
    const {
        $,
        clamp,
        createGrid,
        downloadElementAsJpg,
        formatMeters,
        getGridRange,
        interpolateColor,
        lerp,
        renderContourCanvas
    } = App.shared;

    function initDraw() {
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
            waterMask: createGrid(96, 0),
            waterDisplayMask: createGrid(96, 0)
        };

        let isActive = false;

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
        draw3d.geometry.setAttribute(
            "waterAmount",
            new THREE.BufferAttribute(new Float32Array(drawState.size * drawState.size), 1)
        );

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
                attribute float waterAmount;
                varying float vElevation;
                varying float vWaterAmount;
                varying float vUpFacing;
                ${shader.vertexShader}
            `.replace(
                "#include <beginnormal_vertex>",
                `
                #include <beginnormal_vertex>
                vUpFacing = clamp(objectNormal.y, 0.0, 1.0);
                `
            ).replace(
                "#include <begin_vertex>",
                `
                #include <begin_vertex>
                vElevation = position.y;
                vWaterAmount = waterAmount;
                `
            );

            shader.fragmentShader = `
                uniform float contourInterval;
                uniform vec3 lineColor;
                uniform vec3 majorLineColor;
                varying float vElevation;
                varying float vWaterAmount;
                varying float vUpFacing;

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

                float surfaceFacing = smoothstep(0.28, 0.68, vUpFacing);
                float waterBlend = smoothstep(0.03, 0.14, vWaterAmount) * surfaceFacing;
                vec3 waterTint = mix(vec3(0.44, 0.88, 0.99), vec3(0.01, 0.32, 0.78), clamp(vWaterAmount, 0.0, 1.0));
                diffuseColor.rgb = mix(terrainColor, waterTint, waterBlend * 0.98);

                float line = getContour(vElevation, contourInterval);
                float majorLine = getContour(vElevation, contourInterval * 5.0);
                float contourFade = 1.0 - waterBlend * 0.985;
                vec3 finalColor = mix(diffuseColor.rgb, lineColor, line * contourFade * 0.20);
                finalColor = mix(finalColor, majorLineColor, majorLine * contourFade * 0.34);
                finalColor = mix(finalColor, waterTint, waterBlend * 0.48);
                diffuseColor.rgb = finalColor;
                `
            );
        };

        draw3d.mesh = new THREE.Mesh(draw3d.geometry, draw3d.material);
        draw3d.mesh.castShadow = true;
        draw3d.mesh.receiveShadow = true;
        draw3d.scene.add(draw3d.mesh);

        draw3d.waterGeometry = new THREE.PlaneGeometry(120, 120, drawState.size - 1, drawState.size - 1);
        draw3d.waterGeometry.rotateX(-Math.PI / 2);
        draw3d.waterGeometry.setAttribute(
            "waterAmount",
            new THREE.BufferAttribute(new Float32Array(drawState.size * drawState.size), 1)
        );

        draw3d.waterMaterial = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
            side: THREE.DoubleSide,
            vertexShader: `
                attribute float waterAmount;
                varying float vWaterAmount;
                varying float vUpFacing;

                void main() {
                    vWaterAmount = waterAmount;
                    vUpFacing = smoothstep(0.28, 0.68, clamp(normal.y, 0.0, 1.0));
                    vec3 transformed = position;
                    transformed.y += vUpFacing * (step(0.03, waterAmount) * 0.7 + smoothstep(0.04, 0.18, waterAmount) * 1.25);
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
                }
            `,
            fragmentShader: `
                varying float vWaterAmount;
                varying float vUpFacing;

                void main() {
                    float alpha = smoothstep(0.03, 0.16, vWaterAmount) * vUpFacing;
                    if (alpha < 0.02) discard;

                    vec3 shallow = vec3(0.42, 0.86, 0.99);
                    vec3 deep = vec3(0.02, 0.34, 0.80);
                    vec3 color = mix(shallow, deep, clamp(vWaterAmount, 0.0, 1.0));
                    gl_FragColor = vec4(color, (0.58 + alpha * 0.30) * vUpFacing);
                }
            `
        });

        draw3d.waterMesh = new THREE.Mesh(draw3d.waterGeometry, draw3d.waterMaterial);
        draw3d.waterMesh.renderOrder = 3;
        draw3d.waterMesh.castShadow = false;
        draw3d.waterMesh.receiveShadow = false;
        draw3d.scene.add(draw3d.waterMesh);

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
            drawRefs.resultTitle.textContent = is2d ? "?먮룞 ?깃퀬??寃곌낵" : "?낆껜 吏??寃곌낵";
            drawRefs.resultPill.textContent = is2d ? "2D 蹂닿린" : "3D 蹂닿린";

            if (!is2d && isActive) {
                draw3d.camera.position.set(98, 74, 110);
                draw3d.controls.target.set(0, 10, 0);
                draw3d.controls.update();
                resizeDrawRenderer();
            }
        }

        function getNeighborhoodStats(x, y, radius = 1) {
            let total = 0;
            let count = 0;
            let min = Infinity;
            let max = -Infinity;

            for (let oy = -radius; oy <= radius; oy += 1) {
                for (let ox = -radius; ox <= radius; ox += 1) {
                    const ny = clamp(y + oy, 0, drawState.size - 1);
                    const nx = clamp(x + ox, 0, drawState.size - 1);
                    const value = drawState.grid[ny][nx];
                    total += value;
                    count += 1;
                    if (value < min) min = value;
                    if (value > max) max = value;
                }
            }

            return {
                avg: total / count,
                min,
                max
            };
        }

        function recomputeWaterDisplayMask() {
            const seededMask = createGrid(drawState.size, 0);
            const nextMask = createGrid(drawState.size, 0);
            const { min: globalMin, max: globalMax } = getGridRange(drawState.grid);
            const globalRange = Math.max(12, globalMax - globalMin);

            for (let y = 0; y < drawState.size; y += 1) {
                for (let x = 0; x < drawState.size; x += 1) {
                    const wetness = drawState.waterMask[y][x];
                    if (wetness < 0.04) continue;

                    const height = drawState.grid[y][x];
                    const local = getNeighborhoodStats(x, y, 1);
                    const regional = getNeighborhoodStats(x, y, 4);
                    const channelBias = clamp((local.avg - height + 0.9) / 3.6, 0, 1);
                    const carvedDepth = clamp((regional.avg - height + 1.0) / 5.0, 0, 1);
                    const basinBias = clamp((regional.max - height) / 7.2, 0, 1);
                    const lowlandBias = clamp(1 - (height - globalMin) / globalRange, 0, 1);
                    const uphillPenalty = clamp((height - Math.min(local.avg, regional.avg)) / 6.4, 0, 1);
                    const paintedHint = clamp(
                        wetness * (0.26 + channelBias * 0.28 + basinBias * 0.16),
                        0,
                        0.6
                    );

                    seededMask[y][x] = clamp(
                        wetness * 0.54 +
                            paintedHint +
                            channelBias * 0.18 +
                            carvedDepth * 0.26 +
                            basinBias * 0.22 +
                            lowlandBias * 0.08 -
                            uphillPenalty * 0.34,
                        0,
                        1
                    );
                }
            }

            for (let y = 0; y < drawState.size; y += 1) {
                for (let x = 0; x < drawState.size; x += 1) {
                    const wetness = drawState.waterMask[y][x];
                    if (wetness < 0.04) continue;

                    let neighborWater = 0;
                    for (let oy = -1; oy <= 1; oy += 1) {
                        for (let ox = -1; ox <= 1; ox += 1) {
                            const ny = clamp(y + oy, 0, drawState.size - 1);
                            const nx = clamp(x + ox, 0, drawState.size - 1);
                            neighborWater = Math.max(neighborWater, seededMask[ny][nx]);
                        }
                    }

                    const height = drawState.grid[y][x];
                    const regional = getNeighborhoodStats(x, y, 4);
                    const basinBias = clamp((regional.max - height) / 7.4, 0, 1);
                    const carvedDepth = clamp((regional.avg - height + 0.7) / 4.6, 0, 1);
                    const visibility = clamp(
                        Math.max(
                            seededMask[y][x],
                            wetness * 0.24 + neighborWater * 0.72 + basinBias * 0.18 + carvedDepth * 0.16
                        ),
                        0,
                        1
                    );

                    nextMask[y][x] = visibility > 0.03 ? visibility : 0;
                }
            }

            drawState.waterDisplayMask = nextMask;
        }

        function buildVisibleWaterGrid() {
            const visibleWaterGrid = createGrid(drawState.size, 0);

            for (let y = 0; y < drawState.size; y += 1) {
                for (let x = 0; x < drawState.size; x += 1) {
                    visibleWaterGrid[y][x] = Math.max(
                        drawState.waterDisplayMask[y][x],
                        Math.min(drawState.waterMask[y][x] * 0.14, 0.08)
                    );
                }
            }

            return visibleWaterGrid;
        }

        function updateDraw3DTerrain(visibleWaterGrid) {
            const terrainPositions = draw3d.geometry.attributes.position.array;
            const terrainWater = draw3d.geometry.attributes.waterAmount.array;
            const waterPositions = draw3d.waterGeometry.attributes.position.array;
            const waterOverlay = draw3d.waterGeometry.attributes.waterAmount.array;
            const size = drawState.size;

            for (let row = 0; row < size; row += 1) {
                for (let col = 0; col < size; col += 1) {
                    const index = row * size + col;
                    const height = drawState.grid[row][col];
                    const visibleWater = visibleWaterGrid[row][col];

                    terrainPositions[index * 3 + 1] = height;
                    terrainWater[index] = visibleWater;
                    waterPositions[index * 3 + 1] = height;
                    waterOverlay[index] = visibleWater;
                }
            }

            draw3d.geometry.computeVertexNormals();
            draw3d.geometry.attributes.position.needsUpdate = true;
            draw3d.geometry.attributes.waterAmount.needsUpdate = true;
            draw3d.waterGeometry.attributes.position.needsUpdate = true;
            draw3d.waterGeometry.attributes.waterAmount.needsUpdate = true;
            draw3d.uniforms.contourInterval.value = Number(drawRefs.contourInterval.value);
        }

        function animateDraw3D() {
            requestAnimationFrame(animateDraw3D);
            if (!isActive || drawState.view !== "3d") return;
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
            drawState.waterDisplayMask = createGrid(drawState.size, 0);
            renderDrawCanvases();
        }

        function carveWaterChannels(iterations = 1) {
            for (let step = 0; step < iterations; step += 1) {
                const nextGrid = cloneGrid(drawState.grid);

                for (let y = 1; y < drawState.size - 1; y += 1) {
                    for (let x = 1; x < drawState.size - 1; x += 1) {
                        const wetness = drawState.waterMask[y][x];
                        if (wetness < 0.08) continue;

                        const current = drawState.grid[y][x];
                        const local = getNeighborhoodStats(x, y, 1);
                        const channelFloor = Math.min(current, local.min + 0.2 + (1 - wetness) * 0.9);
                        const valleyFloor = Math.min(channelFloor, local.avg - wetness * 1.8);
                        const erosion = 0.14 + wetness * 0.24;
                        nextGrid[y][x] = clamp(lerp(current, valleyFloor, erosion), 0, 120);
                    }
                }

                drawState.grid = nextGrid;
            }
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
                        drawState.waterMask[y][x] = currentWater * 0.94;
                    } else if (drawState.tool === "plateau") {
                        const target = clamp(current + 18 * strength, 0, 120);
                        drawState.grid[y][x] = Math.max(
                            current,
                            lerp(current, target, 0.18 + falloff * 0.36)
                        );
                        drawState.waterMask[y][x] = currentWater * 0.92;
                    } else if (drawState.tool === "river") {
                        const carveTarget = current - (6.4 * strength * falloff + 0.65);
                        drawState.grid[y][x] = clamp(
                            lerp(current, carveTarget, 0.65 + falloff * 0.3),
                            0,
                            120
                        );
                        drawState.waterMask[y][x] = clamp(
                            Math.max(currentWater * 0.96, 0.18 + falloff * 1.15),
                            0,
                            1
                        );
                    } else if (drawState.tool === "flatten") {
                        drawState.grid[y][x] = lerp(current, 8, 0.18 + falloff * 0.28);
                        drawState.waterMask[y][x] = currentWater * 0.78;
                    }
                }
            }
        }

        function cloneGrid(grid) {
            return grid.map((row) => [...row]);
        }

        function smoothDrawTerrain(iterations = 1, shouldRender = true) {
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

            if (shouldRender) renderDrawCanvases();
        }

        function seedDrawTerrain() {
            drawState.grid = createGrid(drawState.size, 6);
            drawState.waterMask = createGrid(drawState.size, 0);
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

                    const riverCurve = Math.abs(
                        (x - center) * 0.22 + Math.sin(y / 7) * 3 - (y - center * 0.95)
                    );
                    if (riverCurve < 2.8) {
                        value -= 14 - riverCurve * 3.6;
                        drawState.waterMask[y][x] = clamp(0.9 - riverCurve * 0.12, 0, 1);
                    }

                    drawState.grid[y][x] = clamp(value, 0, 120);
                }
            }

            smoothDrawTerrain(2, false);
            carveWaterChannels(2);
            renderDrawCanvases();
        }

        function drawEditorCanvas(visibleWaterGrid) {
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

                    if (visibleWaterGrid[y][x] > 0.03) {
                        ctx.fillStyle = `rgba(26, 128, 228, ${clamp(visibleWaterGrid[y][x] * 0.92, 0.34, 0.92)})`;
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
            ctx.font = '700 14px "SUIT Variable"';
            ctx.fillText("높이 지도", 22, 32);
            ctx.font = '12px "SUIT Variable"';
            ctx.fillStyle = "#64748b";
            ctx.fillText(
                `도구: ${document.querySelector("[data-draw-tool].is-active").textContent}`,
                22,
                52
            );
            ctx.fillText(`최저 ${Math.round(min)}m / 최고 ${Math.round(max)}m`, 22, 70);
            ctx.fillText("강으로 판 자리는 옅게, 골짜기는 더 진하게 보입니다.", 22, 86);
        }

        function updateDrawSummary(visibleWaterGrid) {
            const { min, max } = getGridRange(drawState.grid);
            let riverCount = 0;

            for (let y = 0; y < drawState.size; y += 1) {
                for (let x = 0; x < drawState.size; x += 1) {
                    if (visibleWaterGrid[y][x] > 0.12) riverCount += 1;
                }
            }

            drawRefs.highestText.textContent = formatMeters(max);
            drawRefs.lowestText.textContent = formatMeters(min);
            drawRefs.riverText.textContent = `${riverCount}칸`;
            drawRefs.noteText.textContent =
                riverCount > 240
                    ? "강으로 칠한 자리도 보이되, 낮은 골짜기와 분지는 더 진하게 남습니다."
                    : max > 60
                      ? "산비탈에서도 강은 깎인 홈을 따라 파랗게 이어집니다."
                      : "강을 칠한 자리에는 물길이 남고, 더 낮은 곳일수록 더 진하게 보입니다.";
        }

        function renderDrawCanvases() {
            recomputeWaterDisplayMask();
            const visibleWaterGrid = buildVisibleWaterGrid();
            drawEditorCanvas(visibleWaterGrid);
            renderContourCanvas(drawRefs.contourCanvas, drawState.grid, {
                interval: Number(drawRefs.contourInterval.value),
                title: "자동 등고선 결과",
                waterMask: visibleWaterGrid
            });
            updateDraw3DTerrain(visibleWaterGrid);
            updateDrawSummary(visibleWaterGrid);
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
            if (drawState.tool === "river") {
                carveWaterChannels(1);
            }
            renderDrawCanvases();
        }

        function stopPainting(event) {
            if (event && drawRefs.editorCanvas.hasPointerCapture(event.pointerId)) {
                drawRefs.editorCanvas.releasePointerCapture(event.pointerId);
            }
            drawState.isPainting = false;
            drawState.lastPoint = null;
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

        drawRefs.editorCanvas.addEventListener("pointerup", stopPainting);
        drawRefs.editorCanvas.addEventListener("pointerleave", stopPainting);
        drawRefs.editorCanvas.addEventListener("pointercancel", stopPainting);

        drawRefs.nameInput.addEventListener("input", () => {
            const name = drawRefs.nameInput.value.trim();
            drawRefs.nameLabel.textContent = name ? "이름: " + name : "이름: ______";
        });

        drawRefs.downloadButton.addEventListener("click", async () => {
            const name = drawRefs.nameInput.value.trim() || "학생";
            await downloadElementAsJpg($("draw-sheet"), name + "-contour-draw");
        });

        drawRefs.sampleButton.addEventListener("click", seedDrawTerrain);
        drawRefs.smoothButton.addEventListener("click", () => {
            smoothDrawTerrain(1, false);
            carveWaterChannels(1);
            renderDrawCanvases();
        });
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

        return {
            resizeRenderer: resizeDrawRenderer,
            setActive(active) {
                isActive = active;
                if (active && drawState.view === "3d") resizeDrawRenderer();
            }
        };
    }

    App.draw = { initDraw };
})();



