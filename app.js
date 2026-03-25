(function bootstrapContourApp() {
    const App = window.ContourApp;
    const { setTodayLabels } = App.shared;
    const { initNavigation } = App.navigation;
    const { initLab } = App.lab;
    const { initDraw } = App.draw;
    const { initReal } = App.real;

    setTodayLabels();

    const lab = initLab();
    const draw = initDraw();
    const real = initReal();

    function syncActiveTab(tabName) {
        lab.setActive(tabName === "lab");
        draw.setActive(tabName === "draw");

        if (tabName === "lab") lab.resizeRenderer();
        if (tabName === "draw") draw.resizeRenderer();
        if (tabName === "real") real.activate();
    }

    initNavigation({
        onHome() {
            lab.setActive(false);
            draw.setActive(false);
        },
        onTabChange: syncActiveTab
    });

    window.addEventListener("resize", () => {
        lab.resizeRenderer();
        draw.resizeRenderer();
        real.invalidateMapSize();
    });
})();
