(function registerSharedModule() {
    const App = window.ContourApp || (window.ContourApp = {});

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
        ctx.fillRect(12, 12, 172, 58);
        ctx.strokeStyle = "rgba(36, 51, 63, 0.12)";
        ctx.strokeRect(12, 12, 172, 58);
        ctx.fillStyle = "#24333f";
        ctx.font = '700 14px "SUIT Variable"';
        ctx.fillText(options.title || "등고선 지도", 22, 32);
        ctx.font = '12px "SUIT Variable"';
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

    App.shared = {
        $,
        LAB_STYLE_META,
        clamp,
        lerp,
        delay,
        sanitizeFilename,
        formatMeters,
        getTodayLabel,
        setTodayLabels,
        interpolateColor,
        createGrid,
        getGridRange,
        getContourLevels,
        buildContourSegments,
        renderContourCanvas,
        downloadElementAsJpg
    };
})();
