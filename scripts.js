
        const GOALS_KEY = "qlct_savings_goals";
        const TX_KEY = "transactions";
        const SETTINGS_KEY = "qlct_settings";
        const THEME_KEY = "qlct_theme";
        const NAME_KEY = "qlct_user_name";
        const USERS_KEY = "qlct_users";
        const CURRENT_USER_KEY = "qlct_current_user";
        const REMEMBER_USER_KEY = "qlct_remember_user";

        const SAMPLE_GOALS = [
            { id: 1, name: "Quỹ dự phòng", targetAmount: 10000000, currentAmount: 2500000 }
        ];

        const ROUTE_TITLES = {
            home: "Trang chủ | Quản lý chi tiêu",
            goals: "Mục tiêu tiết kiệm | Quản lý chi tiêu",
            history: "Lịch sử giao dịch | Quản lý chi tiêu",
            report: "Báo cáo thống kê | Quản lý chi tiêu",
            settings: "Cài đặt | Quản lý chi tiêu",
            register: "Đăng ký | Quản lý chi tiêu",
            login: "Đăng nhập | Quản lý chi tiêu"
        };

        let currentRoute = "home";
        let goals = [];
        let activeDepositGoalId = null;
        let toastTimer = null;
        let pendingConfirmCallback = null;

        // Biến trạng thái cho trang Lịch sử giao dịch và Báo cáo
        let historyApi = null;
        let reportApi = null;

        /* ==================== TIỆN ÍCH CHUNG ==================== */
        function toggleMenu() {
            const navbar = document.querySelector(".navbar");
            if (navbar) {
                navbar.classList.toggle("active");
            }
        }

        function closeMobileMenu() {
            const navbar = document.querySelector(".navbar");
            if (navbar) {
                navbar.classList.remove("active");
            }
        }

        function showToast(msg) {
            const toast = document.getElementById("toast");
            if (!toast) return;
            toast.textContent = msg;
            toast.classList.add("visible");
            clearTimeout(toastTimer);
            toastTimer = setTimeout(function () {
                toast.classList.remove("visible");
            }, 2600);
        }

        // Hộp thoại xác nhận tùy chỉnh thay thế confirm()
        function openConfirmModal(message, onConfirm, titleText) {
            const modal = document.getElementById("confirmModal");
            if (!modal) {
                if (typeof onConfirm === "function") onConfirm();
                return;
            }
            document.getElementById("confirmModalTitle").textContent = titleText || "Xác nhận thao tác";
            document.getElementById("confirmModalMessage").textContent = message;
            pendingConfirmCallback = onConfirm;
            modal.classList.add("open");
            document.body.style.overflow = "hidden";
        }

        function closeConfirmModal() {
            const modal = document.getElementById("confirmModal");
            if (!modal) return;
            modal.classList.remove("open");
            if (!document.querySelector(".modal.open")) {
                document.body.style.overflow = "";
            }
            pendingConfirmCallback = null;
        }

        function formatMoney(amount) {
            const num = Math.round(Number(amount) || 0);
            return num.toLocaleString("vi-VN") + " đ";
        }

        function formatDate(value) {
            if (!value) return "-";
            const parts = String(value).split("-");
            return parts.length === 3 ? parts[2] + "/" + parts[1] + "/" + parts[0] : value;
        }

        function toDateString(date) {
            const y = date.getFullYear();
            const m = String(date.getMonth() + 1).padStart(2, "0");
            const d = String(date.getDate()).padStart(2, "0");
            return y + "-" + m + "-" + d;
        }

        function isValidDate(value) {
            if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
            const parts = value.split("-").map(Number);
            const parsed = new Date(parts[0], parts[1] - 1, parts[2]);
            return parsed.getFullYear() === parts[0] &&
                parsed.getMonth() === parts[1] - 1 &&
                parsed.getDate() === parts[2];
        }

        function showErrorBox(elementId, message) {
            const box = elementId ? document.getElementById(elementId) : null;
            if (!box) return;
            box.textContent = message;
            box.classList.remove("hidden");
            box.classList.add("error");
            box.classList.remove("success");
        }

        function hideErrorBox(elementId) {
            const box = elementId ? document.getElementById(elementId) : null;
            if (!box) return;
            box.textContent = "";
            box.classList.add("hidden");
            box.classList.remove("error", "success");
        }

        function readJson(key, fallback, errorBoxId) {
            try {
                const raw = localStorage.getItem(key);
                return raw ? JSON.parse(raw) : fallback;
            } catch (err) {
                showErrorBox(errorBoxId, "Không thể đọc dữ liệu đã lưu trong trình duyệt.");
                return fallback;
            }
        }

        function saveJson(key, value) {
            try {
                localStorage.setItem(key, JSON.stringify(value));
                return true;
            } catch (err) {
                return false;
            }
        }

        function getValidTransactions(errorBoxId) {
            const list = readJson(TX_KEY, [], errorBoxId);
            if (!Array.isArray(list)) return [];
            const result = [];
            for (let i = 0; i < list.length; i++) {
                const item = list[i];
                if (!item || typeof item !== "object") continue;
                const amount = Number(item.amount);
                if (!isValidDate(item.date) || !Number.isFinite(amount) || amount <= 0) continue;
                if (item.type !== "income" && item.type !== "expense") continue;
                result.push({
                    id: item.id !== undefined && item.id !== null && item.id !== "" ? item.id : Date.now() + i,
                    date: item.date,
                    type: item.type,
                    category: String(item.category || "").trim() || "Chưa phân loại",
                    description: String(item.description || item.note || "").trim(),
                    amount: amount
                });
            }
            return result;
        }

        function applyTheme(theme) {
            const isDark = theme === "dark";
            document.body.classList.toggle("dark", isDark);
            document.documentElement.classList.toggle("dark", isDark);
            if (reportApi && typeof reportApi.refreshChartsTheme === "function") {
                reportApi.refreshChartsTheme();
            }
        }

        function getUserDisplayName() {
            const settings = readJson(SETTINGS_KEY, {});
            const currentUser = readJson(CURRENT_USER_KEY, null);
            return String(settings.fullName || localStorage.getItem(NAME_KEY) || (currentUser && currentUser.username) || "").trim();
        }

        function updateHeaderUser() {
            const settings = readJson(SETTINGS_KEY, {});
            const savedName = getUserDisplayName();
            const displayName = savedName || "Tài khoản";
            const initials = savedName
                ? savedName.split(/\s+/).filter(Boolean).map(function (p) { return p[0]; }).join("").slice(0, 2).toUpperCase()
                : "TK";

            const nameEl = document.getElementById("headerUserName");
            const avatarEl = document.getElementById("headerUserAvatar");
            if (nameEl) nameEl.textContent = displayName;
            if (avatarEl) {
                avatarEl.textContent = "";
                if (settings.avatarDataUrl) {
                    const img = document.createElement("img");
                    img.src = settings.avatarDataUrl;
                    img.alt = "Ảnh đại diện";
                    avatarEl.appendChild(img);
                } else {
                    avatarEl.textContent = initials;
                }
            }
        }

        function csvCell(value) {
            const text = String(value === null || value === undefined ? "" : value);
            return '"' + text.replace(/"/g, '""') + '"';
        }

        function exportTransactionsCsv(list, filename) {
            const rows = [["Ngày", "Danh mục", "Mô tả", "Loại giao dịch", "Số tiền"]];
            for (let i = 0; i < list.length; i++) {
                const item = list[i];
                rows.push([
                    item.date,
                    item.category,
                    item.description || "Không có",
                    item.type === "income" ? "Thu nhập" : "Chi tiêu",
                    item.amount
                ]);
            }
            const content = "\uFEFF" + rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n");
            const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        }

        /* ==================== ĐIỀU HƯỚNG ĐA TRANG TRÊN 1 FILE ==================== */
        function normalizeRoute(route) {
            const aliasMap = {
                "": "home",
                "home": "home",
                "index": "home",
                "index.html": "home",
                "goals": "goals",
                "goals.html": "goals",
                "history": "history",
                "lsgd": "history",
                "lsgd.html": "history",
                "report": "report",
                "bctk": "report",
                "bctk.html": "report",
                "settings": "settings",
                "settings.html": "settings",
                "register": "register",
                "register.html": "register",
                "login": "login",
                "login.html": "login"
            };
            const clean = String(route || "").replace(/^#/, "").trim().toLowerCase();
            return aliasMap[clean] || "home";
        }

        function navigateTo(route, updateHash) {
            const targetRoute = normalizeRoute(route);
            currentRoute = targetRoute;

            document.querySelectorAll(".page-view").forEach(function (view) {
                view.classList.add("hidden");
            });
            const activeSection = document.getElementById("page-" + targetRoute);
            if (activeSection) {
                activeSection.classList.remove("hidden");
            }

            document.querySelectorAll("[data-route]").forEach(function (el) {
                if (el.classList.contains("nav-link")) {
                    el.classList.toggle("active", el.getAttribute("data-route") === targetRoute);
                }
            });

            document.title = ROUTE_TITLES[targetRoute] || "Quản lý chi tiêu | CT188";
            closeMobileMenu();

            if (updateHash !== false) {
                const desiredHash = "#" + targetRoute;
                if (window.location.hash !== desiredHash) {
                    window.location.hash = desiredHash;
                }
            }

            // Đồng bộ dữ liệu khi chuyển trang
            updateHeaderUser();
            if (targetRoute === "home") {
                renderHomeDashboard();
            } else if (targetRoute === "goals") {
                renderGoals();
            } else if (targetRoute === "history" && historyApi) {
                historyApi.refresh();
            } else if (targetRoute === "report" && reportApi) {
                reportApi.refresh();
            } else if (targetRoute === "settings" && typeof syncSettingsView === "function") {
                syncSettingsView();
            }

            window.scrollTo({ top: 0, behavior: "smooth" });
        }

        function initRouter() {
            document.addEventListener("click", function (e) {
                const link = e.target.closest("a[data-route]");
                if (!link) return;
                e.preventDefault();
                navigateTo(link.getAttribute("data-route"), true);
            });

            window.addEventListener("hashchange", function () {
                navigateTo(window.location.hash, false);
            });

            const initialRoute = normalizeRoute(window.location.hash);
            navigateTo(initialRoute, false);
        }

        /* ==================== MODAL CHUNG (MỤC TIÊU & GIAO DỊCH NHANH) ==================== */
        function openModal() {
            const modal = document.getElementById("goalModal");
            if (!modal) return;
            modal.classList.add("open");
            document.body.style.overflow = "hidden";
        }

        function closeModal() {
            const modal = document.getElementById("goalModal");
            const form = document.getElementById("goalForm");
            if (!modal || !form) return;
            modal.classList.remove("open");
            if (!document.querySelector(".modal.open")) {
                document.body.style.overflow = "";
            }
            form.reset();
            document.getElementById("currentAmount").value = 0;
        }

        function openDepositModal(id) {
            const goal = goals.find(function (g) { return g.id === id; });
            const modal = document.getElementById("depositModal");
            if (!goal || !modal) return;
            activeDepositGoalId = id;
            document.getElementById("depositModalTitle").textContent = "Thêm tiền: " + goal.name;
            document.getElementById("depositAmount").value = "";
            modal.classList.add("open");
            document.body.style.overflow = "hidden";
        }

        function closeDepositModal() {
            const modal = document.getElementById("depositModal");
            const form = document.getElementById("depositForm");
            if (!modal || !form) return;
            modal.classList.remove("open");
            if (!document.querySelector(".modal.open")) {
                document.body.style.overflow = "";
            }
            form.reset();
            activeDepositGoalId = null;
        }

        function addQuickAmount(value) {
            const input = document.getElementById("depositAmount");
            if (!input) return;
            input.value = (parseFloat(input.value) || 0) + value;
        }

        function openQuickTxModal() {
            const modal = document.getElementById("quickTxModal");
            const form = document.getElementById("quickTxForm");
            if (!modal || !form) return;
            form.reset();
            document.getElementById("quickTxDate").value = toDateString(new Date());
            document.getElementById("quickTxType").value = "expense";
            modal.classList.add("open");
            document.body.style.overflow = "hidden";
        }

        function closeQuickTxModal() {
            const modal = document.getElementById("quickTxModal");
            const form = document.getElementById("quickTxForm");
            if (!modal || !form) return;
            modal.classList.remove("open");
            if (!document.querySelector(".modal.open")) {
                document.body.style.overflow = "";
            }
            form.reset();
        }

        function handleOutsideClick(event, modalId) {
            if (event.target.id === modalId) {
                if (modalId === "goalModal") closeModal();
                if (modalId === "depositModal") closeDepositModal();
                if (modalId === "quickTxModal") closeQuickTxModal();
            }
        }

        /* ==================== MỤC TIÊU TIẾT KIỆM ==================== */
        function loadGoalsList() {
            const raw = localStorage.getItem(GOALS_KEY);
            if (raw === null) {
                goals = SAMPLE_GOALS.map(function (g) { return Object.assign({}, g); });
                saveJson(GOALS_KEY, goals);
                return;
            }
            const parsed = readJson(GOALS_KEY, [], "storageError");
            goals = Array.isArray(parsed) ? parsed.filter(function (g) {
                return g && String(g.name || "").trim() &&
                    Number.isFinite(Number(g.targetAmount)) && Number(g.targetAmount) > 0 &&
                    Number.isFinite(Number(g.currentAmount)) && Number(g.currentAmount) >= 0;
            }).map(function (g, idx) {
                return {
                    id: g.id !== undefined && g.id !== null && g.id !== "" ? g.id : Date.now() + idx,
                    name: String(g.name).trim(),
                    targetAmount: Number(g.targetAmount),
                    currentAmount: Number(g.currentAmount)
                };
            }) : [];
        }

        function restoreSampleGoals() {
            const existing = goals.find(function (g) { return g.name === "Quỹ dự phòng"; });
            if (!existing) {
                goals.unshift({
                    id: Date.now(),
                    name: "Quỹ dự phòng",
                    targetAmount: 10000000,
                    currentAmount: 2500000
                });
                saveJson(GOALS_KEY, goals);
                renderGoals();
                showToast("Đã tải mục tiêu mẫu Quỹ dự phòng.");
            } else {
                showToast("Mục tiêu mẫu Quỹ dự phòng đã có trong danh sách.");
            }
        }

        function calcGoalPercent(current, target) {
            const isCompleted = current >= target && target > 0;
            const rawPercent = target > 0 ? Math.floor((current / target) * 100) : 0;
            return isCompleted ? 100 : Math.min(Math.max(rawPercent, 0), 99);
        }

        function renderHomeGoals() {
            const listEl = document.getElementById("homeGoalList");
            if (!listEl) return;

            let totalSaved = 0;
            for (let i = 0; i < goals.length; i++) {
                totalSaved += Number(goals[i].currentAmount) || 0;
            }
            const savedEl = document.getElementById("homeTotalSaved");
            const countEl = document.getElementById("homeGoalCountText");
            if (savedEl) savedEl.textContent = formatMoney(totalSaved);
            if (countEl) countEl.textContent = goals.length + " mục tiêu";

            listEl.innerHTML = "";
            if (goals.length === 0) {
                const empty = document.createElement("p");
                empty.className = "empty-message";
                empty.textContent = "Chưa có mục tiêu tiết kiệm nào.";
                listEl.appendChild(empty);
                return;
            }

            goals.forEach(function (goal) {
                const current = Number(goal.currentAmount) || 0;
                const target = Number(goal.targetAmount) || 0;
                const isCompleted = current >= target && target > 0;
                const percent = calcGoalPercent(current, target);

                const item = document.createElement("div");
                item.className = "home-goal-item" + (isCompleted ? " completed" : "");

                const head = document.createElement("div");
                head.className = "home-goal-head";
                const title = document.createElement("strong");
                title.textContent = goal.name;
                const badge = document.createElement("span");
                badge.className = "badge-percent" + (isCompleted ? " completed" : "");
                badge.textContent = isCompleted ? "Hoàn thành" : percent + "%";
                head.appendChild(title);
                head.appendChild(badge);

                const barWrap = document.createElement("div");
                barWrap.className = "progress-container";
                const bar = document.createElement("div");
                bar.className = "progress-bar" + (isCompleted ? " completed" : "");
                bar.style.width = percent + "%";
                barWrap.appendChild(bar);

                const foot = document.createElement("div");
                foot.className = "home-goal-foot";
                const moneyText = document.createElement("span");
                moneyText.textContent = formatMoney(current) + " / " + formatMoney(target);

                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "btn btn-sm";
                btn.textContent = "+ Cập nhật";
                btn.onclick = function () { openDepositModal(goal.id); };

                foot.appendChild(moneyText);
                foot.appendChild(btn);

                item.appendChild(head);
                item.appendChild(barWrap);
                item.appendChild(foot);
                listEl.appendChild(item);
            });
        }

        function renderGoals() {
            renderHomeGoals();

            const container = document.getElementById("goalContainer");
            if (!container) return;
            container.innerHTML = "";

            let totalSaved = 0;
            let totalTarget = 0;
            let totalCapped = 0;

            for (let i = 0; i < goals.length; i++) {
                const cur = Number(goals[i].currentAmount) || 0;
                const tgt = Number(goals[i].targetAmount) || 0;
                totalSaved += cur;
                totalTarget += tgt;
                if (tgt > 0) totalCapped += Math.min(Math.max(cur, 0), tgt);
            }

            let overallPercent = 0;
            if (totalTarget > 0) {
                overallPercent = Math.floor((totalCapped / totalTarget) * 100);
                if (totalCapped < totalTarget && overallPercent >= 100) overallPercent = 99;
                if (overallPercent > 100) overallPercent = 100;
            }

            document.getElementById("totalSaved").textContent = formatMoney(totalSaved);
            document.getElementById("totalTarget").textContent = formatMoney(totalTarget);
            document.getElementById("overallPercent").textContent = overallPercent + "%";
            document.getElementById("goalCountText").textContent = goals.length + " mục tiêu";

            if (goals.length === 0) {
                const empty = document.createElement("div");
                empty.className = "empty-state";
                empty.textContent = "Chưa có mục tiêu tiết kiệm nào. Hãy bấm + Tạo mục tiêu hoặc Tải mục tiêu mẫu để bắt đầu.";
                container.appendChild(empty);
                return;
            }

            goals.forEach(function (goal) {
                const current = Number(goal.currentAmount) || 0;
                const target = Number(goal.targetAmount) || 0;
                const isCompleted = current >= target && target > 0;
                const rawPercent = target > 0 ? Math.floor((current / target) * 100) : 0;
                const percent = isCompleted ? 100 : Math.min(Math.max(rawPercent, 0), 99);
                const remaining = Math.max(target - current, 0);

                const card = document.createElement("div");
                card.className = "goal-card" + (isCompleted ? " completed" : "");

                const top = document.createElement("div");
                top.className = "card-top";
                const h3 = document.createElement("h3");
                h3.textContent = goal.name;
                const badge = document.createElement("span");
                badge.className = "badge-percent" + (isCompleted ? " completed" : "");
                badge.textContent = isCompleted ? "Hoàn thành" : percent + "%";
                top.appendChild(h3);
                top.appendChild(badge);

                const info = document.createElement("div");
                info.className = "card-info";
                const s1 = document.createElement("span");
                s1.textContent = "Đã tiết kiệm: ";
                const st1 = document.createElement("strong");
                st1.textContent = formatMoney(current);
                s1.appendChild(st1);
                const s2 = document.createElement("span");
                s2.textContent = "Mục tiêu: ";
                const st2 = document.createElement("strong");
                st2.textContent = formatMoney(target);
                s2.appendChild(st2);
                info.appendChild(s1);
                info.appendChild(s2);

                const barWrap = document.createElement("div");
                barWrap.className = "progress-container";
                const bar = document.createElement("div");
                bar.className = "progress-bar" + (isCompleted ? " completed" : "");
                bar.style.width = percent + "%";
                barWrap.appendChild(bar);

                const bottom = document.createElement("div");
                bottom.className = "card-bottom";
                const status = document.createElement("span");
                if (isCompleted) {
                    status.className = "status-done";
                    status.textContent = "Hoàn thành";
                } else {
                    status.textContent = "Còn " + formatMoney(remaining);
                }

                const actions = document.createElement("div");
                actions.className = "card-actions";
                const addBtn = document.createElement("button");
                addBtn.type = "button";
                addBtn.className = "btn btn-sm";
                addBtn.textContent = "+ Cập nhật";
                addBtn.onclick = function () { openDepositModal(goal.id); };

                const delBtn = document.createElement("button");
                delBtn.type = "button";
                delBtn.className = "btn btn-danger btn-sm";
                delBtn.textContent = "Xóa";
                delBtn.onclick = function () { deleteGoal(goal.id); };

                actions.appendChild(addBtn);
                actions.appendChild(delBtn);
                bottom.appendChild(status);
                bottom.appendChild(actions);

                card.appendChild(top);
                card.appendChild(info);
                card.appendChild(barWrap);
                card.appendChild(bottom);
                container.appendChild(card);
            });
        }

        function deleteGoal(id) {
            openConfirmModal("Bạn có chắc chắn muốn xóa mục tiêu này?", function () {
                goals = goals.filter(function (g) { return g.id !== id; });
                saveJson(GOALS_KEY, goals);
                renderGoals();
                showToast("Đã xóa mục tiêu tiết kiệm.");
            }, "Xóa mục tiêu");
        }

        function initGoalsModule() {
            loadGoalsList();

            const now = new Date();
            const monthText = "Tháng " + (now.getMonth() + 1) + "/" + now.getFullYear();
            const monthBadge = document.getElementById("currentMonth");
            const homeMonthBadge = document.getElementById("homeMonthBadge");
            if (monthBadge) monthBadge.textContent = monthText;
            if (homeMonthBadge) homeMonthBadge.textContent = monthText;

            document.getElementById("goalForm").addEventListener("submit", function (e) {
                e.preventDefault();
                const name = document.getElementById("goalName").value.trim();
                const target = Number(document.getElementById("targetAmount").value);
                const current = Number(document.getElementById("currentAmount").value || 0);

                if (!name) {
                    showToast("Vui lòng nhập tên mục tiêu!");
                    return;
                }
                if (!Number.isFinite(target) || target <= 0) {
                    showToast("Số tiền mục tiêu phải lớn hơn 0!");
                    return;
                }
                if (!Number.isFinite(current) || current < 0) {
                    showToast("Số tiền hiện tại phải lớn hơn hoặc bằng 0!");
                    return;
                }

                goals.push({ id: Date.now(), name: name, targetAmount: target, currentAmount: current });
                if (!saveJson(GOALS_KEY, goals)) {
                    goals.pop();
                    showToast("Không thể lưu dữ liệu mục tiêu.");
                    return;
                }
                renderGoals();
                closeModal();
                showToast("Đã tạo mục tiêu tiết kiệm mới.");
            });

            document.getElementById("depositForm").addEventListener("submit", function (e) {
                e.preventDefault();
                const amount = Number(document.getElementById("depositAmount").value);
                if (!Number.isFinite(amount) || amount <= 0) {
                    showToast("Số tiền cộng thêm phải lớn hơn 0!");
                    return;
                }

                const goal = goals.find(function (g) { return g.id === activeDepositGoalId; });
                if (!goal) {
                    closeDepositModal();
                    return;
                }

                goal.currentAmount += amount;
                if (!saveJson(GOALS_KEY, goals)) {
                    goal.currentAmount -= amount;
                    showToast("Không thể lưu dữ liệu mục tiêu.");
                    return;
                }
                renderGoals();
                closeDepositModal();
                showToast("Đã cộng thêm " + formatMoney(amount) + " vào mục tiêu.");
            });

            renderGoals();
        }

        /* ==================== TRANG CHỦ ==================== */
        function renderHomeDashboard() {
            const recentEl = document.getElementById("recentTransactionList");
            if (!recentEl) return;

            const userName = getUserDisplayName() || "Bạn";
            document.getElementById("homeUserName").textContent = userName;

            const now = new Date();
            const monthLabel = "Tháng " + (now.getMonth() + 1) + "/" + now.getFullYear();
            const monthPrefix = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
            document.getElementById("homeCurrentMonth").textContent = "Tổng quan thu chi và tiết kiệm " + monthLabel.toLowerCase() + ".";
            document.getElementById("homeMonthLabel1").textContent = monthLabel;
            document.getElementById("homeMonthLabel2").textContent = monthLabel;

            const transactions = getValidTransactions("storageError");
            let totalIncome = 0;
            let totalExpense = 0;
            let monthIncome = 0;
            let monthExpense = 0;

            for (let i = 0; i < transactions.length; i++) {
                const tx = transactions[i];
                const isThisMonth = tx.date.slice(0, 7) === monthPrefix;
                if (tx.type === "income") {
                    totalIncome += tx.amount;
                    if (isThisMonth) monthIncome += tx.amount;
                } else {
                    totalExpense += tx.amount;
                    if (isThisMonth) monthExpense += tx.amount;
                }
            }

            const balance = totalIncome - totalExpense;
            const balEl = document.getElementById("homeBalance");
            balEl.textContent = formatMoney(balance);
            balEl.className = "summary-value " + (balance < 0 ? "expense-text" : "balance-text");
            document.getElementById("homeMonthIncome").textContent = formatMoney(monthIncome);
            document.getElementById("homeMonthExpense").textContent = formatMoney(monthExpense);

            const recentList = transactions.slice().sort(function (a, b) {
                if (b.date !== a.date) return b.date.localeCompare(a.date);
                return Number(b.id) - Number(a.id);
            }).slice(0, 5);

            recentEl.innerHTML = "";
            document.getElementById("homeEmptyTx").classList.toggle("hidden", recentList.length > 0);

            recentList.forEach(function (item) {
                const tr = document.createElement("tr");
                const tdDate = document.createElement("td");
                tdDate.textContent = formatDate(item.date);
                const tdCat = document.createElement("td");
                tdCat.textContent = item.category;
                const tdDesc = document.createElement("td");
                tdDesc.textContent = item.description || "Không có";
                const tdAmount = document.createElement("td");
                tdAmount.className = "text-right " + (item.type === "income" ? "income-text" : "expense-text");
                tdAmount.textContent = (item.type === "income" ? "+ " : "- ") + formatMoney(item.amount);
                tr.append(tdDate, tdCat, tdDesc, tdAmount);
                recentEl.appendChild(tr);
            });

            renderHomeGoals();
        }

        function initHomeModule() {
            const quickForm = document.getElementById("quickTxForm");
            if (quickForm) {
                quickForm.addEventListener("submit", function (e) {
                    e.preventDefault();
                    const date = document.getElementById("quickTxDate").value;
                    const category = document.getElementById("quickTxCategory").value.trim();
                    const amount = Number(document.getElementById("quickTxAmount").value);

                    if (!isValidDate(date)) {
                        showToast("Vui lòng chọn ngày hợp lệ.");
                        return;
                    }
                    if (!category) {
                        showToast("Vui lòng nhập danh mục.");
                        return;
                    }
                    if (!Number.isFinite(amount) || amount <= 0) {
                        showToast("Số tiền phải lớn hơn 0.");
                        return;
                    }

                    const list = getValidTransactions();
                    list.push({
                        id: Date.now() + Math.floor(Math.random() * 1000),
                        date: date,
                        type: document.getElementById("quickTxType").value,
                        category: category,
                        description: document.getElementById("quickTxDescription").value.trim(),
                        amount: amount
                    });

                    if (!saveJson(TX_KEY, list)) {
                        showToast("Không thể lưu giao dịch.");
                        return;
                    }
                    closeQuickTxModal();
                    renderHomeDashboard();
                    if (historyApi) historyApi.refresh();
                    if (reportApi) reportApi.refresh();
                    showToast("Đã thêm giao dịch nhanh.");
                });
            }

            renderHomeDashboard();
        }

        /* ==================== TRANG LỊCH SỬ GIAO DỊCH ==================== */
        function initHistoryModule() {
            const listEl = document.getElementById("transactionList");
            if (!listEl) return;

            let transactions = getValidTransactions("storageError");
            let selectedId = null;
            const popup = document.getElementById("transactionPopup");
            const detailView = document.getElementById("detailView");
            const editView = document.getElementById("editView");

            function updateCategoryOptions() {
                const select = document.getElementById("categoryFilter");
                const oldVal = select.value;
                select.innerHTML = '<option value="all">Tất cả danh mục</option>';
                const categories = [];
                for (let i = 0; i < transactions.length; i++) {
                    const cat = transactions[i].category;
                    if (cat && categories.indexOf(cat) === -1) categories.push(cat);
                }
                categories.sort(function (a, b) { return a.localeCompare(b, "vi"); });
                for (let j = 0; j < categories.length; j++) {
                    select.appendChild(new Option(categories[j], categories[j]));
                }
                if (categories.indexOf(oldVal) !== -1) select.value = oldVal;
            }

            function renderTransactions() {
                const keyword = document.getElementById("searchInput").value.trim().toLowerCase();
                const start = document.getElementById("startDate").value;
                const end = document.getElementById("endDate").value;
                const type = document.getElementById("typeFilter").value;
                const category = document.getElementById("categoryFilter").value;

                const filtered = transactions.filter(function (item) {
                    const text = (item.category + " " + item.description).toLowerCase();
                    return (!keyword || text.indexOf(keyword) !== -1) &&
                        (!start || item.date >= start) &&
                        (!end || item.date <= end) &&
                        (type === "all" || item.type === type) &&
                        (category === "all" || item.category === category);
                }).sort(function (a, b) {
                    if (b.date !== a.date) return b.date.localeCompare(a.date);
                    return Number(b.id) - Number(a.id);
                });

                listEl.innerHTML = "";
                let totalIncome = 0;
                let totalExpense = 0;

                filtered.forEach(function (item) {
                    const tr = document.createElement("tr");
                    const cells = [formatDate(item.date), item.category, item.description || "Không có"];
                    cells.forEach(function (val) {
                        const td = document.createElement("td");
                        td.textContent = val;
                        tr.appendChild(td);
                    });

                    const typeTd = document.createElement("td");
                    const badge = document.createElement("span");
                    badge.className = "type-badge " + item.type;
                    badge.textContent = item.type === "income" ? "Thu nhập" : "Chi tiêu";
                    typeTd.appendChild(badge);
                    tr.appendChild(typeTd);

                    const amountTd = document.createElement("td");
                    amountTd.className = "text-right " + (item.type === "income" ? "income-text" : "expense-text");
                    amountTd.textContent = (item.type === "income" ? "+ " : "- ") + formatMoney(item.amount);
                    tr.appendChild(amountTd);

                    const actionTd = document.createElement("td");
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "btn btn-sm";
                    btn.textContent = "Xem";
                    btn.onclick = function () { showDetails(item.id); };
                    actionTd.appendChild(btn);
                    tr.appendChild(actionTd);

                    listEl.appendChild(tr);
                    if (item.type === "income") totalIncome += item.amount;
                    else totalExpense += item.amount;
                });

                const balance = totalIncome - totalExpense;
                const balanceEl = document.getElementById("balanceTotal");
                document.getElementById("incomeTotal").textContent = formatMoney(totalIncome);
                document.getElementById("expenseTotal").textContent = formatMoney(totalExpense);
                balanceEl.textContent = formatMoney(balance);
                balanceEl.className = "summary-value " + (balance < 0 ? "expense-text" : "balance-text");
                document.getElementById("emptyMessage").classList.toggle("hidden", filtered.length > 0);
            }

            function showDetails(id) {
                const item = transactions.find(function (t) { return t.id === id; });
                if (!item) return;
                selectedId = id;
                document.getElementById("detailDate").textContent = formatDate(item.date);
                document.getElementById("detailType").textContent = item.type === "income" ? "Thu nhập" : "Chi tiêu";
                document.getElementById("detailCategory").textContent = item.category;
                document.getElementById("detailDescription").textContent = item.description || "Không có mô tả";
                document.getElementById("detailAmount").textContent = formatMoney(item.amount);
                detailView.classList.remove("hidden");
                editView.classList.add("hidden");
                popup.classList.add("open");
                document.body.style.overflow = "hidden";
            }

            function openEditForm(id) {
                document.getElementById("transactionForm").reset();
                selectedId = id;
                if (id === null) {
                    document.getElementById("formTitle").textContent = "Thêm giao dịch";
                    document.getElementById("transactionDate").value = toDateString(new Date());
                    document.getElementById("transactionType").value = "expense";
                } else {
                    const item = transactions.find(function (t) { return t.id === id; });
                    if (!item) return;
                    document.getElementById("formTitle").textContent = "Sửa giao dịch";
                    document.getElementById("transactionDate").value = item.date;
                    document.getElementById("transactionType").value = item.type;
                    document.getElementById("transactionCategory").value = item.category;
                    document.getElementById("transactionDescription").value = item.description;
                    document.getElementById("transactionAmount").value = item.amount;
                }
                detailView.classList.add("hidden");
                editView.classList.remove("hidden");
                popup.classList.add("open");
                document.body.style.overflow = "hidden";
            }

            function closePopup() {
                popup.classList.remove("open");
                if (!document.querySelector(".modal.open")) {
                    document.body.style.overflow = "";
                }
                selectedId = null;
            }

            document.getElementById("transactionForm").addEventListener("submit", function (e) {
                e.preventDefault();
                const date = document.getElementById("transactionDate").value;
                const category = document.getElementById("transactionCategory").value.trim();
                const amount = Number(document.getElementById("transactionAmount").value);

                if (!isValidDate(date)) {
                    showToast("Vui lòng chọn ngày hợp lệ.");
                    return;
                }
                if (!category) {
                    showToast("Vui lòng nhập danh mục.");
                    return;
                }
                if (!Number.isFinite(amount) || amount <= 0) {
                    showToast("Số tiền phải lớn hơn 0.");
                    return;
                }

                const item = {
                    id: selectedId !== null ? selectedId : Date.now() + Math.floor(Math.random() * 1000),
                    date: date,
                    type: document.getElementById("transactionType").value,
                    category: category,
                    description: document.getElementById("transactionDescription").value.trim(),
                    amount: amount
                };

                if (selectedId !== null) {
                    transactions = transactions.map(function (oldItem) {
                        return oldItem.id === selectedId ? item : oldItem;
                    });
                } else {
                    transactions.push(item);
                }

                if (!saveJson(TX_KEY, transactions)) {
                    showToast("Không thể lưu dữ liệu giao dịch.");
                    return;
                }
                updateCategoryOptions();
                renderTransactions();
                renderHomeDashboard();
                if (reportApi) reportApi.refresh();
                closePopup();
                showToast("Đã lưu giao dịch.");
            });

            document.getElementById("addButton").onclick = function () { openEditForm(null); };
            document.getElementById("editButton").onclick = function () { openEditForm(selectedId); };
            document.getElementById("deleteButton").onclick = function () {
                const targetId = selectedId;
                openConfirmModal("Bạn có chắc muốn xóa giao dịch này không?", function () {
                    transactions = transactions.filter(function (t) { return t.id !== targetId; });
                    saveJson(TX_KEY, transactions);
                    updateCategoryOptions();
                    renderTransactions();
                    renderHomeDashboard();
                    if (reportApi) reportApi.refresh();
                    closePopup();
                    showToast("Đã xóa giao dịch.");
                }, "Xóa giao dịch");
            };

            document.getElementById("closePopupButton").onclick = closePopup;
            document.getElementById("closeEditButton").onclick = closePopup;
            document.getElementById("cancelEditButton").onclick = function () {
                if (selectedId !== null) showDetails(selectedId);
                else closePopup();
            };

            let lastValidStart = "";
            let lastValidEnd = "";

            document.getElementById("searchInput").addEventListener("input", renderTransactions);
            document.getElementById("typeFilter").addEventListener("change", renderTransactions);
            document.getElementById("categoryFilter").addEventListener("change", renderTransactions);
            ["startDate", "endDate"].forEach(function (id) {
                document.getElementById(id).addEventListener("change", function () {
                    const s = document.getElementById("startDate").value;
                    const e = document.getElementById("endDate").value;
                    if (s && e && s > e) {
                        showToast("Ngày bắt đầu không được lớn hơn ngày kết thúc.");
                        if (id === "startDate") document.getElementById("startDate").value = lastValidStart;
                        else document.getElementById("endDate").value = lastValidEnd;
                        return;
                    }
                    lastValidStart = s;
                    lastValidEnd = e;
                    renderTransactions();
                });
            });

            document.getElementById("resetButton").onclick = function () {
                document.getElementById("searchInput").value = "";
                document.getElementById("startDate").value = "";
                document.getElementById("endDate").value = "";
                lastValidStart = "";
                lastValidEnd = "";
                document.getElementById("typeFilter").value = "all";
                document.getElementById("categoryFilter").value = "all";
                renderTransactions();
            };

            popup.addEventListener("click", function (e) {
                if (e.target === popup) closePopup();
            });

            updateCategoryOptions();
            renderTransactions();

            historyApi = {
                refresh: function () {
                    transactions = getValidTransactions("storageError");
                    updateCategoryOptions();
                    renderTransactions();
                },
                closePopup: closePopup
            };
        }

        /* ==================== TRANG BÁO CÁO THỐNG KÊ ==================== */
        function initReportModule() {
            const tableBody = document.getElementById("transactionTable");
            if (!tableBody) return;

            let allTransactions = getValidTransactions("reportMessage");
            let currentData = [];
            let visibleTransactions = [];
            let currentPage = 1;
            let trendChart = null;
            let categoryChart = null;
            const colors = ["#1d4ed8", "#d97706", "#b91c1c", "#15803d", "#6d28d9", "#0f766e", "#0369a1", "#4d7c0f"];

            function getDateLabel() {
                const s = document.getElementById("reportStartDate").value;
                const e = document.getElementById("reportEndDate").value;
                if (!s && !e) return "Toàn thời gian";
                return (s ? formatDate(s) : "Đầu kỳ") + " - " + (e ? formatDate(e) : "Hiện tại");
            }

            function populateCategories() {
                const select = document.getElementById("reportCategoryFilter");
                const oldVal = select.value;
                const list = [];
                for (let i = 0; i < allTransactions.length; i++) {
                    const cat = allTransactions[i].category;
                    if (list.indexOf(cat) === -1) list.push(cat);
                }
                list.sort(function (a, b) { return a.localeCompare(b, "vi"); });
                select.innerHTML = '<option value="all">Tất cả danh mục</option>';
                list.forEach(function (c) { select.appendChild(new Option(c, c)); });
                if (list.indexOf(oldVal) !== -1) select.value = oldVal;
            }

            function renderStats() {
                let income = 0;
                let expense = 0;
                const catTotals = {};

                currentData.forEach(function (item) {
                    if (item.type === "income") income += item.amount;
                    else {
                        expense += item.amount;
                        catTotals[item.category] = (catTotals[item.category] || 0) + item.amount;
                    }
                });

                const balance = income - expense;
                let topCat = "Chưa có dữ liệu";
                let maxCat = 0;
                for (const key in catTotals) {
                    if (catTotals[key] > maxCat) {
                        maxCat = catTotals[key];
                        topCat = key;
                    }
                }

                const startVal = document.getElementById("reportStartDate").value;
                const endVal = document.getElementById("reportEndDate").value;
                const src = currentData.length ? currentData : allTransactions;
                const dates = src.map(function (t) { return t.date; }).sort();
                const first = startVal ? new Date(startVal + "T00:00:00") : (dates.length ? new Date(dates[0] + "T00:00:00") : null);
                const last = endVal ? new Date(endVal + "T00:00:00") : (dates.length ? new Date(dates[dates.length - 1] + "T00:00:00") : null);
                const days = (first && last) ? Math.max(1, Math.floor((last - first) / 86400000) + 1) : 0;

                document.getElementById("totalIncome").textContent = formatMoney(income);
                document.getElementById("totalExpense").textContent = formatMoney(expense);
                const balEl = document.getElementById("balance");
                balEl.textContent = formatMoney(balance);
                balEl.className = "summary-value " + (balance < 0 ? "expense-text" : "balance-text");
                document.getElementById("savingsRate").textContent = income > 0 ? ((balance / income) * 100).toFixed(1) + "%" : "0%";
                document.getElementById("transactionCount").textContent = currentData.length.toLocaleString("vi-VN");
                document.getElementById("topExpenseCategory").textContent = topCat;
                document.getElementById("averageDailyExpense").textContent = formatMoney(days > 0 ? expense / days : 0);
                document.getElementById("trendCaption").textContent = getDateLabel();
            }

            function getFilteredRows() {
                const kw = document.getElementById("reportSearchInput").value.trim().toLowerCase();
                const sortBy = document.getElementById("sortBy").value;
                const rows = currentData.filter(function (item) {
                    if (!kw) return true;
                    const text = (item.date + " " + formatDate(item.date) + " " + item.category + " " + item.description).toLowerCase();
                    return text.indexOf(kw) !== -1;
                });

                rows.sort(function (a, b) {
                    if (sortBy === "date-asc") return a.date.localeCompare(b.date);
                    if (sortBy === "amount-desc") return b.amount - a.amount;
                    if (sortBy === "amount-asc") return a.amount - b.amount;
                    if (b.date !== a.date) return b.date.localeCompare(a.date);
                    return Number(b.id) - Number(a.id);
                });
                return rows;
            }

            function renderTable() {
                const results = getFilteredRows();
                visibleTransactions = results;
                const pageSize = Number(document.getElementById("pageSize").value);
                const pageCount = Math.ceil(results.length / pageSize);
                currentPage = Math.min(Math.max(currentPage, 1), Math.max(pageCount, 1));
                const startIdx = (currentPage - 1) * pageSize;
                const pageItems = results.slice(startIdx, startIdx + pageSize);

                tableBody.innerHTML = "";
                document.getElementById("reportEmptyMessage").classList.toggle("hidden", results.length > 0);

                pageItems.forEach(function (item) {
                    const tr = document.createElement("tr");
                    const td1 = document.createElement("td");
                    td1.textContent = formatDate(item.date);
                    const td2 = document.createElement("td");
                    td2.textContent = item.category;
                    const td3 = document.createElement("td");
                    td3.textContent = item.description || "Không có";
                    const td4 = document.createElement("td");
                    const badge = document.createElement("span");
                    badge.className = "type-badge " + item.type;
                    badge.textContent = item.type === "income" ? "Thu nhập" : "Chi tiêu";
                    td4.appendChild(badge);
                    const td5 = document.createElement("td");
                    td5.className = "text-right " + (item.type === "income" ? "income-text" : "expense-text");
                    td5.textContent = (item.type === "income" ? "+ " : "- ") + formatMoney(item.amount);
                    tr.append(td1, td2, td3, td4, td5);
                    tableBody.appendChild(tr);
                });

                const shownStart = results.length ? startIdx + 1 : 0;
                const shownEnd = Math.min(startIdx + pageSize, results.length);
                document.getElementById("paginationSummary").textContent = "Hiển thị " + shownStart + "-" + shownEnd + " trong " + results.length + " giao dịch";
                document.getElementById("pageInfo").textContent = (pageCount ? currentPage : 0) + " / " + pageCount;
                document.getElementById("tableSummary").textContent = results.length + " giao dịch (" + getDateLabel() + ")";
                document.getElementById("previousPageBtn").disabled = currentPage <= 1;
                document.getElementById("nextPageBtn").disabled = currentPage >= pageCount;
            }

            function renderCharts() {
                const canvas1 = document.getElementById("incomeExpenseChart");
                const canvas2 = document.getElementById("categoryChart");
                const empty1 = document.getElementById("trendEmpty");
                const empty2 = document.getElementById("categoryEmpty");
                const fb1 = document.getElementById("trendFallback");
                const fb2 = document.getElementById("categoryFallback");

                if (trendChart) { trendChart.destroy(); trendChart = null; }
                if (categoryChart) { categoryChart.destroy(); categoryChart = null; }

                const isDark = document.body.classList.contains("dark");
                const tickColor = isDark ? "#cbd5e1" : "#475569";
                const gridColor = isDark ? "rgba(148, 163, 184, 0.18)" : "rgba(15, 23, 42, 0.08)";

                if (!currentData.length) {
                    canvas1.classList.add("hidden"); fb1.classList.add("hidden"); empty1.classList.remove("hidden");
                } else if (typeof Chart === "undefined") {
                    canvas1.classList.add("hidden"); empty1.classList.add("hidden");
                    fb1.textContent = "Không tải được thư viện biểu đồ Chart.js."; fb1.classList.remove("hidden");
                } else {
                    empty1.classList.add("hidden"); fb1.classList.add("hidden"); canvas1.classList.remove("hidden");
                    const buckets = {};
                    const dates = currentData.map(function (t) { return t.date; }).sort();
                    const sVal = document.getElementById("reportStartDate").value || dates[0];
                    const eVal = document.getElementById("reportEndDate").value || dates[dates.length - 1];
                    const days = Math.floor((new Date(eVal + "T00:00:00") - new Date(sVal + "T00:00:00")) / 86400000) + 1;
                    const daily = days <= 45;

                    currentData.forEach(function (item) {
                        const key = daily ? item.date : item.date.slice(0, 7);
                        if (!buckets[key]) buckets[key] = { income: 0, expense: 0 };
                        buckets[key][item.type] += item.amount;
                    });

                    const keys = Object.keys(buckets).sort();
                    const labels = keys.map(function (k) {
                        return daily ? k.slice(8, 10) + "/" + k.slice(5, 7) : "Th " + k.slice(5, 7) + "/" + k.slice(2, 4);
                    });

                    trendChart = new Chart(canvas1, {
                        type: "bar",
                        data: {
                            labels: labels,
                            datasets: [
                                { label: "Thu nhập", data: keys.map(function (k) { return buckets[k].income; }), backgroundColor: isDark ? "#4ade80" : "#15803d", borderRadius: 4 },
                                { label: "Chi tiêu", data: keys.map(function (k) { return buckets[k].expense; }), backgroundColor: isDark ? "#f87171" : "#b91c1c", borderRadius: 4 }
                            ]
                        },
                        options: {
                            responsive: true,
                            maintainAspectRatio: false,
                            plugins: { legend: { labels: { color: tickColor } } },
                            scales: {
                                x: { ticks: { color: tickColor }, grid: { color: gridColor } },
                                y: { beginAtZero: true, ticks: { color: tickColor }, grid: { color: gridColor } }
                            }
                        }
                    });
                }

                const expTotals = {};
                currentData.forEach(function (item) {
                    if (item.type === "expense") expTotals[item.category] = (expTotals[item.category] || 0) + item.amount;
                });
                const expCats = Object.keys(expTotals).sort(function (a, b) { return expTotals[b] - expTotals[a]; });

                if (!expCats.length) {
                    canvas2.classList.add("hidden"); fb2.classList.add("hidden"); empty2.classList.remove("hidden");
                } else if (typeof Chart === "undefined") {
                    canvas2.classList.add("hidden"); empty2.classList.add("hidden");
                    fb2.textContent = "Không tải được thư viện biểu đồ Chart.js."; fb2.classList.remove("hidden");
                } else {
                    empty2.classList.add("hidden"); fb2.classList.add("hidden"); canvas2.classList.remove("hidden");
                    categoryChart = new Chart(canvas2, {
                        type: "doughnut",
                        data: {
                            labels: expCats,
                            datasets: [{
                                data: expCats.map(function (c) { return expTotals[c]; }),
                                backgroundColor: expCats.map(function (c, idx) { return colors[idx % colors.length]; }),
                                borderColor: isDark ? "#1e293b" : "#ffffff",
                                borderWidth: 2
                            }]
                        },
                        options: {
                            responsive: true,
                            maintainAspectRatio: false,
                            plugins: { legend: { position: "bottom", labels: { color: tickColor } } }
                        }
                    });
                }
            }

            function applyFilters() {
                const s = document.getElementById("reportStartDate").value;
                const e = document.getElementById("reportEndDate").value;
                const msg = document.getElementById("reportMessage");
                if (s && e && s > e) {
                    msg.textContent = "Ngày bắt đầu không được lớn hơn ngày kết thúc.";
                    msg.classList.remove("hidden");
                    msg.classList.add("error");
                    return;
                }
                msg.classList.add("hidden");

                const type = document.getElementById("reportTypeFilter").value;
                const cat = document.getElementById("reportCategoryFilter").value;
                currentData = allTransactions.filter(function (item) {
                    return (!s || item.date >= s) && (!e || item.date <= e) &&
                        (type === "all" || item.type === type) &&
                        (cat === "all" || item.category === cat);
                });
                currentPage = 1;
                renderStats();
                renderTable();
                renderCharts();
            }

            function setPeriod(period) {
                const today = new Date();
                let from = null;
                let to = today;
                if (period === "month") from = new Date(today.getFullYear(), today.getMonth(), 1);
                else if (period === "last-month") {
                    from = new Date(today.getFullYear(), today.getMonth() - 1, 1);
                    to = new Date(today.getFullYear(), today.getMonth(), 0);
                } else if (period === "three-months") from = new Date(today.getFullYear(), today.getMonth() - 2, 1);
                else if (period === "year") from = new Date(today.getFullYear(), 0, 1);
                else if (period === "all") to = null;

                document.getElementById("reportStartDate").value = from ? toDateString(from) : "";
                document.getElementById("reportEndDate").value = to ? toDateString(to) : "";
                document.querySelectorAll(".period-button").forEach(function (btn) {
                    btn.classList.toggle("active", btn.dataset.period === period);
                });
                applyFilters();
            }

            document.getElementById("filterBtn").onclick = applyFilters;
            document.getElementById("resetFiltersBtn").onclick = function () {
                document.getElementById("reportTypeFilter").value = "all";
                document.getElementById("reportCategoryFilter").value = "all";
                document.getElementById("reportSearchInput").value = "";
                setPeriod("month");
            };
            document.getElementById("printBtn").onclick = function () { window.print(); };
            document.getElementById("exportBtn").onclick = function () {
                if (!visibleTransactions.length) {
                    showToast("Không có giao dịch phù hợp để xuất báo cáo.");
                    return;
                }
                exportTransactionsCsv(visibleTransactions, "bao-cao-thu-chi-" + toDateString(new Date()) + ".csv");
                showToast("Đã xuất báo cáo CSV.");
            };
            document.getElementById("reportTypeFilter").addEventListener("change", applyFilters);
            document.getElementById("reportCategoryFilter").addEventListener("change", applyFilters);
            document.getElementById("reportSearchInput").addEventListener("input", function () { currentPage = 1; renderTable(); });
            document.getElementById("pageSize").addEventListener("change", function () { currentPage = 1; renderTable(); });
            document.getElementById("sortBy").addEventListener("change", function () { currentPage = 1; renderTable(); });
            document.getElementById("previousPageBtn").onclick = function () {
                if (currentPage > 1) { currentPage--; renderTable(); }
            };
            document.getElementById("nextPageBtn").onclick = function () {
                const pageCount = Math.ceil(getFilteredRows().length / Number(document.getElementById("pageSize").value));
                if (currentPage < pageCount) { currentPage++; renderTable(); }
            };
            document.querySelectorAll(".period-button").forEach(function (btn) {
                btn.onclick = function () { setPeriod(btn.dataset.period); };
            });
            ["reportStartDate", "reportEndDate"].forEach(function (id) {
                document.getElementById(id).addEventListener("change", function () {
                    document.querySelectorAll(".period-button").forEach(function (b) { b.classList.remove("active"); });
                    applyFilters();
                });
            });

            populateCategories();
            setPeriod("month");

            reportApi = {
                refresh: function () {
                    allTransactions = getValidTransactions("reportMessage");
                    populateCategories();
                    applyFilters();
                },
                refreshChartsTheme: function () {
                    renderCharts();
                }
            };
        }

        /* ==================== TRANG CÀI ĐẶT ==================== */
        let syncSettingsView = null;

        function initSettingsModule() {
            const form = document.getElementById("settingsForm");
            if (!form) return;

            const fullNameInput = document.getElementById("fullName");
            const emailInput = document.getElementById("email");
            const phoneInput = document.getElementById("phone");
            const bioInput = document.getElementById("profileNote");
            const avatarPreview = document.getElementById("avatarPreview");
            const avatarUpload = document.getElementById("avatarUpload");
            let currentAvatar = "";

            function renderAvatar() {
                const name = fullNameInput.value.trim();
                const initials = name ? name.split(/\s+/).filter(Boolean).map(function (p) { return p[0]; }).join("").slice(0, 2).toUpperCase() : "TK";
                avatarPreview.textContent = "";
                if (currentAvatar) {
                    const img = document.createElement("img");
                    img.src = currentAvatar;
                    img.alt = "Ảnh đại diện";
                    avatarPreview.appendChild(img);
                } else {
                    avatarPreview.textContent = initials;
                }
            }

            function saveProfileToUser(settingsData) {
                const user = readJson(CURRENT_USER_KEY, null);
                if (!user || !user.username) return;
                const users = readJson(USERS_KEY, []);
                if (!Array.isArray(users)) return;
                for (let i = 0; i < users.length; i++) {
                    if (users[i].username === user.username) {
                        users[i].fullName = settingsData.fullName || "";
                        users[i].email = settingsData.email || users[i].email || "";
                        users[i].phone = settingsData.phone || users[i].phone || "";
                        users[i].profileNote = settingsData.profileNote || "";
                        users[i].avatarDataUrl = settingsData.avatarDataUrl || "";
                        break;
                    }
                }
                saveJson(USERS_KEY, users);
            }

            syncSettingsView = function () {
                const saved = readJson(SETTINGS_KEY, {}, "settingsError");
                const theme = saved.theme || localStorage.getItem(THEME_KEY) || "light";
                fullNameInput.value = saved.fullName !== undefined ? saved.fullName : (localStorage.getItem(NAME_KEY) || "");
                emailInput.value = saved.email || "";
                phoneInput.value = saved.phone || "";
                bioInput.value = saved.profileNote || "";
                currentAvatar = saved.avatarDataUrl || "";
                document.querySelectorAll('input[name="theme"]').forEach(function (r) {
                    r.checked = r.value === (theme === "dark" ? "dark" : "light");
                });
                renderAvatar();

                const currentUser = readJson(CURRENT_USER_KEY, null);
                const statusEl = document.getElementById("authAccountStatus");
                if (statusEl) {
                    statusEl.textContent = currentUser && currentUser.username
                        ? "Đang đăng nhập: " + currentUser.username
                        : "Chưa đăng nhập";
                }
            };

            syncSettingsView();

            fullNameInput.addEventListener("input", renderAvatar);

            form.addEventListener("submit", function (e) {
                e.preventDefault();
                const checked = document.querySelector('input[name="theme"]:checked');
                const next = readJson(SETTINGS_KEY, {});
                next.fullName = fullNameInput.value.trim();
                next.email = emailInput.value.trim();
                next.phone = phoneInput.value.trim();
                next.profileNote = bioInput.value.trim();
                next.theme = checked ? checked.value : "light";
                next.avatarDataUrl = currentAvatar;

                if (!saveJson(SETTINGS_KEY, next)) {
                    showToast("Không thể lưu cài đặt.");
                    return;
                }
                saveProfileToUser(next);
                if (next.fullName) localStorage.setItem(NAME_KEY, next.fullName);
                else localStorage.removeItem(NAME_KEY);
                localStorage.setItem(THEME_KEY, next.theme);
                applyTheme(next.theme);
                updateHeaderUser();
                renderHomeDashboard();
                renderAvatar();
                showToast("Đã lưu thay đổi vào trình duyệt.");
            });

            document.querySelectorAll('input[name="theme"]').forEach(function (radio) {
                radio.addEventListener("change", function () {
                    if (!radio.checked) return;
                    const t = radio.value === "dark" ? "dark" : "light";
                    const data = readJson(SETTINGS_KEY, {});
                    data.theme = t;
                    saveJson(SETTINGS_KEY, data);
                    localStorage.setItem(THEME_KEY, t);
                    applyTheme(t);
                    showToast(t === "dark" ? "Đã bật chế độ tối." : "Đã bật chế độ sáng.");
                });
            });

            avatarUpload.addEventListener("change", function (e) {
                const file = e.target.files[0];
                if (!file) return;
                if ((file.type !== "image/jpeg" && file.type !== "image/png") || file.size > 2 * 1024 * 1024) {
                    showToast("Vui lòng chọn ảnh JPG hoặc PNG tối đa 2 MB.");
                    e.target.value = "";
                    return;
                }
                const reader = new FileReader();
                reader.onload = function () {
                    currentAvatar = reader.result;
                    const data = readJson(SETTINGS_KEY, {});
                    data.avatarDataUrl = currentAvatar;
                    if (!saveJson(SETTINGS_KEY, data)) {
                        showToast("Không thể lưu ảnh vào localStorage.");
                        return;
                    }
                    saveProfileToUser(data);
                    renderAvatar();
                    updateHeaderUser();
                    showToast("Đã cập nhật ảnh đại diện.");
                };
                reader.readAsDataURL(file);
            });

            document.getElementById("removeAvatarBtn").onclick = function () {
                currentAvatar = "";
                avatarUpload.value = "";
                const data = readJson(SETTINGS_KEY, {});
                data.avatarDataUrl = "";
                saveJson(SETTINGS_KEY, data);
                saveProfileToUser(data);
                renderAvatar();
                updateHeaderUser();
                showToast("Đã xóa ảnh đại diện.");
            };

            document.getElementById("exportCsvBtn").onclick = function () {
                const list = getValidTransactions();
                if (!list.length) {
                    showToast("Chưa có giao dịch nào để xuất CSV.");
                    return;
                }
                exportTransactionsCsv(list, "quan-ly-chi-tieu-giao-dich.csv");
                showToast("Đã xuất tệp CSV giao dịch.");
            };

            document.getElementById("clearDataBtn").onclick = function () {
                openConfirmModal("Bạn có chắc chắn muốn xóa toàn bộ lịch sử giao dịch và mục tiêu tiết kiệm không?", function () {
                    localStorage.removeItem(TX_KEY);
                    goals = [];
                    localStorage.setItem(GOALS_KEY, "[]");
                    renderHomeDashboard();
                    renderGoals();
                    if (historyApi) historyApi.refresh();
                    if (reportApi) reportApi.refresh();
                    showToast("Đã xóa dữ liệu giao dịch và mục tiêu tiết kiệm.");
                }, "Xóa toàn bộ dữ liệu");
            };

            const logoutBtn = document.getElementById("logoutBtn");
            if (logoutBtn) {
                logoutBtn.onclick = function () {
                    const user = readJson(CURRENT_USER_KEY, null);
                    const msg = user
                        ? 'Bạn có chắc chắn muốn đăng xuất khỏi tài khoản "' + user.username + '"?'
                        : "Bạn chưa đăng nhập. Chuyển đến trang đăng nhập?";
                    openConfirmModal(msg, function () {
                        const currentSettings = readJson(SETTINGS_KEY, {});
                        saveProfileToUser(currentSettings);
                        localStorage.removeItem(CURRENT_USER_KEY);
                        localStorage.removeItem(NAME_KEY);
                        saveJson(SETTINGS_KEY, { theme: currentSettings.theme || localStorage.getItem(THEME_KEY) || "light" });
                        updateHeaderUser();
                        syncSettingsView();
                        renderHomeDashboard();
                        showToast("Đã đăng xuất.");
                        navigateTo("login", true);
                    }, "Đăng xuất tài khoản");
                };
            }
        }

        /* ==================== ĐĂNG KÝ & ĐĂNG NHẬP ==================== */
        function isNumber(event) {
            const key = event.which || event.keyCode;
            if (key < 48 || key > 57) return false;
            return true;
        }

        function isRequired(option) {
            const target = option.parentElement.querySelector(".error-mess");
            if (!target) return;
            if (option.value.trim().length === 0) {
                option.classList.add("invalid");
                target.innerText = "*Vui lòng nhập trường này!";
            }
        }

        function clearError(option) {
            const target = option.parentElement.querySelector(".error-mess");
            if (!target) return;
            option.classList.remove("invalid");
            target.innerText = "";
        }

        function showError(input, mess) {
            const target = input.parentElement.querySelector(".error-mess");
            if (!target) return;
            input.classList.add("invalid");
            target.innerText = mess;
        }

        function formValidate() {
            const usernameInput = document.getElementById("user-name");
            const emailInput = document.getElementById("register-email");
            const phoneInput = document.getElementById("phone-number");
            const birthdayInput = document.getElementById("birth-day");
            const passwordInput = document.getElementById("password");
            const confirmInput = document.getElementById("confirm-password");
            if (!confirmInput) return;

            let isValid = true;
            const username = usernameInput.value.trim();
            const email = emailInput.value.trim();
            const phone = phoneInput.value.trim();
            const password = passwordInput.value;

            if (username.length < 3 || username.length > 20) {
                showError(usernameInput, "*Tên tài khoản phải từ 3-20 ký tự.");
                isValid = false;
            } else {
                clearError(usernameInput);
            }

            const emailRegex = /^[\w.-]+@([\w-]+\.)+[a-zA-Z]{2,}$/;
            if (!emailRegex.test(email)) {
                showError(emailInput, "*Email không hợp lệ.");
                isValid = false;
            } else {
                clearError(emailInput);
            }

            const phoneRegex = /^0[35789][0-9]{8}$/;
            if (!phoneRegex.test(phone)) {
                showError(phoneInput, "*Số điện thoại không hợp lệ (VD: 0901234567).");
                isValid = false;
            } else {
                clearError(phoneInput);
            }

            if (!isValidDate(birthdayInput.value) || birthdayInput.value >= toDateString(new Date())) {
                showError(birthdayInput, "*Ngày sinh không hợp lệ.");
                isValid = false;
            } else {
                clearError(birthdayInput);
            }

            const passwordRegex = /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d).{8,}$/;
            if (!passwordRegex.test(password)) {
                showError(passwordInput, "*Mật khẩu phải có ít nhất 8 ký tự, gồm chữ hoa, chữ thường và số.");
                isValid = false;
            } else {
                clearError(passwordInput);
            }

            if (confirmInput.value !== password || !confirmInput.value) {
                showError(confirmInput, "*Mật khẩu xác nhận không khớp.");
                isValid = false;
            } else {
                clearError(confirmInput);
            }

            if (!isValid) return;

            let users = readJson(USERS_KEY, []);
            if (!Array.isArray(users)) users = [];

            for (let i = 0; i < users.length; i++) {
                if (String(users[i].username || "").toLowerCase() === username.toLowerCase()) {
                    showError(usernameInput, "*Tên tài khoản này đã tồn tại.");
                    return;
                }
                if (String(users[i].email || "").toLowerCase() === email.toLowerCase()) {
                    showError(emailInput, "*Email này đã được đăng ký.");
                    return;
                }
            }

            users.push({
                username: username,
                email: email,
                phone: phone,
                birthday: birthdayInput.value,
                password: password
            });

            if (!saveJson(USERS_KEY, users)) {
                showToast("Không thể lưu tài khoản vào bộ nhớ trình duyệt.");
                return;
            }

            document.getElementById("frm").reset();
            showToast("Đăng ký tài khoản thành công! Vui lòng đăng nhập.");
            navigateTo("login", true);
        }

        function initRegisterModule() {
            const inputs = document.querySelectorAll("#page-register .need-validate");
            inputs.forEach(function (input) {
                input.addEventListener("blur", function () { isRequired(this); });
                input.addEventListener("focus", function () { clearError(this); });
            });
        }

        function initLoginModule() {
            const loginForm = document.getElementById("loginForm");
            if (!loginForm) return;

            const usernameInput = document.getElementById("login-username");
            const passwordInput = document.getElementById("login-password");
            const rememberCheckbox = document.getElementById("remember");
            const errorBox = document.getElementById("loginError");

            const remembered = localStorage.getItem(REMEMBER_USER_KEY);
            if (remembered) {
                usernameInput.value = remembered;
                rememberCheckbox.checked = true;
            }

            [usernameInput, passwordInput].forEach(function (input) {
                input.addEventListener("blur", function () { isRequired(this); });
                input.addEventListener("focus", function () { clearError(this); });
            });

            loginForm.addEventListener("submit", function (e) {
                e.preventDefault();
                errorBox.classList.add("hidden");

                const username = usernameInput.value.trim();
                const password = passwordInput.value;
                let ok = true;

                if (!username) {
                    showError(usernameInput, "*Vui lòng nhập tên đăng nhập.");
                    ok = false;
                }
                if (!password) {
                    showError(passwordInput, "*Vui lòng nhập mật khẩu.");
                    ok = false;
                }
                if (!ok) return;

                const users = readJson(USERS_KEY, []);
                let matched = null;
                if (Array.isArray(users)) {
                    for (let i = 0; i < users.length; i++) {
                        if (users[i].username === username && users[i].password === password) {
                            matched = users[i];
                            break;
                        }
                    }
                }

                if (!matched) {
                    errorBox.textContent = "Tên đăng nhập hoặc mật khẩu không đúng.";
                    errorBox.classList.remove("hidden");
                    return;
                }

                if (rememberCheckbox.checked) localStorage.setItem(REMEMBER_USER_KEY, matched.username);
                else localStorage.removeItem(REMEMBER_USER_KEY);

                saveJson(CURRENT_USER_KEY, {
                    username: matched.username,
                    email: matched.email,
                    phone: matched.phone,
                    birthday: matched.birthday
                });

                const settings = readJson(SETTINGS_KEY, {});
                settings.fullName = matched.fullName || matched.username;
                settings.email = matched.email || "";
                settings.phone = matched.phone || "";
                settings.profileNote = matched.profileNote || "";
                settings.avatarDataUrl = matched.avatarDataUrl || "";
                settings.ownerUsername = matched.username;
                saveJson(SETTINGS_KEY, settings);
                localStorage.setItem(NAME_KEY, settings.fullName);

                updateHeaderUser();
                renderHomeDashboard();
                if (typeof syncSettingsView === "function") syncSettingsView();
                showToast("Chào mừng " + settings.fullName + " quay trở lại!");
                navigateTo("home", true);
            });
        }

        /* ==================== KHỞI TẠO TOÀN BỘ ỨNG DỤNG ==================== */
        document.addEventListener("DOMContentLoaded", function () {
            const settings = readJson(SETTINGS_KEY, {});
            const theme = localStorage.getItem(THEME_KEY) || settings.theme || "light";
            applyTheme(theme);
            updateHeaderUser();

            initGoalsModule();
            initHomeModule();
            initHistoryModule();
            initReportModule();
            initSettingsModule();
            initRegisterModule();
            initLoginModule();
            initRouter();

            // Sự kiện modal xác nhận
            document.getElementById("closeConfirmBtn").onclick = closeConfirmModal;
            document.getElementById("cancelConfirmBtn").onclick = closeConfirmModal;
            document.getElementById("okConfirmBtn").onclick = function () {
                const cb = pendingConfirmCallback;
                closeConfirmModal();
                if (typeof cb === "function") cb();
            };
            document.getElementById("confirmModal").addEventListener("click", function (e) {
                if (e.target.id === "confirmModal") closeConfirmModal();
            });

            // Đóng modal bằng phím Escape
            document.addEventListener("keydown", function (e) {
                if (e.key !== "Escape") return;
                if (document.getElementById("confirmModal").classList.contains("open")) {
                    closeConfirmModal();
                    return;
                }
                const txPopup = document.getElementById("transactionPopup");
                if (txPopup && txPopup.classList.contains("open") && historyApi) {
                    historyApi.closePopup();
                    return;
                }
                const goalModal = document.getElementById("goalModal");
                if (goalModal && goalModal.classList.contains("open")) closeModal();
                const depositModal = document.getElementById("depositModal");
                if (depositModal && depositModal.classList.contains("open")) closeDepositModal();
                const quickModal = document.getElementById("quickTxModal");
                if (quickModal && quickModal.classList.contains("open")) closeQuickTxModal();
            });
        });
