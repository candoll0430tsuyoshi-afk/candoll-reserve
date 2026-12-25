const SUPABASE_URL = window.CONFIG?.SUPABASE_URL;
const SUPABASE_KEY = window.CONFIG?.SUPABASE_KEY;
const adminClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const urlParams = new URLSearchParams(window.location.search);
const paramDate = urlParams.get("date");

let baseDate = paramDate ? new Date(paramDate.replace(/-/g, '/')) : new Date();

let reservations = [];
let offTimes = [];
let holidays = [];
let specialOpens = [];
let MENU_DURATION = {}; 

document.addEventListener("DOMContentLoaded", () => {
    const loginBtn = document.getElementById('login-btn');

    if (loginBtn) {
        loginBtn.onclick = async () => {
            const passInput = document.getElementById('admin-pass').value;
            const success = await fetchData(passInput);

            if (success) {
                try {
                    localStorage.setItem('admin_password', passInput);
                } catch (e) {
                    console.log("localStorage 保存失敗:", e);
                }

                // ★ Safari 対策：保存が完了するまで少し待つ
                setTimeout(() => {
                    initAdmin();
                }, 150);

            } else {
                alert("パスワードが違うか、通信エラーです");
            }
        };
    }

    // すでにログイン済みなら管理画面へ
    if (localStorage.getItem('admin_password')) {
        initAdmin();
    }
});


async function initAdmin() {
    const screen = document.getElementById('login-screen');
    if (screen) screen.style.display = 'none';
    const success = await fetchData();
    if (success) {
        render();
        setInterval(updateNowLine, 60000);
    }
}

async function fetchData(pass = null) {
    const password = pass || localStorage.getItem('admin_password');
    if (!password) return false;
    try {
        const response = await fetch("https://bcahztzetpfuklipjmxx.supabase.co/functions/v1/admin-service", {
            method: "POST",
headers: { 
    "Content-Type": "application/json",
    "apikey": window.CONFIG?.SUPABASE_KEY, 
    "Authorization": `Bearer ${window.CONFIG?.SUPABASE_KEY}` 
},
            body: JSON.stringify({ mode: "list", password: password })
        });
        if (!response.ok) return false;
        const data = await response.json();
        
        // データを各変数に正しく格納
        reservations = data.reservations || [];
        holidays = data.holidays || [];
        specialOpens = data.special_open || [];
        offTimes = data.off_times || [];

        // Supabaseから受け取ったメニュー情報を MENU_DURATION に同期
        if (data.menus) {
            MENU_DURATION = {};
            data.menus.forEach(m => {
                MENU_DURATION[m.name] = m.duration;
            });
        }

        return true; // ここで初めて終わる
    } catch (e) {
        console.error("Fetch error:", e);
        return false;
    }
}

const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

// 第1・第3火曜日かどうかを判定
function isFirstOrThirdTuesday(date) {
    const d = new Date(date.replace(/-/g, "/"));
    const dayOfWeek = d.getDay();
    
    // 火曜日でなければfalse
    if (dayOfWeek !== 2) return false;
    
    // その月の何日目か
    const dayOfMonth = d.getDate();
    
    // 第何週かを計算（1-7日=第1週、8-14日=第2週...）
    const weekOfMonth = Math.ceil(dayOfMonth / 7);
    
    // 第1週または第3週ならtrue
    return weekOfMonth === 1 || weekOfMonth === 3;
}

// 定休日かどうかを判定
function isRegularHoliday(date) {
    const d = new Date(date.replace(/-/g, "/"));
    const dayOfWeek = d.getDay();
    
    // 月曜日は毎週休み
    if (dayOfWeek === 1) return true;
    
    // 火曜日は第1・第3週のみ休み
    if (isFirstOrThirdTuesday(date)) return true;
    
    return false;
}

// データを再読み込みして表示位置を保持したままリロード
async function reloadWithPosition() {
    await fetchData();
    
    // 既存のカラムをすべて再描画（render()を使わない）
    const columns = document.querySelectorAll('.day-column');
    columns.forEach(col => {
        const dateStr = col.dataset.date;
        if (!dateStr) return;
        
        const d = new Date(dateStr.replace(/-/g, '/'));
        const w = d.getDay();
        const isClosed = (isRegularHoliday(dateStr) || holidays.some(h => h.date === dateStr)) && !specialOpens.some(s => s.date === dateStr);
        
        // ★ ヘッダー以外のスロットのみ削除
        const slots = col.querySelectorAll('.slot');
        slots.forEach(slot => slot.remove());
        
        // ★ 休み設定ボタンのテキストを更新
        const toggleBtn = col.querySelector('[onclick*="toggleDay"]');
        if (toggleBtn) {
            toggleBtn.textContent = isClosed ? '営業にする' : '休みにする';
        }
        
        // スロットを再生成
        for (let h = 10; h <= 18; h++) {
            ['00', '30'].forEach(m => {
                renderSlot(col, dateStr, `${String(h).padStart(2, '0')}:${m}`, isClosed);
            });
        }
    });
    
    // now-lineを更新
    setTimeout(updateNowLine, 300);
}

function render() {
    const wrap = document.getElementById('days-wrapper');
    if (!wrap) return;
    wrap.innerHTML = '';
    const isMobile = window.innerWidth < 600;

    // ★ lastDateをリセット（render = baseDateが変わった時）
    lastDate = new Date(baseDate);
    lastDate.setDate(lastDate.getDate() + (isMobile ? 3 : 5)); // 初期表示の最終日（PC:6日目/モバイル:4日目）

    wrap.style.display = "flex";
    wrap.style.flexDirection = isMobile ? "column" : "row";
    wrap.style.gap = "10px";

    const navCurrent = document.getElementById('nav-current');

    // 既存ヘッダー削除
    const existingHeader = document.getElementById('date-header-row');
    if (existingHeader) existingHeader.remove();

    // PC の場合：ヘッダー生成
    if (!isMobile) {
        const d_banner = new Date(baseDate);
        const w_banner = d_banner.getDay();
        navCurrent.innerHTML =
            `${String(d_banner.getMonth() + 1).padStart(2, '0')}/${String(d_banner.getDate()).padStart(2, '0')} (${['日','月','火','水','木','金','土'][w_banner]})`;

        const headerRow = document.createElement('div');
        headerRow.id = 'date-header-row';
        headerRow.style.display = "flex";
        headerRow.style.gap = "10px";
        headerRow.style.marginBottom = "10px";
        headerRow.style.whiteSpace = "nowrap";

        // ★ 最初の6日分のヘッダー（コンパクト化により画面に収まってスクロールが発生しなくなるのを防ぐ）
        for (let i = 0; i < 6; i++) {
            const d = new Date(baseDate);
            d.setDate(d.getDate() + i);
            const w = d.getDay();

            const headerCell = document.createElement('div');
            headerCell.style.minWidth = "260px";
            headerCell.style.maxWidth = "260px";
            headerCell.style.flex = "none";
            headerCell.style.textAlign = "center";
            headerCell.style.fontWeight = "bold";
            headerCell.style.fontSize = "18px";
            headerCell.style.padding = "0";
            headerCell.style.background = "#f2f2f7";
            headerCell.style.borderRadius = "8px";

            headerCell.innerHTML =
                `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} (${['日','月','火','水','木','金','土'][w]})`;

            headerRow.appendChild(headerCell);
        }

        wrap.parentElement.insertBefore(headerRow, wrap);

        // admin-navの実際の高さに合わせてstickyのtopを動的に設定
        const navEl = document.querySelector('.admin-nav');
        if (navEl) {
            headerRow.style.top = navEl.offsetHeight + 'px';
        }
    } else {
        // スマホは初期表示（1日目）
        const d = new Date(baseDate);
        const w = d.getDay();
        navCurrent.innerHTML =
            `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} (${['日','月','火','水','木','金','土'][w]})`;
    }

    // ★ カラム生成（PC:6日 / モバイル:4日。コンパクト化で画面に収まりスクロール不可になるのを防ぐ）
    const initialDays = isMobile ? 4 : 6;
    for (let i = 0; i < initialDays; i++) {
        const d = new Date(baseDate);
        d.setDate(d.getDate() + i);
        const dateStr =
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

        const col = document.createElement('div');
        col.className = 'day-column';
        col.id = `col-${dateStr}`;
        col.dataset.index = i;
        col.dataset.date = dateStr;

        // ★ iPhone Safari対策：スタイルを明示的に設定
        if (isMobile) {
            // モバイル縦向き時は画面幅いっぱい
            col.style.width = "100%";
            col.style.minWidth = "auto";
            col.style.maxWidth = "none";
            col.style.flex = "0 0 auto";
        } else {
            // PC/iPad横向き時は320px固定
            col.style.minWidth = "260px";
            col.style.maxWidth = "260px";
            col.style.width = "260px";
            col.style.flex = "0 0 auto";
        }
        col.style.padding = "0";
        col.style.margin = "0";
        col.style.boxSizing = "border-box";

        const w = d.getDay();
        const isClosed =
            (isRegularHoliday(dateStr) || holidays.some(h => h.date === dateStr)) &&
            !specialOpens.some(s => s.date === dateStr);

        if (isMobile) {
            col.innerHTML = `
                <div style="background:#f2f2f7; padding:12px; text-align:center; border-bottom:1px solid #ddd;">
                    <b style="font-size:16px;">${dateStr} (${['日','月','火','水','木','金','土'][w]})</b>
                    <div onclick="toggleDay('${dateStr}', ${isClosed})"
                        style="font-size:11px; text-decoration:underline; cursor:pointer; color:#007aff;">
                        ${isClosed ? '営業にする' : '休みにする'}
                    </div>
                </div>`;
        } else {
            col.innerHTML = `
                <div style="background:#f2f2f7; padding:8px; text-align:center; border-bottom:1px solid #ddd;">
                    <div onclick="toggleDay('${dateStr}', ${isClosed})"
                        style="font-size:11px; text-decoration:underline; cursor:pointer; color:#007aff;">
                        ${isClosed ? '営業にする' : '休みにする'}
                    </div>
                </div>`;
        }

        for (let h = 10; h <= 18; h++) {
            ['00', '30'].forEach(m => {
                renderSlot(col, dateStr, `${String(h).padStart(2, '0')}:${m}`, isClosed);
            });
        }

        wrap.appendChild(col);
    }

    // ★★★ 正しい位置はここ！ ★★★
    if (isMobile) {
        // 上へスクロールして前の日に戻れるよう、前の日を2日分先に並べる。
        // 位置の補正は、2日分をまとめて1回だけ行う。
        // （1日ずつ補正すると、iPhoneで補正が1日分しか効かず、表示が1日分ずれる原因になる）
        window.scrollTo(0, 0);
        const heightBeforePre = document.documentElement.scrollHeight;
        addPrevDayColumnMobile(false);
        addPrevDayColumnMobile(false);
        const preTarget = document.documentElement.scrollHeight - heightBeforePre; // 足した2日分の高さ
        window.scrollTo(0, preTarget);
        requestAnimationFrame(() => window.scrollTo(0, preTarget)); // 1回目が効かなかった時の保険
        setupMobileScroll();  // スマホ：縦スクロール監視
    } else {
        setupScrollWatcher();  // PC/iPad：横スクロール監視
    }

    setTimeout(updateNowLine, 300);
}


// スマホ用：スクロールで日付バナーを更新 + 次の日/前の日を自動追加
function setupMobileScroll() {
    const wrap = document.getElementById('days-wrapper');
    wrap.style.gap = "10px";
    const navCurrent = document.getElementById('nav-current');

    // Safariは先頭に要素を足すと表示が飛ぶので、位置の補正は自前で行う（ブラウザの自動補正は切る）
    document.documentElement.style.overflowAnchor = 'none';
    document.body.style.overflowAnchor = 'none';
    wrap.style.overflowAnchor = 'none';

    let lastBannerDate = '';
    let lastScrollY = window.scrollY;

    const updateBanner = () => {
        const columns = Array.from(wrap.querySelectorAll('.day-column'));
        if (!columns.length) return;
        let currentCol = columns[0];
        let minDistance = Infinity;

        // 画面の上から30%の位置に最も近いカラムを見つける
        columns.forEach((col) => {
            const rect = col.getBoundingClientRect();
            const switchPoint = window.innerHeight * 0.3; // 画面の上から30%
            const distance = Math.abs(rect.top - switchPoint);

            if (distance < minDistance) {
                minDistance = distance;
                currentCol = col;
            }
        });

        // 日付が変わった時だけバナーを更新
        // （先頭に前の日を足しても、カラム自身が持つ日付を見るのでずれない）
        const dateStr = currentCol.dataset.date;
        if (dateStr && dateStr !== lastBannerDate) {
            lastBannerDate = dateStr;
            const d = new Date(dateStr.replace(/-/g, '/'));
            const w = d.getDay();
            navCurrent.innerHTML = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} (${['日','月','火','水','木','金','土'][w]})`;
        }

        const y = window.scrollY;
        const goingUp = y < lastScrollY;
        lastScrollY = y;

        // ★ 縦スクロールで下に近づいたら次の日を追加
        const scrollBottom = y + window.innerHeight;
        const docHeight = document.documentElement.scrollHeight;
        const nearBottom = scrollBottom >= docHeight - 500;

        if (nearBottom) {
            addNextDayColumnMobile();
        }

        // ★ 上へスクロールして上端に近づいたら前の日を追加
        //   （一番上でのバウンス中＝y<0 では追加しない）
        if (goingUp && y >= 0 && y < 300) {
            addPrevDayColumnMobile();
        }
    };

    // スクロールイベント（前回登録したものを確実に消してから追加する）
    if (window._mobileScrollHandler) {
        window.removeEventListener('scroll', window._mobileScrollHandler);
    }
    if (wrap._mobileScrollHandler) {
        wrap.removeEventListener('scroll', wrap._mobileScrollHandler);
    }
    window._mobileScrollHandler = updateBanner;
    wrap._mobileScrollHandler = updateBanner;
    window.addEventListener('scroll', updateBanner);
    wrap.addEventListener('scroll', updateBanner);
}

// スマホ用：次の日のカラムを追加（縦スクロール用）
function addNextDayColumnMobile() {
    const wrap = document.getElementById('days-wrapper');
    if (!wrap) return;
    
    // ★ 次に追加する日付 = lastDate + 1日
    const d = new Date(lastDate);
    d.setDate(d.getDate() + 1);
    
    // ★ lastDate を更新
    lastDate = new Date(d);
    
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    
    // 既に存在するかチェック
    if (document.getElementById(`col-${dateStr}`)) return;
    
    const w = d.getDay();
    const isClosed = (isRegularHoliday(dateStr) || holidays.some(h => h.date === dateStr)) && !specialOpens.some(s => s.date === dateStr);
    
    const col = document.createElement('div');
    col.className = 'day-column';
    col.id = `col-${dateStr}`;
    col.dataset.date = dateStr;
    
    // ★ スタイル設定
    col.style.width = "100%";
    col.style.padding = "0";
    col.style.margin = "0";
    col.style.boxSizing = "border-box";
    
    col.innerHTML = `
        <div style="background:#f2f2f7; padding:12px; text-align:center; border-bottom:1px solid #ddd;">
            <b style="font-size:16px;">${dateStr} (${['日','月','火','水','木','金','土'][w]})</b>
            <div onclick="toggleDay('${dateStr}', ${isClosed})" style="font-size:11px; text-decoration:underline; cursor:pointer; color:#007aff;">
                ${isClosed ? '営業にする' : '休みにする'}
            </div>
        </div>`;
    
    for (let h = 10; h <= 18; h++) {
        ['00', '30'].forEach(m => {
            renderSlot(col, dateStr, `${String(h).padStart(2, '0')}:${m}`, isClosed);
        });
    }
    
    wrap.appendChild(col);
}

// スマホ用：前の日のカラムを先頭に追加（上スクロール用）
function addPrevDayColumnMobile(adjustScroll = true) {
    const wrap = document.getElementById('days-wrapper');
    if (!wrap) return;
    
    // ★ 前に追加する日付 = いま先頭にあるカラムの前日
    //   （グローバルの lastDate は次の日用なので触らない）
    const firstCol = wrap.querySelector('.day-column');
    if (!firstCol || !firstCol.dataset.date) return;
    const d = new Date(firstCol.dataset.date.replace(/-/g, '/'));
    d.setDate(d.getDate() - 1);
    
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    
    // 既に存在するかチェック
    if (document.getElementById(`col-${dateStr}`)) return;
    
    const w = d.getDay();
    const isClosed = (isRegularHoliday(dateStr) || holidays.some(h => h.date === dateStr)) && !specialOpens.some(s => s.date === dateStr);
    
    const col = document.createElement('div');
    col.className = 'day-column';
    col.id = `col-${dateStr}`;
    col.dataset.date = dateStr;
    
    // ★ スタイル設定
    col.style.width = "100%";
    col.style.padding = "0";
    col.style.margin = "0";
    col.style.boxSizing = "border-box";
    
    col.innerHTML = `
        <div style="background:#f2f2f7; padding:12px; text-align:center; border-bottom:1px solid #ddd;">
            <b style="font-size:16px;">${dateStr} (${['日','月','火','水','木','金','土'][w]})</b>
            <div onclick="toggleDay('${dateStr}', ${isClosed})" style="font-size:11px; text-decoration:underline; cursor:pointer; color:#007aff;">
                ${isClosed ? '営業にする' : '休みにする'}
            </div>
        </div>`;
    
    for (let h = 10; h <= 18; h++) {
        ['00', '30'].forEach(m => {
            renderSlot(col, dateStr, `${String(h).padStart(2, '0')}:${m}`, isClosed);
        });
    }
    
    // ★ 先頭に足す。高さが増えた分だけスクロール位置を補正して、今見ている場所を保つ
    const heightBefore = document.documentElement.scrollHeight;
    const yBefore = window.scrollY;
    wrap.insertBefore(col, wrap.firstChild);
    if (adjustScroll) {
        window.scrollTo(0, yBefore + (document.documentElement.scrollHeight - heightBefore));
    }
}

function renderSlot(col, date, time, isClosed) {
    const timeMins = toMin(time);

    const exactRes = reservations.find(r => r.date === date && r.time === time);

    // ★ 予約の長さを正しく計算
    const overlappingRes = reservations.find(r => {
        if (r.date !== date) return false;

        const start = toMin(r.time);
        let dur = 0;

        if (r.manual_duration) {
            dur = Number(r.manual_duration);
        } else {
            const menuList = r.menus.split(',').map(m => m.trim());
            menuList.forEach(m => dur += MENU_DURATION[m] || 60);
        }

        const end = start + dur;
        return timeMins >= start && timeMins < end;
    });

    const isOff = offTimes.some(o => o.date === date && o.time === time);

    // ★ outer(div)は常に固定52pxの「行」。marginは一切使わない。
    //    これにより、pillの有無・連結状態に関わらず全カラムで行位置が完全に一致する。
    const div = document.createElement('div');
    div.className = 'slot';
    div.style.position = 'relative';
    div.style.height = '52px';
    div.style.minHeight = '52px';
    div.style.maxHeight = '52px';
    div.style.boxSizing = 'border-box';
    div.style.margin = '0';
    div.style.padding = '0';

    div.dataset.date = date;
    div.dataset.time = time;

    div.ondragover = (e) => e.preventDefault();
    div.ondrop = (e) => handleDrop(e, date, time);

    // ★ 見た目（枠線・背景・文字）はこの内側の box だけが担当する
    const box = document.createElement('div');
    box.className = 'slot-box';
    box.style.position = 'absolute';
    box.style.top = '0';
    box.style.left = '0';
    box.style.right = '0';
    box.style.boxSizing = 'border-box';

    // ★ デフォルト（空き枠・不可枠） → 黒い四角い枠、高さ46px（下に6pxの隙間）
    box.style.height = '46px';
    box.style.border = '1px solid #000';
    box.style.borderRadius = '12px';
    box.style.background = (isOff || isClosed) ? '#f2f2f7' : '#ffffff';

    // ★ 予約枠（pill）
    if (overlappingRes) {
        box.style.background = '#e5e5ea';

        const start = toMin(overlappingRes.time);
        let dur = 0;

        if (overlappingRes.manual_duration) {
            dur = Number(overlappingRes.manual_duration);
        } else {
            const menuList = overlappingRes.menus.split(',').map(m => m.trim());
            menuList.forEach(m => dur += MENU_DURATION[m] || 60);
        }

        const end = start + dur;
        const isStart = timeMins === start;
        const isEnd = timeMins + 30 >= end;

        // ★ pill の正しい仕様（高さを伸ばして次のスロットと連結させる）
        if (isStart) {
            box.style.borderTop = '1px solid #000';
            box.style.borderBottom = isEnd ? '1px solid #000' : 'none';
            box.style.borderLeft = '1px solid #000';
            box.style.borderRight = '1px solid #000';
            box.style.borderRadius = isEnd ? '15px' : '15px 15px 0 0';
            box.style.height = isEnd ? '46px' : '52px'; // 連結する場合は隙間まで埋める
        } else if (isEnd) {
            box.style.borderTop = 'none';
            box.style.borderBottom = '1px solid #000';
            box.style.borderLeft = '1px solid #000';
            box.style.borderRight = '1px solid #000';
            box.style.borderRadius = '0 0 15px 15px';
            box.style.height = '46px';
        } else {
            // 途中 slot（左右だけ黒線、隙間まで埋めて連結）
            box.style.borderTop = 'none';
            box.style.borderBottom = 'none';
            box.style.borderLeft = '1px solid #000';
            box.style.borderRight = '1px solid #000';
            box.style.borderRadius = '0';
            box.style.height = '52px';
        }

        // ★ 開始 slot のみドラッグ可能
        if (exactRes) {
            div.draggable = true;
            div.ondragstart = (e) => {
                e.dataTransfer.setData("text/plain", exactRes.id);
                div.style.opacity = "0.4";
            };
            div.ondragend = () => div.style.opacity = "1";

            setupTouchEvents(div, exactRes, date, time);
        }
    }

    // ★ 内容
    let content = `<div class="time-label">${time}</div><div class="slot-info">`;
    if (overlappingRes && exactRes) {
        content += `<b style="color:#000;">${exactRes.name} 様</b><span class="menu-label">${exactRes.menus}</span>`;
    } else if (!overlappingRes) {
        content += `<span style="color:#666; font-size:13px;">${(isOff || isClosed) ? '不可' : '空き'}</span>`;
    }
    content += `</div>`;
    box.innerHTML = content;
    div.appendChild(box);

    div.onclick = (e) => {
        if (div.style.opacity === "0.4") return;
        // overlappingResがある場合は予約の開始時間を渡す（スロットの時間ではなく）
        const modalTime = (exactRes || overlappingRes) ? (exactRes || overlappingRes).time : time;
        openSlotModal(date, modalTime, exactRes || overlappingRes, isOff);
    };

    col.appendChild(div);
}





async function toggleOffTime(date, time) {
    const password = localStorage.getItem('admin_password');
    const isOff = offTimes.some(o => o.date === date && o.time === time);
    
    // サーバーの仕様に合わせたモード名
    const mode = isOff ? "delOff" : "addOff";

    // 29分設定の計算
    const [h, m] = time.split(':').map(Number);
    const endD = new Date(2000, 0, 1, h, m + 29); 
    const end_t = `${String(endD.getHours()).padStart(2,'0')}:${String(endD.getMinutes()).padStart(2,'0')}`;

    try {
        const res = await fetch("https://bcahztzetpfuklipjmxx.supabase.co/functions/v1/admin-service", {
            method: "POST",
headers: { 
    "Content-Type": "application/json",
    "apikey": window.CONFIG?.SUPABASE_KEY,
    "Authorization": `Bearer ${window.CONFIG?.SUPABASE_KEY}`
},
            body: JSON.stringify({ 
                mode: mode, 
                date: date, 
                time: time, 
                end_time: end_t, 
                password: password 
            })
        });

        // ★レスポンスの成否を確認（無言の失敗を検知）
        if (!res.ok) {
            const errText = await res.text();
            console.error("予約不可設定エラー:", res.status, errText);
            alert(`設定の保存に失敗しました（エラー${res.status}）。もう一度お試しください。`);
            return;
        }

        // --- ここから追加 ---
        if (window.closeModal) {
            closeModal(); // 画面上のボックスを閉じる
        }
        // ------------------

        await reloadWithPosition();
    } catch (err) {
        console.error("送信エラー:", err);
        alert("設定の保存に失敗しました。");
    }
}
async function fetchVisitHistory(name) {
    const password = localStorage.getItem('admin_password');
    try {
        const response = await fetch("https://bcahztzetpfuklipjmxx.supabase.co/functions/v1/admin-service", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "apikey": window.CONFIG?.SUPABASE_KEY,
                "Authorization": `Bearer ${window.CONFIG?.SUPABASE_KEY}`
            },
            body: JSON.stringify({ mode: "history", name: name, password: password })
        });
        if (!response.ok) return [];
        const data = await response.json();
        return data.history || [];
    } catch (e) {
        console.error("履歴取得エラー:", e);
        return [];
    }
}

async function openSlotModal(date, time, res, isOff) {
    const body = document.getElementById('modal-body');
    const dayOfWeek = ['日','月','火','水','木','金','土'][new Date(date.replace(/-/g, '/')).getDay()];

    // ★ 共通スタイル定数
    const S = {
        label: 'font-size:13px; font-weight:bold; color:#888; display:block; margin-bottom:6px; text-transform:uppercase; letter-spacing:0.5px;',
        input: 'width:100%; height:48px; font-size:15px; border:1px solid #ddd; border-radius:10px; padding:0 12px; box-sizing:border-box; background:#fff;',
        btnPrimary: 'background:#007aff; color:#fff; border:none; height:48px; width:100%; border-radius:10px; font-weight:bold; font-size:15px; cursor:pointer;',
        btnGreen: 'background:#34c759; color:#fff; border:none; height:48px; width:100%; border-radius:10px; font-weight:bold; font-size:15px; cursor:pointer;',
        btnGray: 'background:#8e8e93; color:#fff; border:none; height:48px; width:100%; border-radius:10px; font-weight:bold; font-size:15px; cursor:pointer;',
        btnDanger: 'background:none; color:#ff3b30; border:none; width:100%; padding:12px; cursor:pointer; font-size:15px;',
        btnClose: 'background:none; color:#007aff; border:none; width:100%; padding:12px; cursor:pointer; font-size:15px;',
        section: 'background:#f2f2f7; padding:16px; border-radius:12px; margin-bottom:12px;',
    };

    if (res) {
        const rawDur = res.manual_duration || (() => {
            let d = 0;
            res.menus.split(',').map(m => m.trim()).forEach(m => d += MENU_DURATION[m] || 60);
            return d;
        })();
        // 30分刻みに切り上げ（例：119→120, 50→60）
        const currentDur = Math.ceil(rawDur / 30) * 30;

        // タブUI
        let html = `
            <div style="position:relative; margin-bottom:16px;">
                <button onclick="closeModal()" style="position:absolute; top:-8px; right:-8px; background:none; border:none; font-size:20px; cursor:pointer; color:#999; line-height:1;">✕</button>
            </div>
            <div style="text-align:center; margin-bottom:16px;">
                <div style="font-size:20px; font-weight:bold; color:#000;">${res.name} 様</div>
                <div style="font-size:13px; color:#888; margin-top:4px;">${date}(${dayOfWeek}) ${time}</div>
            </div>

            <!-- タブ -->
            <div style="display:flex; border-bottom:2px solid #e0e0e0; margin-bottom:16px;">
                <button id="tab-edit" onclick="switchTab('edit')" style="flex:1; padding:10px; border:none; background:none; font-size:14px; font-weight:bold; color:#007aff; border-bottom:2px solid #007aff; margin-bottom:-2px; cursor:pointer;">予約変更</button>
                <button id="tab-history" onclick="switchTab('history')" style="flex:1; padding:10px; border:none; background:none; font-size:14px; font-weight:bold; color:#aaa; cursor:pointer;">来店履歴</button>
            </div>

            <!-- 予約変更タブ -->
            <div id="panel-edit">
                <div style="${S.section}">
                    <label style="${S.label}">メニュー</label>
                    <div id="admin-menu-container">
                        ${res.menus.split(',').map(m => m.trim()).filter(m => m).map((m, i) => `
                        <div style="display:flex; gap:6px; margin-bottom:6px; align-items:center;">
                            <select class="admin-menu-select" onchange="updateAdminDuration()" style="${S.input}; margin-top:0;">
                                <option value="">メニューを選択</option>
                                ${Object.keys(MENU_DURATION).map(menu => `<option value="${menu}" ${menu === m ? 'selected' : ''}>${menu}</option>`).join('')}
                            </select>
                            ${i > 0 ? `<button onclick="this.parentElement.remove(); updateAdminDuration();" style="flex-shrink:0; background:none; border:none; color:#ff3b30; font-size:20px; cursor:pointer; padding:0 6px;">×</button>` : '<div style="width:32px;"></div>'}
                        </div>`).join('')}
                    </div>
                    <div onclick="addAdminMenuRow()" style="color:#007aff; font-size:13px; cursor:pointer; text-align:right; margin-top:4px; font-weight:500;">＋ メニューを追加</div>
                </div>
                <div style="${S.section}">
                    <label style="${S.label}">日付・時間</label>
                    <div style="display:flex; gap:8px; align-items:center;">
                        <div style="position:relative; flex:1 1 60%;">
                            <div id="new-date-display" style="${S.input}; margin-top:0; display:flex; align-items:center; box-sizing:border-box;">${date.replace(/-/g,'/')} (${['日','月','火','水','木','金','土'][new Date(date.replace(/-/g,'/')).getDay()]})</div>
                            <input type="date" id="new-date" value="${date}" onchange="updateAdminDateDow()" style="position:absolute; top:0; left:0; width:100%; height:100%; opacity:0; cursor:pointer; margin:0; padding:0; border:none;">
                        </div>
                        <select id="new-time" style="${S.input}; flex:1 1 40%; width:auto; min-width:0;">
                            ${['10:00','10:30','11:00','11:30','12:00','12:30','13:00','13:30','14:00','14:30','15:00','15:30','16:00','16:30','17:00','17:30','18:00'].map(t =>
                                `<option value="${t}" ${time === t ? 'selected' : ''}>${t}</option>`
                            ).join('')}
                        </select>
                    </div>
                </div>
                <div style="${S.section}">
                    <label style="${S.label}">所要時間</label>
                    <select id="new-duration" style="${S.input}">
                        ${[30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 210, 240].map(m =>
                            `<option value="${m}" ${currentDur == m ? 'selected' : ''}>${m}分</option>`
                        ).join('')}
                    </select>
                </div>
                <button onclick="saveAllChanges('${res.id}')" style="${S.btnGreen}">変更を保存</button>
                <button onclick="deleteRes('${res.id}')" style="${S.btnDanger}">この予約を削除する</button>
            </div>

            <!-- 来店履歴タブ -->
            <div id="panel-history" style="display:none;">
                <div id="visit-history-list" style="font-size:14px; color:#888; text-align:center; padding:20px 0;">読み込み中...</div>
            </div>
        `;

        body.innerHTML = html;
        document.getElementById('slot-modal').style.display = 'flex';

        // タブ切り替え関数
        window.switchTab = (tab) => {
            const isEdit = tab === 'edit';
            document.getElementById('panel-edit').style.display = isEdit ? 'block' : 'none';
            document.getElementById('panel-history').style.display = isEdit ? 'none' : 'block';
            document.getElementById('tab-edit').style.color = isEdit ? '#007aff' : '#aaa';
            document.getElementById('tab-edit').style.borderBottom = isEdit ? '2px solid #007aff' : 'none';
            document.getElementById('tab-history').style.color = isEdit ? '#aaa' : '#007aff';
            document.getElementById('tab-history').style.borderBottom = isEdit ? 'none' : '2px solid #007aff';

            // 履歴タブを開いた時に読み込む
            if (!isEdit) loadHistoryPanel(res.name, date);
        };

        // 履歴読み込み
        async function loadHistoryPanel(name, currentDate) {
            const el = document.getElementById('visit-history-list');
            if (!el || el.dataset.loaded) return;
            el.dataset.loaded = '1';
            const history = await fetchVisitHistory(name);
            const past = history.filter(h => h.date < currentDate || (h.date === currentDate ? false : true));
            if (past.length === 0) {
                el.innerHTML = '<span style="color:#aaa;">来店履歴はありません</span>';
            } else {
                el.innerHTML = past.slice(0, 10).map(h => {
                    const d = new Date(h.date.replace(/-/g, '/'));
                    const dow = ['日','月','火','水','木','金','土'][d.getDay()];
                    return `<div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid #eee;">
                        <span style="color:#333; font-size:14px;">${h.date}(${dow}) ${h.time}</span>
                        <span style="color:#666; font-size:13px;">${h.menus}</span>
                    </div>`;
                }).join('') + (past.length > 10 ? `<div style="text-align:center; color:#aaa; font-size:12px; margin-top:8px;">他 ${past.length - 10} 件</div>` : '');
            }
        }

        return;

    } else {
        let html = `
            <div style="position:relative; margin-bottom:16px;">
                <button onclick="closeModal()" style="position:absolute; top:-8px; right:-8px; background:none; border:none; font-size:20px; cursor:pointer; color:#999; line-height:1;">✕</button>
            </div>
            <div style="text-align:center; margin-bottom:16px;">
                <div style="font-size:15px; color:#888;">${date}(${dayOfWeek}) ${time}</div>
            </div>
            <div style="${S.section}; display:flex; flex-direction:column; gap:10px;">
                <label style="${S.label}">新規予約の追加</label>
                <div style="position:relative;">
                    <input type="text" id="manual-name" placeholder="お客様名" style="${S.input}" autocomplete="off" oninput="suggestCustomer(this.value)" onblur="setTimeout(() => { const l = document.getElementById('suggest-list'); if(l) l.style.display='none'; }, 150)">
                    <div id="suggest-list" style="position:absolute; top:50px; left:0; right:0; background:#fff; border:1px solid #ddd; border-radius:10px; z-index:100; display:none; max-height:180px; overflow-y:auto; box-shadow:0 4px 12px rgba(0,0,0,0.1);"></div>
                </div>
                <input type="hidden" id="manual-customer-id">
                <select id="manual-menu" style="${S.input}">
                    ${Object.keys(MENU_DURATION).map(m => `<option value="${m}">${m}</option>`).join('')}
                </select>
                <button onclick="addManual('${date}', '${time}')" style="${S.btnPrimary}; margin-top:4px;">予約を追加</button>
            </div>
            <button onclick="toggleOffTime('${date}', '${time}', ${isOff})" style="background:${isOff ? '#ff9500' : '#8e8e93'}; color:white; border:none; height:48px; width:100%; border-radius:10px; font-weight:bold; font-size:15px; cursor:pointer;">
                ${isOff ? '予約可能に戻す' : '予約不可にする'}
            </button>
            <button onclick="closeModal()" style="${S.btnClose}; margin-top:8px;">閉じる</button>
        `;
        body.innerHTML = html;
        document.getElementById('slot-modal').style.display = 'flex';
    }
}

// 補助関数
async function handleDrop(e, newDate, newTime) {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain");
    if (id) handleTouchDrop(id, newDate, newTime);
}
async function handleTouchDrop(id, newDate, newTime) {
    if (!confirm(`${newDate} ${newTime} に移動しますか？`)) return;
    const password = localStorage.getItem('admin_password');
    
    // 移動する予約のデータを取得
    const reservation = reservations.find(r => r.id == id);
    if (!reservation) {
        alert('予約が見つかりません');
        return;
    }
    
    // end_timeを計算
    const duration = reservation.manual_duration || MENU_DURATION[reservation.menus.split(',')[0].trim()] || 60;
    const [h, m] = newTime.split(':').map(Number);
    const endD = new Date(2000, 0, 1, h, m + duration);
    const end_time = `${String(endD.getHours()).padStart(2, '0')}:${String(endD.getMinutes()).padStart(2, '0')}`;
    
try {
        const response = await fetch("https://bcahztzetpfuklipjmxx.supabase.co/functions/v1/admin-service", {
            method: "POST",
headers: { 
    "Content-Type": "application/json",
    "apikey": window.CONFIG.SUPABASE_KEY, // 変数を使う
    "Authorization": `Bearer ${window.CONFIG.SUPABASE_KEY}` // 変数を使う
},
            body: JSON.stringify({ 
                mode: "edit", 
                id: Number(id), 
                date: newDate, 
                time: newTime, 
                end_time: end_time,
                password: password 
            })
        });
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        await fetchData(); 
        render();
    } catch (error) {
        console.error('予約移動エラー:', error);
        alert('予約の移動に失敗しました');
    }
}
function setupTouchEvents(div, exactRes, date, time) {
    let touchTimer; 
    let lastTarget = null;

    div.ontouchstart = () => {
      touchTimer = setTimeout(() => {
        // バイブレーション（対応機種のみ）
        if (navigator.vibrate) navigator.vibrate(50);
        // 移動モードをわかりやすく表示
        div.style.opacity = "0.5";
        div.style.outline = "3px solid #007aff";
        div.style.boxShadow = "0 0 12px rgba(0,122,255,0.5)";
        window.draggingId = exactRes.id;
      }, 800); // 500ms → 800msに延長
    };

    div.addEventListener('touchmove', (e) => {
        if (!window.draggingId) return;
        // ドラッグ中は画面スクロールを止める（横画面での横移動を可能にする）
        e.preventDefault();

        const touch = e.touches[0];
        const target = document.elementFromPoint(touch.clientX, touch.clientY)?.closest('.slot');

        // ハイライトを更新
        if (target !== lastTarget) {
            if (lastTarget) lastTarget.style.outline = "";
            if (target) target.style.outline = "2px dashed #007aff";
            lastTarget = target;
        }
    }, { passive: false });

    div.ontouchend = (e) => {
        clearTimeout(touchTimer);
        if (window.draggingId) {
            div.style.opacity = "1";
            div.style.outline = "";
            div.style.boxShadow = "";
            if (lastTarget) lastTarget.style.outline = "";

            const touch = e.changedTouches[0];
            const target = document.elementFromPoint(touch.clientX, touch.clientY)?.closest('.slot');
            if (target && window.draggingId) {
                const d = target.dataset.date, t = target.dataset.time;
                if (d && t) handleTouchDrop(window.draggingId, d, t);
            }
            window.draggingId = null;
            lastTarget = null;
        }
    };
}
window.addAdminMenuRow = function() {
    const container = document.getElementById('admin-menu-container');
    if (!container) return;
    const selects = container.querySelectorAll('.admin-menu-select');
    if (selects.length >= 3) { alert("メニューは最大3つまでです"); return; }
    const div = document.createElement('div');
    div.style.cssText = 'display:flex; gap:6px; margin-bottom:6px; align-items:center;';
    div.innerHTML = `
        <select class="admin-menu-select" onchange="updateAdminDuration()" style="font-size:16px; padding:12px; border:1px solid #ddd; border-radius:10px; width:100%; box-sizing:border-box; margin-top:0;">
            <option value="">メニューを選択</option>
            ${Object.keys(MENU_DURATION).map(m => `<option value="${m}">${m}</option>`).join('')}
        </select>
        <button onclick="this.parentElement.remove(); updateAdminDuration();" style="flex-shrink:0; background:none; border:none; color:#ff3b30; font-size:20px; cursor:pointer; padding:0 6px;">×</button>
    `;
    container.appendChild(div);
    updateAdminDuration();
};

// 日付inputが変更されたら表示用divを更新
window.updateAdminDateDow = function() {
    const dateInput = document.getElementById('new-date');
    const display = document.getElementById('new-date-display');
    if (!dateInput || !display || !dateInput.value) return;
    const d = new Date(dateInput.value.replace(/-/g, '/'));
    display.textContent = `${dateInput.value.replace(/-/g,'/')} (${['日','月','火','水','木','金','土'][d.getDay()]})`;
};

// メニュー選択に応じてduration(所要時間)を30分刻みで自動計算・反映
window.updateAdminDuration = function() {
    const durationSelect = document.getElementById('new-duration');
    if (!durationSelect) return;

    const selects = document.querySelectorAll('.admin-menu-select');
    const menus = Array.from(selects).map(s => s.value).filter(v => v !== "");
    if (menus.length === 0) return;

    let total = 0;
    menus.forEach(m => total += MENU_DURATION[m] || 0);
    if (total === 0) return;

    // 30分刻みに切り上げ
    const rounded = Math.ceil(total / 30) * 30;

    // セレクトの選択肢にあればそれを選択、なければ最も近い上位の値を選択
    const options = Array.from(durationSelect.options).map(o => Number(o.value));
    let target = options.find(v => v === rounded);
    if (!target) {
        target = options.find(v => v >= rounded) || options[options.length - 1];
    }
    durationSelect.value = target;
};

window.saveAllChanges = async function(id) {
    const dur = document.getElementById('new-duration').value;
    const newDate = document.getElementById('new-date').value;
    const newTime = document.getElementById('new-time').value;
    const password = localStorage.getItem('admin_password');

    // 複数メニューを取得
    const menuSelects = document.querySelectorAll('.admin-menu-select');
    const newMenus = Array.from(menuSelects).map(s => s.value).filter(v => v !== "");
    if (newMenus.length === 0) return alert("メニューを選択してください");
    const newMenu = newMenus.join(", ");

    if (!newDate || !newTime) return alert("日付・時間を入力してください");

    const [h, m] = newTime.split(':').map(Number);
    const endD = new Date(2000, 0, 1, h, m + Number(dur));
    const end_time = `${String(endD.getHours()).padStart(2, '0')}:${String(endD.getMinutes()).padStart(2, '0')}`;

    await fetch("https://bcahztzetpfuklipjmxx.supabase.co/functions/v1/admin-service", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "apikey": window.CONFIG?.SUPABASE_KEY,
            "Authorization": `Bearer ${window.CONFIG?.SUPABASE_KEY}`
        },
        body: JSON.stringify({
            mode: "edit",
            id: Number(id),
            menus: newMenu,
            date: newDate,
            time: newTime,
            end_time: end_time,
            manual_duration: Number(dur),
            password: password
        })
    });
    closeModal();
    await reloadWithPosition();
};
async function addManual(date, time) {
    const name = document.getElementById('manual-name').value;
    const menus = document.getElementById('manual-menu').value;
    const customerId = document.getElementById('manual-customer-id')?.value || null;
    const password = localStorage.getItem('admin_password');
    
    if (!name) return alert("名前を入力してください");

    // ★ 二重送信防止
    const addBtn = document.querySelector(`button[onclick="addManual('${date}', '${time}')"]`);
    if (addBtn) {
        if (addBtn.disabled) return;
        addBtn.disabled = true;
        addBtn.innerText = "追加中...";
    }
    
    const duration = MENU_DURATION[menus] || 60;
    const [h, m] = time.split(':').map(Number);
    const endD = new Date(2000, 0, 1, h, m + duration);
    const end_time = `${String(endD.getHours()).padStart(2, '0')}:${String(endD.getMinutes()).padStart(2, '0')}`;
    
    const response = await fetch("https://bcahztzetpfuklipjmxx.supabase.co/functions/v1/admin-service", {
        method: "POST",
        headers: { 
            "Content-Type": "application/json",
            "apikey": window.CONFIG?.SUPABASE_KEY, 
            "Authorization": `Bearer ${window.CONFIG?.SUPABASE_KEY}` 
        },
        body: JSON.stringify({ 
            mode: "add", 
            name, 
            date, 
            time, 
            menus, 
            end_time,
            customer_user_id: customerId,
            password: password 
        })
    });

    let result = null;
    try { result = await response.json(); } catch (e) {}

    // 追加自体に失敗した場合は、閉じずにお知らせしてやり直せるようにする
    if (!response.ok) {
        alert("予約の追加に失敗しました。もう一度お試しください。");
        if (addBtn) { addBtn.disabled = false; addBtn.innerText = "予約を追加"; }
        return;
    }

    closeModal(); 
    await reloadWithPosition();

    // 予約は追加済み。お客様へのLINE通知だけ失敗した時にお知らせする
    if (result && result.notify === "failed") {
        alert("予約は追加しましたが、お客様へのLINE通知に失敗しました。");
    }
}

// お客様名サジェスト
window.suggestCustomer = function(val) {
    const list = document.getElementById('suggest-list');
    const customerIdInput = document.getElementById('manual-customer-id');
    if (!list) return;

    // 入力が空またはLINE IDをリセット
    customerIdInput.value = '';

    if (!val || val.length < 1) {
        list.style.display = 'none';
        return;
    }

    // reservationsから名前でフィルタ（部分一致・重複なし）
    const seen = new Set();
    const matches = reservations
        .filter(r => r.name && r.name.includes(val) && r.customer_user_id)
        .filter(r => {
            if (seen.has(r.name)) return false;
            seen.add(r.name);
            return true;
        })
        .slice(0, 5);

    if (matches.length === 0) {
        list.style.display = 'none';
        return;
    }

    list.innerHTML = matches.map(r => `
        <div onclick="selectCustomer('${r.name.replace(/'/g, "\\'")}', '${r.customer_user_id}')"
            style="padding:12px 15px; font-size:15px; cursor:pointer; border-bottom:1px solid #f0f0f0; color:#333;">
            ${r.name}
            <span style="font-size:12px; color:#aaa; margin-left:8px;">LINE連携済み ✓</span>
        </div>
    `).join('');
    list.style.display = 'block';
};

window.selectCustomer = function(name, customerId) {
    document.getElementById('manual-name').value = name;
    document.getElementById('manual-customer-id').value = customerId;
    document.getElementById('suggest-list').style.display = 'none';
};
async function toggleDay(date, isClosed) {
    const password = localStorage.getItem('admin_password'), mode = isClosed ? "delHoliday" : "addHoliday";
    await fetch("https://bcahztzetpfuklipjmxx.supabase.co/functions/v1/admin-service", {
        method: "POST",
// headers の中を修正
headers: { 
    "Content-Type": "application/json",
    "apikey": window.CONFIG?.SUPABASE_KEY, 
    "Authorization": `Bearer ${window.CONFIG?.SUPABASE_KEY}` 
},
        body: JSON.stringify({ mode: mode, date: date, password: password })
    });
    await reloadWithPosition();
}
async function addReservation() {
    const name = document.getElementById('res-name').value;
    const date = document.getElementById('res-date').value;
    const time = document.getElementById('res-time').value;
    const menuEls = document.querySelectorAll('.res-menu:checked');
    const password = localStorage.getItem('admin_password');

    if (!name || menuEls.length === 0) {
        alert("名前とメニューを選択してください");
        return;
    }

    const selectedMenus = Array.from(menuEls).map(el => el.value);
    
    // 読み込んだ MENU_DURATION を使って計算
    let totalMin = 0;
    selectedMenus.forEach(m => {
        const d = MENU_DURATION[m] || 30; // データがなければ30分
        totalMin += d;
    });

    const [h, min] = time.split(':').map(Number);
    const endD = new Date(2000, 0, 1, h, min + totalMin);
    const end_time = `${String(endD.getHours()).padStart(2, '0')}:${String(endD.getMinutes()).padStart(2, '0')}`;

    try {
        const response = await fetch("https://bcahztzetpfuklipjmxx.supabase.co/functions/v1/admin-service", {
            method: "POST",
// headers の中を修正
headers: { 
    "Content-Type": "application/json",
    "apikey": window.CONFIG?.SUPABASE_KEY, 
    "Authorization": `Bearer ${window.CONFIG?.SUPABASE_KEY}` 
},
            body: JSON.stringify({
                mode: "add",
                name: name,
                menus: selectedMenus.join(','),
                date: date,
                time: time,
                end_time: end_time, // ここで計算した値が入る
                password: password
            })
        });

        if (!response.ok) throw new Error("保存失敗");

        alert("予約を保存しました");
        closeModal();
        await reloadWithPosition();

    } catch (err) {
        alert("保存に失敗しました。パスワードを確認してください。");
    }
}
async function deleteRes(id) {
    if (!confirm("削除しますか？")) return;
    const password = localStorage.getItem('admin_password');
    await fetch("https://bcahztzetpfuklipjmxx.supabase.co/functions/v1/admin-service", {
        method: "POST",
// headers の中を修正
headers: { 
    "Content-Type": "application/json",
    "apikey": window.CONFIG?.SUPABASE_KEY, 
    "Authorization": `Bearer ${window.CONFIG?.SUPABASE_KEY}` 
},
        body: JSON.stringify({ mode: "delete", id: id, password: password })
    });
    closeModal(); 
    await reloadWithPosition();
}
window.handleCalendarChange = v => { if(v) { baseDate = new Date(v.replace(/-/g, '/')); render(); } };
window.moveDate = n => { baseDate.setDate(baseDate.getDate() + n); render(); };
window.closeModal = () => document.getElementById('slot-modal').style.display = 'none';

function updateNowLine() {
    document.querySelectorAll('.now-line').forEach(el => el.remove());
    const now = new Date(), dateStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`, col = document.getElementById(`col-${dateStr}`);
    if (!col) return;
    const currentMins = now.getHours()*60 + now.getMinutes();
    const slots = col.querySelectorAll('.slot');
    if (slots.length === 0) return;

    // 各スロットの実際の時間とoffsetTopから、現在時刻の位置を線形補間で計算
    let topPosition = null;
    for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const slotTime = slot.dataset.time; // "10:00" のような形式
        if (!slotTime) continue;
        const [sh, sm] = slotTime.split(':').map(Number);
        const slotMins = sh * 60 + sm;
        const slotEndMins = slotMins + 30; // 各スロットは30分単位

        if (currentMins >= slotMins && currentMins < slotEndMins) {
            // このスロット内に現在時刻がある → 比例配分で位置を計算
            const ratio = (currentMins - slotMins) / 30;
            topPosition = slot.offsetTop + slot.offsetHeight * ratio;
            break;
        } else if (currentMins < slotMins && i === 0) {
            // 最初のスロットより前
            topPosition = slot.offsetTop;
            break;
        }
    }

    // 現在時刻が最後のスロットより後の場合
    if (topPosition === null && slots.length > 0) {
        const lastSlot = slots[slots.length - 1];
        const lastTime = lastSlot.dataset.time;
        if (lastTime) {
            const [lh, lm] = lastTime.split(':').map(Number);
            const lastMins = lh * 60 + lm;
            if (currentMins >= lastMins + 30) {
                topPosition = lastSlot.offsetTop + lastSlot.offsetHeight;
            }
        }
    }

    if (topPosition !== null) {
        const line = document.createElement('div');
        line.className = 'now-line';
        line.style.top = `${topPosition}px`;
        col.appendChild(line);
    }
}
// ★ 今表示している最後の日付を覚えておく（最初は4日目）
let lastDate = new Date(baseDate);
lastDate.setDate(lastDate.getDate() + 3); // baseDate + 3日 = 4日目

function setupScrollWatcher() {
    const container = document.getElementById("days-wrapper");
    if (!container) return;

    // ★ 既存のリスナーを削除（重複防止）
    if (container._scrollHandler) {
        container.removeEventListener("scroll", container._scrollHandler);
    }

    // ★ スクロールハンドラを作成
    let lastScrollLeft = container.scrollLeft;
    const scrollHandler = () => {
        const headerRow = document.getElementById("date-header-row");
        if (headerRow) headerRow.scrollLeft = container.scrollLeft;

        // 左へスクロールしているか調べる
        // （右へ進んでいる時や、再描画で位置が戻っただけの時は、前の日を足さない）
        const goingLeft = container.scrollLeft < lastScrollLeft;
        lastScrollLeft = container.scrollLeft;

        const nearRight =
            container.scrollLeft + container.clientWidth >= container.scrollWidth - 200;
        if (nearRight) addNextDayColumn();

        // ★ 左へスクロールして左端に近づいたら前の日を追加
        const nearLeft = container.scrollLeft <= 100;
        if (goingLeft && nearLeft) {
            addPrevDayColumn();
            lastScrollLeft = container.scrollLeft; // 位置を補正した後の値を基準にする
        }
    };

    // ★ ハンドラを保存して登録
    container._scrollHandler = scrollHandler;
    container.addEventListener("scroll", scrollHandler);
}

function addPrevDayColumn() {
    const wrap = document.getElementById('days-wrapper');
    if (!wrap) return;

    // いま先頭にあるカラムの前日を計算（baseDate は「<<」「>>」の起点なので、ここでは動かさない）
    const firstCol = wrap.querySelector('.day-column');
    if (!firstCol || !firstCol.dataset.date) return;
    const d = new Date(firstCol.dataset.date.replace(/-/g, '/'));
    d.setDate(d.getDate() - 1);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

    // 既に存在する場合はスキップ
    if (document.getElementById(`col-${dateStr}`)) return;

    const w = d.getDay();
    const isMobile = window.innerWidth < 600;
    const isClosed = (isRegularHoliday(dateStr) || holidays.some(h => h.date === dateStr)) && !specialOpens.some(s => s.date === dateStr);

    // カラム生成
    const col = document.createElement('div');
    col.className = 'day-column';
    col.id = `col-${dateStr}`;
    col.dataset.date = dateStr;
    col.style.minWidth = "260px";
    col.style.maxWidth = "260px";
    col.style.width = "260px";
    col.style.flex = "0 0 auto";
    col.style.padding = "0";
    col.style.margin = "0";
    col.style.boxSizing = "border-box";

    col.innerHTML = `
        <div style="background:#f2f2f7; padding:8px; text-align:center; border-bottom:1px solid #ddd;">
            <div onclick="toggleDay('${dateStr}', ${isClosed})"
                style="font-size:11px; text-decoration:underline; cursor:pointer; color:#007aff;">
                ${isClosed ? '営業にする' : '休みにする'}
            </div>
        </div>`;

    for (let h = 10; h <= 18; h++) {
        ['00', '30'].forEach(m => {
            renderSlot(col, dateStr, `${String(h).padStart(2, '0')}:${m}`, isClosed);
        });
    }

    // ★ 先頭に挿入
    wrap.insertBefore(col, wrap.firstChild);


    // ★ スクロール位置を維持（挿入した分だけ右にずらす）
    const container = document.getElementById("days-wrapper");
    container.scrollLeft += 260 + 10; // カラム幅 + gap

    // ★ ヘッダーも先頭に追加
    const headerRow = document.getElementById('date-header-row');
    if (headerRow && !isMobile) {
        const headerCell = document.createElement('div');
        headerCell.style.minWidth = "260px";
        headerCell.style.maxWidth = "260px";
        headerCell.style.flex = "none";
        headerCell.style.textAlign = "center";
        headerCell.style.fontWeight = "bold";
        headerCell.style.fontSize = "18px";
        headerCell.style.padding = "0";
        headerCell.style.background = "#f2f2f7";
        headerCell.style.borderRadius = "8px";
        headerCell.innerHTML = `${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')} (${['日','月','火','水','木','金','土'][w]})`;
        headerRow.insertBefore(headerCell, headerRow.firstChild);
        headerRow.scrollLeft = container.scrollLeft;
    }
}

function addNextDayColumn() {
    const wrap = document.getElementById('days-wrapper');
    if (!wrap) return;
    wrap.style.gap = "10px";

    // ★ 次に追加する日付 = lastDate + 1日
    const d = new Date(lastDate);
    d.setDate(d.getDate() + 1);

    // ★ lastDate を更新（ここが超重要）
    lastDate = new Date(d);

    const dateStr =
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    
    const w = d.getDay();
    const isMobile = window.innerWidth < 600;

    const isClosed =
        (isRegularHoliday(dateStr) || holidays.some(h => h.date === dateStr)) &&
        !specialOpens.some(s => s.date === dateStr);

    // ★ カラム生成（320px 固定）
    const col = document.createElement('div');
    col.className = 'day-column';
    col.id = `col-${dateStr}`;
    col.dataset.date = dateStr;

    // ★ iPhone Safari対策：スタイルを明示的に設定
    col.style.minWidth = "260px";
    col.style.maxWidth = "260px";
    col.style.width = "260px";
    col.style.flex = "0 0 auto";
    col.style.padding = "0";
    col.style.margin = "0";
    col.style.boxSizing = "border-box";

    if (isMobile) {
        col.innerHTML = `
            <div style="background:#f2f2f7; padding:12px; text-align:center; border-bottom:1px solid #ddd;">
                <b style="font-size:16px;">${dateStr} (${['日','月','火','水','木','金','土'][w]})</b>
                <div onclick="toggleDay('${dateStr}', ${isClosed})"
                    style="font-size:11px; text-decoration:underline; cursor:pointer; color:#007aff;">
                    ${isClosed ? '営業にする' : '休みにする'}
                </div>
            </div>`;
    } else {
        col.innerHTML = `
            <div style="background:#f2f2f7; padding:8px; text-align:center; border-bottom:1px solid #ddd;">
                <div onclick="toggleDay('${dateStr}', ${isClosed})"
                    style="font-size:11px; text-decoration:underline; cursor:pointer; color:#007aff;">
                    ${isClosed ? '営業にする' : '休みにする'}
                </div>
            </div>`;
    }

    // ★ スロット生成
    for (let h = 10; h <= 18; h++) {
        ['00', '30'].forEach(m => {
            renderSlot(col, dateStr, `${String(h).padStart(2, '0')}:${m}`, isClosed);
        });
    }

    wrap.appendChild(col);

    // ★★★ PC の場合：ヘッダーも 320px 幅で追加（render と完全同期）★★★
    if (!isMobile) {
        const headerRow = document.getElementById('date-header-row');
        if (headerRow) {
            const headerCell = document.createElement('div');

            headerCell.style.minWidth = "260px";
            headerCell.style.maxWidth = "260px";
            headerCell.style.flex = "none";
            headerCell.style.textAlign = "center";
            headerCell.style.fontWeight = "bold";
            headerCell.style.fontSize = "18px";
            headerCell.style.padding = "0";
            headerCell.style.background = "#f2f2f7";
            headerCell.style.borderRadius = "8px";

            headerCell.innerHTML =
                `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} (${['日','月','火','水','木','金','土'][w]})`;

            headerRow.appendChild(headerCell);
        }
    }
}

// ===== プルトゥリフレッシュ =====
(function setupPullToRefresh() {
    // スマホでは「上へスクロールで前の日に戻る」ので、引っ張って更新は無効にする（更新はナビの更新ボタン）
    if (window.innerWidth < 600) return;

    let startY = 0;
    let isPulling = false;
    let indicator = null;

    // インジケーター作成
    function createIndicator() {
        const el = document.createElement('div');
        el.id = 'ptr-indicator';
        el.style.cssText = 'position:fixed; top:0; left:0; right:0; height:0; background:#007aff; display:flex; align-items:flex-end; justify-content:center; overflow:hidden; z-index:9999; transition:height 0.1s; padding-bottom:0;';
        el.innerHTML = '<span id="ptr-text" style="color:#fff; font-size:13px; font-weight:bold; padding-bottom:8px; opacity:0; transition:opacity 0.2s;">↓ 引っ張って更新</span>';
        document.body.appendChild(el);
        return el;
    }

    // iPad対応：scrollYとscrollTopの両方をチェック
    function getScrollTop() {
        return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
    }

    document.addEventListener('touchstart', (e) => {
        // ページ最上部かつモーダルが開いていない時のみ
        if (getScrollTop() === 0 && document.getElementById('slot-modal').style.display !== 'flex') {
            startY = e.touches[0].clientY;
            isPulling = false; // touchmoveで判定する
            if (!indicator) indicator = createIndicator();
        }
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
        if (getScrollTop() > 0) { isPulling = false; return; }
        if (document.getElementById('slot-modal').style.display === 'flex') return;

        const diff = e.touches[0].clientY - startY;
        if (diff <= 0) { isPulling = false; return; }

        isPulling = true;

        const height = Math.min(diff * 0.4, 60);
        indicator.style.height = height + 'px';

        const text = document.getElementById('ptr-text');
        if (height > 40) {
            text.style.opacity = '1';
            text.textContent = '✓ 離して更新';
        } else {
            text.style.opacity = height > 15 ? '1' : '0';
            text.textContent = '↓ 引っ張って更新';
        }
    }, { passive: true });

    document.addEventListener('touchend', async (e) => {
        if (!indicator) return;

        const height = parseFloat(indicator.style.height) || 0;
        if (isPulling && height > 40) {
            // 更新実行
            indicator.style.height = '44px';
            document.getElementById('ptr-text').textContent = '更新中...';
            await fetchData();
            baseDate = new Date(); // 今日に戻す
            render();
            indicator.style.height = '0';
        } else {
            indicator.style.height = '0';
        }
        isPulling = false;
    });
})();

// ===== 更新ボタン（画面上部のナビに追加）=====
// スマホは上スクロールで前の日に戻れるようにしたため、「引っ張って更新」の代わりにこのボタンで更新する
(function setupRefreshButton() {
    const nav = document.querySelector('.admin-nav');
    if (!nav || document.getElementById('refresh-btn')) return;

    // カレンダーを開く透明な入力欄が、見た目の日付ボタンより5pxほど下にずれていたので、ぴったり重ねる
    // （画面全体の input 用の余白・枠線の指定が、この入力欄にも効いていたため）
    const cal = document.getElementById('calendar-input');
    if (cal) {
        cal.style.margin = '0';
        cal.style.padding = '0';
        cal.style.border = 'none';
    }

    // スマホは幅が狭いので、日付の表示を少し詰めて、ボタンが収まるようにする
    if (window.innerWidth < 600) {
        const cur = document.getElementById('nav-current');
        if (cur) {
            cur.style.minWidth = '110px';
            cur.style.padding = '8px 14px';
        }
    }

    const btn = document.createElement('button');
    btn.id = 'refresh-btn';
    btn.className = 'nav-btn';
    btn.title = '更新';
    btn.textContent = '↻';
    // 右上に置く。ナビの並びから外すので、「<<  日付  >>」は中央のまま動かない
    btn.style.cssText = 'position:absolute; right:10px; top:50%; transform:translateY(-50%); padding:4px 12px; font-size:24px; line-height:1;';
    btn.onclick = async () => {
        if (btn.disabled) return;
        btn.disabled = true;
        btn.textContent = '…';
        try {
            const ok = await fetchData();
            if (ok) {
                baseDate = new Date(); // 今日に戻す（引っ張って更新と同じ動き）
                render();
            } else {
                alert('更新に失敗しました。通信状況を確認して、もう一度お試しください。');
            }
        } finally {
            btn.disabled = false;
            btn.textContent = '↻';
        }
    };
    nav.appendChild(btn);
})();

// ===== 自前のカレンダー（日付ボタンを押すと表示）=====
// ブラウザ標準のカレンダーは、端末やブラウザによって見た目や動きが違い、
// 一部のiPad（iPad 6世代など）では開かないため、すべての端末で自前のカレンダーを表示する。
(function setupCalendarTap() {
    const cal = document.getElementById('calendar-input');
    const label = document.getElementById('nav-current');
    if (!cal || !label) return;

    cal.style.pointerEvents = 'none'; // 透明な入力欄はタップを受けない
    label.style.cursor = 'pointer';

    const pad2 = n => String(n).padStart(2, '0');
    const DOW = ['月', '火', '水', '木', '金', '土', '日']; // 月曜始まり

    function openCalendar() {
        if (document.getElementById('my-calendar-overlay')) return; // 二重に開かない

        const selected = new Date(baseDate); // いまの起点の日
        const today = new Date();
        let year = selected.getFullYear();
        let month = selected.getMonth();

        const overlay = document.createElement('div');
        overlay.id = 'my-calendar-overlay';
        overlay.style.cssText = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.45); z-index:2000; display:flex; align-items:center; justify-content:center; -webkit-tap-highlight-color:transparent;';

        const card = document.createElement('div');
        card.style.cssText = 'background:#fff; border-radius:16px; padding:20px; width:min(420px, 94vw); box-sizing:border-box; box-shadow:0 8px 30px rgba(0,0,0,0.25); -webkit-user-select:none; user-select:none;';

        const close = () => overlay.remove();
        overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

        function draw() {
            const startDow = (new Date(year, month, 1).getDay() + 6) % 7; // 月曜始まり（月=0 … 日=6）
            const daysInMonth = new Date(year, month + 1, 0).getDate();
            const navBtn = 'width:48px; height:48px; border:none; border-radius:24px; background:#f2f2f7; color:#000; font-size:24px; cursor:pointer; padding:0;';

            let html = `
              <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px;">
                <button data-nav="-1" style="${navBtn}">‹</button>
                <div style="font-size:19px; font-weight:bold; color:#000;">${year}年${month + 1}月</div>
                <button data-nav="1" style="${navBtn}">›</button>
              </div>
              <div style="display:grid; grid-template-columns:repeat(7, 1fr); text-align:center; font-size:13px; margin-bottom:4px;">
                ${DOW.map((d, i) => `<div style="padding:4px 0; color:${i === 6 ? '#ff3b30' : i === 5 ? '#007aff' : '#888'};">${d}</div>`).join('')}
              </div>
              <div style="display:grid; grid-template-columns:repeat(7, 1fr); gap:2px;">`;

            for (let i = 0; i < startDow; i++) html += '<div></div>';

            for (let d = 1; d <= daysInMonth; d++) {
                const isSelected = (year === selected.getFullYear() && month === selected.getMonth() && d === selected.getDate());
                const isToday = (year === today.getFullYear() && month === today.getMonth() && d === today.getDate());
                const dow = (startDow + d - 1) % 7;
                const color = isSelected ? '#fff' : (dow === 6 ? '#ff3b30' : dow === 5 ? '#007aff' : '#000');
                const bg = isSelected ? '#007aff' : 'transparent';
                const border = (isToday && !isSelected) ? '2px solid #007aff' : '2px solid transparent';
                const weight = (isSelected || isToday) ? 'bold' : 'normal';
                html += `<button data-day="${d}" style="height:50px; border:${border}; border-radius:25px; background:${bg}; color:${color}; font-size:18px; font-weight:${weight}; cursor:pointer; padding:0;">${d}</button>`;
            }

            html += `</div>
              <button data-close="1" style="width:100%; margin-top:14px; padding:14px; border:none; border-radius:12px; background:#f2f2f7; color:#000; font-size:16px; font-weight:bold; cursor:pointer;">閉じる</button>`;

            card.innerHTML = html;

            card.querySelectorAll('[data-nav]').forEach(b => {
                b.onclick = () => {
                    month += Number(b.dataset.nav);
                    if (month < 0) { month = 11; year--; }
                    if (month > 11) { month = 0; year++; }
                    draw();
                };
            });
            card.querySelectorAll('[data-day]').forEach(b => {
                b.onclick = () => {
                    const dateStr = `${year}-${pad2(month + 1)}-${pad2(Number(b.dataset.day))}`;
                    close();
                    if (typeof window.handleCalendarChange === 'function') window.handleCalendarChange(dateStr);
                };
            });
            const closeBtn = card.querySelector('[data-close]');
            if (closeBtn) closeBtn.onclick = close;
        }

        draw();
        overlay.appendChild(card);
        document.body.appendChild(overlay);
    }

    label.addEventListener('click', () => {
        try {
            openCalendar();
        } catch (e) {
            // 自前のカレンダーを出せなかった時は、ブラウザ標準のカレンダーに戻す
            console.error('自前カレンダーのエラー:', e);
            const stale = document.getElementById('my-calendar-overlay');
            if (stale) stale.remove();
            cal.style.pointerEvents = 'auto';
        }
    });
})();
