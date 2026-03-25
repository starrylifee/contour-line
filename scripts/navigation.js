(function registerNavigationModule() {
    const App = window.ContourApp;
    const { $ } = App.shared;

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
            subtitle: "상단은 줄이고, 선택한 활동 화면만 크게 보이도록 정리했습니다."
        },
        draw: {
            title: "직접 그리기",
            subtitle: "왼쪽 도구만 스크롤하고 오른쪽 결과는 같은 위치에서 비교하도록 고정했습니다."
        },
        real: {
            title: "실제 지도 탐험",
            subtitle: "크롬북 화면에서 실제 지도와 등고선을 최대한 넓게 볼 수 있도록 압축했습니다."
        }
    };

    function initNavigation(options = {}) {
        let activeTab = null;

        function applyWorkspaceMode(isWorkspace) {
            document.body.classList.toggle("workspace-active", isWorkspace);
        }

        function showHomeScreen() {
            activeTab = null;
            applyWorkspaceMode(false);
            topbarRefs.homeScreen.classList.remove("is-hidden");
            topbarRefs.workspace.classList.add("is-hidden");
            topbarRefs.backButton.classList.add("is-hidden");
            topbarRefs.title.textContent = "활동 선택";
            topbarRefs.subtitle.textContent = "원하는 활동 하나를 골라 넓은 화면으로 바로 들어가세요.";
            options.onHome?.();
        }

        function activateTab(tabName) {
            const meta = SCREEN_META[tabName];
            activeTab = tabName;
            applyWorkspaceMode(true);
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

            options.onTabChange?.(tabName);
        }

        topbarRefs.backButton.addEventListener("click", showHomeScreen);

        document.querySelectorAll("[data-home-target]").forEach((button) => {
            button.addEventListener("click", () => activateTab(button.dataset.homeTarget));
        });

        document.querySelectorAll("[data-tab-target]").forEach((button) => {
            button.addEventListener("click", () => activateTab(button.dataset.tabTarget));
        });

        showHomeScreen();

        return {
            activateTab,
            showHomeScreen,
            getActiveTab() {
                return activeTab;
            }
        };
    }

    App.navigation = { initNavigation };
})();
