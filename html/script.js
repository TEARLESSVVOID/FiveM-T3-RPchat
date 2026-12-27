const log = document.getElementById('chat-log');
const input = document.getElementById('chat-input');
const inputWrap = document.getElementById('chat-input-wrap');
const suggest = document.getElementById('chat-suggest');
const emojiPanel = document.getElementById('chat-emoji');
const emojiBtn = document.getElementById('chat-emoji-btn');
const attach = document.getElementById('chat-attach');
const attachList = document.getElementById('chat-attach-list');
const attachInfo = document.getElementById('chat-attach-info');
const attachRemove = document.getElementById('chat-attach-remove');
const newMsgBadge = document.getElementById('chat-newmsg');
const newMsgCount = document.getElementById('chat-newmsg-count');
const newMsgLabel = newMsgBadge.querySelector('.newmsg-label');
const lightbox = document.getElementById('chat-lightbox');
const lightboxImg = document.getElementById('chat-lightbox-img');

let isOpen = false;
let lastActivity = Date.now();  // 最后一条消息的到达时间（整组淡出的基准）
let msgTime = 8;    // 消息停留秒数

// 消息显示模式：'auto' = 仅消息（超时隐藏）；'always' = 常显
let displayMode = 'auto';
let displayModeInitialized = false;
try {
    const savedMode = window.localStorage.getItem('t3chatDisplayMode');
    if (savedMode === 'always' || savedMode === 'auto') displayMode = savedMode;
} catch (_) {}

function applyDisplayMode() {
    if (displayMode === 'always') {
        // 常显：取消淡出计时，并把已淡出的列表立即恢复
        if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
        log.classList.remove('faded', 'is-hidden');
    } else {
        scheduleFade();
    }
}

function toggleDisplayMode() {
    displayMode = (displayMode === 'always') ? 'auto' : 'always';
    try { window.localStorage.setItem('t3chatDisplayMode', displayMode); } catch (_) {}
    applyDisplayMode();
}
let maxVisible = 10;  // 屏幕上最多显示条数（超出裁掉）
let showTime = true;  // 是否显示时间戳

// 消息类型自动配色：正文按 kind 着色（名字保持白色粗体），无需手动 ^N 色码。
// 默认表是兜底，客户端 open 时会用 config.lua 的 KindColors 覆盖
let kindColors = {
    say:  '#ffffff',
    shout:'#ffb74d',
    civ:  '#b0c4de',
    me:   '#c8a2da',
    do:   '#e1bee7',
    gooc: '#a7c5e8',
    radio:'#66bb6a',
    img:  '#ce93d8',
};

function safeColor(v, fallback) {
    return (typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v)) ? v : fallback;
}

function kindColor(name) {
    return kindColors[name] || '#ffffff';
}
let suggestions = new Map();  // 指令补全候选：key=小写指令名 → { name, help, params }
let tabState = null;          // 补全候选 { prefix, matches, idx, page, pageSize }
let history = [];             // 已发送消息历史
let historyIdx = null;        // 正在浏览的历史下标，null = 未在浏览历史
let draftBeforeHistory = '';  // 浏览历史前输入框的草稿
let pendingImages = [];       // 待发送图片数组（最多 3 张）[{ thumb, full }]
const MAX_PENDING_IMAGES = 3;

// ===== 未读消息（上翻离开底部才显示浮标；上翻状态绝不自动往下）=====
let unreadCount = 0;
let userScrolledUp = false;    // 玩家是否上翻离开了底部
let savedScrollTop = 0;        // 上翻时关闭/隐藏前的滚动位置，重新打开时还原
const BOTTOM_THRESHOLD = 32;   // 距底部多少像素内算"贴底"

function isLogAtBottom() {
    return (log.scrollHeight - log.scrollTop - log.clientHeight) <= BOTTOM_THRESHOLD;
}

let badgeState = null;

function updateUnreadBadge() {
    // 默认不显示：只有玩家上翻离开底部（或有新消息未读）才出现
    const show = unreadCount > 0 || !isLogAtBottom();
    const key = show ? String(unreadCount) : 'hide';
    if (key === badgeState) return;   // 状态没变不动 DOM（scroll 高频触发也安全）
    badgeState = key;

    if (!show) {
        newMsgBadge.classList.remove('show');
        return;
    }

    if (unreadCount > 0) {
        newMsgCount.style.display = '';
        newMsgCount.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
        newMsgLabel.textContent = '条新消息';
    } else {
        // 只是上翻看历史、没有新消息：不显示数字，提示可以回到底部
        newMsgCount.style.display = 'none';
        newMsgLabel.textContent = '回到底部';
    }
    newMsgBadge.classList.add('show');
}

function clearUnread() {
    unreadCount = 0;
}

newMsgBadge.addEventListener('click', (e) => {
    e.stopPropagation();
    clearUnread();
    log.scrollTo({ top: log.scrollHeight, behavior: 'smooth' });
});

// 滚动监听：维护"是否上翻"状态；滚回底部时清零并收起浮标
// passive 监听不阻塞滚动，配合 badgeState 缓存，性能无负担
log.addEventListener('scroll', () => {
    userScrolledUp = !isLogAtBottom();
    if (userScrolledUp === false && unreadCount > 0) unreadCount = 0;
    updateUnreadBadge();
}, { passive: true });

// ===== 多行输入 =====
let multilineRows = 5;   // 自动增高上限（行数），open 时由 config 下发
const LINE_HEIGHT = 21;  // 与 CSS line-height 一致

function autoGrow() {
    // 单行（99% 的输入）且高度已经是单行高度：直接返回。
    // 原来每敲一个字都先写 height:auto 再读 scrollHeight —— 那是同步强制回流，
    // 打字越快越卡。现在只在"行数真的变了"时才量一次。
    if (input.value.indexOf('\n') === -1 && lastInputH === LINE_HEIGHT) return;

    input.style.height = 'auto';
    const maxH = Math.max(1, multilineRows) * LINE_HEIGHT;
    const h = Math.min(input.scrollHeight, maxH);
    lastInputH = h;
    input.style.height = h + 'px';
    inputWrap.style.height = h + 'px';
    // 超过上限后让光标保持在可见位置（内部滚动）
    if (input.scrollHeight > maxH) input.scrollTop = input.scrollHeight;
}
let lastInputH = LINE_HEIGHT;

/* 光标是否位于首行/末行：决定 ↑↓ 是翻历史还是移动光标 */
function caretOnFirstLine() {
    return !input.value.slice(0, input.selectionStart).includes('\n');
}
function caretOnLastLine() {
    return !input.value.slice(input.selectionStart).includes('\n');
}

// 补全列表每页条数：超出只在一页内滚动，绝不把输入框顶出屏幕
const HINT_PAGE_SIZE = 7;

const resName = (typeof GetParentResourceName === 'function')
    ? GetParentResourceName()
    : 'T3-Chat';

function post(name, data = {}) {
    return fetch(`https://${resName}/${name}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify(data),
    });
}

function esc(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/* ---------- 消息渲染 ----------
     名字     粗体白（sender-name）
     附加信息 降透明度（sender-meta）：id / 距离 / 括号 / 动词前缀
     正文     按类型配色；shout 加粗、civ/me/do 斜体
   系统消息用居中药丸（notice）。^1-^9 色码映射 .color-N。
*/
function colorize(text) {
    // ^N 色码 → .color-N（未闭合的色码作用到行尾）
    let html = esc(text);
    let depth = 0;
    html = html.replace(/\^(\d)/g, (m, d) => {
        const close = depth > 0 ? '</span>' : '';
        depth = 1;
        return `${close}<span class="color-${d}">`;
    });
    if (depth > 0) html += '</span>';
    return html;
}

function senderHtml(p, withColon) {
    let html = `<span class="sender-name">${esc(p.name || '')}</span>`;
    if (p.id) html += `<span class="sender-meta"> [${esc(p.id)}]</span>`;
    if (withColon) html += `<span class="sender-meta">:</span> `;
    return html;
}

function distHtml(p) {
    return p.dist ? ` <span class="sender-meta">(${esc(p.dist)})</span>` : '';
}

function buildPayload(p) {
    const text = esc(p.text || '');

    switch (p.kind) {
        case 'say':
            return senderHtml(p, true) +
                   `<span class="msg-text" style="color:${kindColor('say')}">${text}</span>` + distHtml(p);

        case 'shout':
            return senderHtml(p, true) +
                   `<span class="msg-text msg-text-bold" style="color:${kindColor('shout')}">${text}</span>` + distHtml(p);

        case 'civ':
            return senderHtml(p, true) +
                   `<span class="msg-text msg-text-italic" style="color:${kindColor('civ')}">${text}</span>` + distHtml(p);

        case 'me':
            // RP 叙述规范：整行融入类型色，名字与动作同色斜体（不再白色突兀）
            return `<span class="msg-text msg-text-italic" style="color:${kindColor('me')}">* </span>` +
                   `<span class="sender-name msg-text-italic" style="color:${kindColor('me')}">${esc(p.name)}</span>` +
                   (p.id ? `<span class="sender-meta msg-text-italic" style="color:${kindColor('me')}"> [${esc(p.id)}]</span>` : '') +
                   ` <span class="msg-text msg-text-italic" style="color:${kindColor('me')}">${text}</span>` + distHtml(p);

        case 'do':
            return `<span class="msg-text msg-text-italic" style="color:${kindColor('do')}">* ${text}</span>` +
                   ` <span class="sender-meta msg-text-italic" style="color:${kindColor('do')}">((${esc(p.name)}))</span>` + distHtml(p);

        case 'gooc': {
            const oc = kindColor('gooc');
            return `<span class="msg-text msg-text-italic" style="color:${oc}">(( ` +
                   `<span style="font-weight:700">${esc(p.name)}</span>` +
                   (p.id ? ` [${esc(p.id)}]` : '') +
                   `: ${text} ))</span>`;
        }

        case 'radio': {
            // 电台频道：消息带 [Radio] 前缀
            const rc = kindColor('radio');
            return `<span class="msg-text msg-text-bold" style="color:${rc}">[Radio] </span>` +
                   `<span class="sender-name" style="color:${rc}">${esc(p.name)}</span>` +
                   (p.id ? `<span class="sender-meta" style="color:${rc}"> [${esc(p.id)}]</span>` : '') +
                   `<span class="sender-meta" style="color:${rc}">:</span> ` +
                   `<span class="msg-text" style="color:${rc}">${text}</span>`;
        }

        case 'image':
        case 'oocimg': {
            // 图片消息：一条可带多张（≤3）缩略图，点开按 imgId 拉原图
            const isOoc = p.kind === 'oocimg';
            const imgs = Array.isArray(p.imgs)
                ? p.imgs
                : (p.img ? [{ thumb: p.img, id: p.imgId }] : []);
            const tag = imgs.length > 1 ? `[${imgs.length} 张图片]` : '[图片]';
            const cap = p.text ? ` <span class="msg-text${isOoc ? ' msg-text-italic' : ''}" style="color:${isOoc ? kindColor('gooc') : kindColor('say')}">${text}</span>` : '';
            const head = isOoc
                ? `<span class="sender-meta">(( </span><span class="sender-name">${esc(p.name)}</span>` +
                  (p.id ? `<span class="sender-meta"> [${esc(p.id)}]</span>` : '') +
                  `<span class="sender-meta">: <span style="color:${kindColor('img')}">${tag}</span></span>` + cap +
                  `<span class="sender-meta"> ))</span>`
                : senderHtml(p, false) +
                  `<span class="sender-meta">: <span style="color:${kindColor('img')}">${tag}</span></span>` + cap +
                  distHtml(p);
            const imgTags = imgs.map((im) =>
                `<img class="msg-image" src="${esc(im.thumb || '')}" data-img-id="${esc(im.id || '')}" alt="">`
            ).join('');
            return head + (imgTags ? `<div class="msg-image-wrap">${imgTags}</div>` : '');
        }

        case 'join':
            // 系统提示：居中药丸样式（蓝色变体）
            return `<span class="msg-notice msg-notice-blue">${text}</span>`;
        case 'leave':
            return `<span class="msg-notice">${text}</span>`;
        default:
            // 其它插件消息/指令反馈：支持 ^1-^9 色码
            return (p.name ? `<span class="raw-name">${esc(p.name)}:</span> ` : '') +
                   `<span class="raw-text"${p.color ? ` style="color:${esc(p.color)}"` : ''}>${colorize(p.text || '')}</span>`;
    }
}

function timestampHtml() {
    if (!showTime) return '';
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `<span class="msg-time">[${hh}:${mm}]</span>`;
}

function trimLog() {
    while (log.children.length > maxVisible) {
        log.removeChild(log.firstChild);
    }
}

function addMessage(p) {
    // 先判断是否贴底（append 之前判断才准）：贴底才自动滚，翻历史时新消息不顶屏
    const atBottom = isLogAtBottom();

    const li = document.createElement('li');
    li.className = 'msg';
    li.innerHTML = timestampHtml() + buildPayload(p);
    log.appendChild(li);

    trimLog();

    // 新消息到达：刷新计时并让整组消息重新可见
    // ⚠ 必须先恢复显示（移除 is-hidden/display:none）再滚动：
    //   display:none 时 scrollHeight=0，先设 scrollTop 会把它归零，
    //   内容恢复后仍停在顶部 —— 这就是"聊天框自动往顶部靠"的原因
    lastActivity = Date.now();
    log.classList.remove('faded');
    if (log.classList.contains('is-hidden')) log.classList.remove('is-hidden');

    // 只有贴底才跟随滚动；玩家上翻看历史时，新消息绝不把他拉到底部
    if (atBottom) {
        log.scrollTop = log.scrollHeight;
        clearUnread();
    } else {
        unreadCount += 1;
        updateUnreadBadge();
    }

    scheduleFade();     // 关闭状态下重新安排"到点淡出"
}

// 图片点击：事件委托，避免每条消息都绑一次监听（消息一多就是负担）
log.addEventListener('click', (e) => {
    const img = e.target.closest('.msg-image');
    if (!img) return;
    e.stopPropagation();
    openLightbox(img.src, img.dataset.imgId || null);
});

/* ---------- 图片灯箱 ---------- */
let lightboxId = null;
const fullCache = new Map();   // imgId → 原图 dataURL（点开过就留在本地，不再重复拉）

function openLightbox(src, imgId) {
    lightboxImg.src = src;                 // 先立刻显示缩略图，响应零延迟
    lightbox.classList.add('show');
    lightboxId = imgId || null;

    if (!lightboxId) return;
    if (fullCache.has(lightboxId)) {
        lightboxImg.src = fullCache.get(lightboxId);
        return;
    }
    post('imageFull', { id: lightboxId }); // 按需拉原图，到了再替换
}

function closeLightbox() {
    lightbox.classList.remove('show');
    lightboxImg.src = '';
    lightboxId = null;
}
lightbox.addEventListener('click', closeLightbox);

function onFullImage(id, data) {
    if (!id || !data) return;
    fullCache.set(id, data);
    if (fullCache.size > 8) {
        const first = fullCache.keys().next().value;
        fullCache.delete(first);
    }
    if (lightbox.classList.contains('show') && lightboxId === id) {
        lightboxImg.src = data;
    }
}

/* ---------- 空输入框循环提示 ---------- */
const hintWrap = document.getElementById('chat-hint');
const hintText = document.getElementById('chat-hint-text');

let hints = [
    '按 T 打开聊天框，Esc 关闭',
    '直接打字 = 附近玩家可见的普通聊天',
    '/me 动作描述，例：/me 抬手打了个招呼',
    '/do 场景描述，例：/do 地上留着一串脚印',
    '/say 大喊（更远可见），/gooc 全服公告',
    '输入 / 查看指令，Tab 补全，↑↓ 翻历史',
    'Ctrl+V 可以直接粘贴图片',
    '有图片时还能继续打字，Enter 一起发出',
    '右侧笑脸按钮可以选表情',
];
let hintIdx = 0;
let hintTimer = null;
let hintAnimating = false;
let hintInterval = 3000;

function hintCanShow() {
    return isOpen && input.value.length === 0 && pendingImages.length === 0;
}

function updateHintVisibility() {
    hintWrap.classList.toggle('hidden', !hintCanShow());
}

function rollHintNext() {
    if (hintAnimating || !hints.length || !hintCanShow()) return;
    hintAnimating = true;

    hintText.classList.remove('roll-in');
    hintText.classList.add('roll-out');

    setTimeout(() => {
        hintText.textContent = hints[hintIdx % hints.length];
        hintIdx += 1;
        hintText.classList.remove('roll-out');
        void hintText.offsetWidth;          // 强制重排，让下一段动画从头播
        hintText.classList.add('roll-in');
        setTimeout(() => {
            hintText.classList.remove('roll-in');
            hintAnimating = false;
        }, 320);
    }, 260);
}

function restartHintRotation() {
    if (hintTimer) {
        clearInterval(hintTimer);
        hintTimer = null;
    }
    hintAnimating = false;
    hintText.classList.remove('roll-in', 'roll-out');

    if (!hints.length) {
        hintWrap.classList.add('hidden');
        return;
    }

    hintIdx = 0;
    hintText.textContent = hints[0];
    hintIdx = 1;
    updateHintVisibility();
    hintTimer = setInterval(rollHintNext, Math.max(1000, hintInterval));
}

function stopHintRotation() {
    if (hintTimer) {
        clearInterval(hintTimer);
        hintTimer = null;
    }
    hintAnimating = false;
    hintText.classList.remove('roll-in', 'roll-out');
}


/* ---------- 待发送图片（最多 3 张，可分别移除） ---------- */
const INPUT_PLACEHOLDER = '';

function renderAttach() {
    if (!pendingImages.length) {
        attach.style.display = 'none';
        attachList.innerHTML = '';
        attachInfo.textContent = '';
        input.placeholder = INPUT_PLACEHOLDER;
        updateHintVisibility();
        return;
    }

    attach.style.display = 'flex';
    attachList.innerHTML = pendingImages.map((img, i) =>
        `<span class="attach-thumb"><img src="${img.thumb}" alt="">` +
        `<span class="attach-del" data-idx="${i}" title="移除这张">&#10005;</span></span>`
    ).join('');

    const totalKb = pendingImages.reduce((s, x) => s + (x.kb || 0), 0);
    attachInfo.textContent = `${pendingImages.length}/${MAX_PENDING_IMAGES} 张 · 缩略 ${Math.max(1, Math.round(totalKb))}KB`;
    // 提示玩家可以继续打字：说明文字会和图片一起发出去
    input.placeholder = '输入说明文字，Enter 连同图片一起发送';
    updateHintVisibility();          // 有图片时隐藏循环提示，避免和提示文字重叠
}

function addPendingImage(payload) {
    if (pendingImages.length >= MAX_PENDING_IMAGES) return false;
    pendingImages.push(payload);
    renderAttach();
    return true;
}

function clearPendingImages() {
    pendingImages = [];
    renderAttach();
}

// 单张移除（点缩略图右上角的 ✕）
attachList.addEventListener('mousedown', (e) => {
    const del = e.target.closest('.attach-del');
    if (!del) return;
    e.preventDefault();
    e.stopPropagation();
    pendingImages.splice(Number(del.dataset.idx), 1);
    renderAttach();
    refocusInput(0);
});

// 全部移除
attachRemove.addEventListener('click', (e) => {
    e.stopPropagation();
    clearPendingImages();
    input.focus();
});

/* ---------- TAB / 上下键 补全（大小写不敏感：/CIV 与 /civ 均可提示补全） ---------- */
function getMatches() {
    const v = input.value.toLowerCase();
    if (!v.startsWith('/')) return [];
    const out = [];
    suggestions.forEach((s, key) => {
        if (key.startsWith(v)) out.push(s.name);
    });
    out.sort((a, b) => a.localeCompare(b));
    return out;
}

/* 渲染单条建议：指令名 + 参数占位（[参数名]，来自 chat:addSuggestion 的 params） */
function cmdHtml(s) {
    const params = (s.params || []).map((p) => {
        const label = (p && typeof p === 'object') ? (p.name || '') : String(p || '');
        return label ? `<span class="hint-param">[${esc(label)}]</span>` : '';
    }).join('');
    return `<span class="hint-cmd">${esc(s.name)}</span>${params}`;
}

let suggestShown = false;
let hintRenderKey = '';

function setSuggestVisible(on) {
    if (suggestShown === on) return;   // 状态没变就不碰 style，别每敲一个字都触发样式失效
    suggestShown = on;
    suggest.style.display = on ? 'flex' : 'none';
    if (!on) {
        suggest.innerHTML = '';
        hintRenderKey = '';
    }
}

function updateHint(force) {
    const matches = tabState ? tabState.matches : getMatches();

    if (!matches.length || !isOpen) {
        setSuggestVisible(false);
        return;
    }

    const pages = Math.max(1, Math.ceil(matches.length / HINT_PAGE_SIZE));
    let page = tabState ? tabState.page : 0;
    if (page > pages - 1) page = pages - 1;
    if (page < 0) page = 0;
    if (tabState) tabState.page = page;

    const idx = tabState ? tabState.idx : -1;
    setSuggestVisible(true);   // 列向 flex：列表区滚动 + 翻页条固定底部

    const start = page * HINT_PAGE_SIZE;
    const slice = matches.slice(start, start + HINT_PAGE_SIZE);

    // 内容没变就不重排 DOM（可见页的指令集合才是关键，输入串本身变了不算）
    const key = page + '|' + idx + '|' + slice.join('\u0001');
    if (!force && key === hintRenderKey) return;
    hintRenderKey = key;

    let html = '<div class="hint-list">' + slice.map((m, i) => {
        const sg = suggestions.get(m.toLowerCase()) || { name: m, help: '', params: null };
        return `<div class="hint-item${start + i === idx ? ' active' : ''}" data-idx="${start + i}">` +
            cmdHtml(sg) +
            `<span class="hint-desc">${esc(sg.help || '')}</span>` +
        `</div>`;
    }).join('') + '</div>';

    if (pages > 1) {
        html += `<div class="hint-pager">第 ${page + 1}/${pages} 页 · 共 ${matches.length} 条` +
                `<span class="hint-pager-tip">PageUp / PageDown 翻页</span></div>`;
    }

    suggest.innerHTML = html;

    // 列表区被视口压矮时会内部滚动：保持键盘选中项可见（只滚列表，不带动整个聊天框）
    const act = suggest.querySelector('.hint-item.active');
    const list = suggest.querySelector('.hint-list');
    if (act && list && list.scrollHeight > list.clientHeight + 1) {
        const top = act.offsetTop - list.offsetTop;
        if (top < list.scrollTop) list.scrollTop = top;
        else if (top + act.offsetHeight > list.scrollTop + list.clientHeight) {
            list.scrollTop = top + act.offsetHeight - list.clientHeight;
        }
    }
}

// 点击补全项：整块委托一次即可
suggest.addEventListener('mousedown', (e) => {
    const el = e.target.closest('.hint-item');
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    const i = Number(el.dataset.idx);
    const matches = tabState ? tabState.matches : getMatches();
    if (!matches.length) return;
    if (!tabState) tabState = { prefix: input.value.toLowerCase(), matches, idx: -1, page: 0 };
    tabState.idx = i;
    tabState.page = Math.floor(i / HINT_PAGE_SIZE);
    input.value = tabState.matches[i];
    updateHint(true);
    refocusInput(0);
});

function resetHistoryBrowsing() {
    historyIdx = null;
    draftBeforeHistory = '';
}

function navigateSuggestions(dir) {
    const v = input.value.toLowerCase();
    if (!tabState || tabState.prefix !== v) {
        const matches = getMatches();
        if (!matches.length) return;
        tabState = { prefix: v, matches, idx: -1, page: 0 };
    }
    const len = tabState.matches.length;
    tabState.idx = ((tabState.idx + dir) % len + len) % len;
    tabState.page = Math.floor(tabState.idx / HINT_PAGE_SIZE);
    input.value = tabState.matches[tabState.idx];
    updateHint();
}

function changeHintPage(dir) {
    const matches = tabState ? tabState.matches : getMatches();
    if (!matches.length) return;
    if (!tabState) tabState = { prefix: input.value.toLowerCase(), matches, idx: -1, page: 0 };
    const pages = Math.max(1, Math.ceil(tabState.matches.length / HINT_PAGE_SIZE));
    tabState.page = (tabState.page + dir + pages) % pages;
    updateHint();
}

/* ---------- 历史记录浏览 ---------- */
function navigateHistory(dir) {
    if (!history.length) return;
    if (dir === 'up') {
        if (historyIdx === null) {
            draftBeforeHistory = input.value;
            historyIdx = history.length - 1;
        } else if (historyIdx > 0) {
            historyIdx--;
        }
    } else {
        if (historyIdx === null) return;
        if (historyIdx < history.length - 1) {
            historyIdx++;
        } else {
            // 回到草稿
            historyIdx = null;
            input.value = draftBeforeHistory;
            draftBeforeHistory = '';
            autoGrow();
            updateHint();
            return;
        }
    }
    input.value = history[historyIdx];
    tabState = null;
    autoGrow();
    updateHint();
}

/* ---------- Emoji 面板 ---------- */
const EMOJIS = (
    '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 😍 🥰 😘 😎 🤔 🤨 😐 😑 😴 😪 🤤 😷 🤒 ' +
    '🤕 🤢 🤮 🤧 😵 🤯 🥵 🥶 😱 😨 😰 😥 😢 😭 😤 😠 😡 🤬 💀 ☠️ 👻 👍 👎 👌 ✌️ 🤞 🙏 💪 ' +
    '👋 🤝 🫡 🫶 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 💯 ✅ ❌ ⚠️ ❓ ❗ 💰 💵 🔥 ⭐ ✨ 💥 🎉 🚗 🚓 🚑 🚒 🏥 🍔 🍕 🍺 ☕'
).trim().split(/\s+/);

function buildEmojiPanel() {
    emojiPanel.innerHTML = EMOJIS
        .map((e) => `<span class="emoji-item" data-emoji="${e}">${e}</span>`)
        .join('');
    emojiPanel.querySelectorAll('.emoji-item').forEach((el) => {
        el.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            insertAtCaret(el.dataset.emoji);
        });
    });
}
buildEmojiPanel();

function insertAtCaret(text) {
    // 插入后立刻同步提示可见性（程序改 value 不触发 input 事件）
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    input.value = input.value.slice(0, start) + text + input.value.slice(end);
    const pos = start + text.length;
    input.setSelectionRange(pos, pos);
    input.focus();
    tabState = null;
    autoGrow();
    updateHint();
    updateHintVisibility();
}

function toggleEmojiPanel(force) {
    const show = force !== undefined ? force : !emojiPanel.classList.contains('show');
    emojiPanel.classList.toggle('show', show);
}

emojiBtn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleEmojiPanel();
});

/* ---------- 粘贴图片（双分辨率：缩略图进消息，原图点开才拉取） ---------- */
const imgTier = {
    preview: { maxEdge: 640, quality: 0.62, maxChars: 100000 },
    full:    { maxEdge: 1920, quality: 0.90, maxChars: 700000 },
};
let imgEnabled = true;

function encodeTier(img, tier) {
    let { width, height } = img;
    const maxEdge = tier.maxEdge || 1024;
    if (width > maxEdge || height > maxEdge) {
        const scale = maxEdge / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);

    // 逐级降质，直到体积低于阈值（NUI 消息 / 网络事件都有大小限制）
    let q = tier.quality || 0.8;
    const maxChars = tier.maxChars || 420000;
    let url = canvas.toDataURL('image/jpeg', q);
    while (url.length > maxChars && q > 0.3) {
        q -= 0.08;
        url = canvas.toDataURL('image/jpeg', q);
    }
    return { url, width, height, q };
}

function compressImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = () => {
            const img = new Image();
            img.onerror = reject;
            img.onload = () => {
                const thumb = encodeTier(img, imgTier.preview);
                const full  = encodeTier(img, imgTier.full);

                resolve({
                    thumb: thumb.url,
                    // 原图如果跟缩略图一样（小图/压到底），就不重复上传
                    full: full.url !== thumb.url ? full.url : null,
                    width: full.width,
                    height: full.height,
                    kb: Math.round(thumb.url.length * 0.75 / 1024),
                    fullKb: Math.round(full.url.length * 0.75 / 1024),
                });
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

function makeImageId() {
    return (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).replace(/[^a-z0-9]/g, '');
}

function handlePaste(e) {
    const items = (e.clipboardData || window.clipboardData)?.items;
    if (!items || !isOpen || !imgEnabled) return;

    // 收集剪贴板里的所有图片（有些截图工具一次会塞多张）
    const files = [];
    for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) files.push(file);
        }
    }
    if (!files.length) return;   // 非图片粘贴：走浏览器默认行为（文本）

    e.preventDefault();
    e.stopPropagation();

    const room = MAX_PENDING_IMAGES - pendingImages.length;
    if (room <= 0) { refocusInput(0); return; }   // 已满 3 张，忽略

    let done = 0;
    const batch = files.slice(0, room);
    batch.forEach((file) => {
        compressImage(file)
            .then(({ thumb, full, width, height, kb, fullKb }) => {
                addPendingImage({ thumb, full, width, height, kb, fullKb });
            })
            .catch(() => {})
            .finally(() => {
                done += 1;
                if (done === batch.length) refocusInput(0);
            });
    });
}

// 挂在 document 上（捕获阶段）：即使 DOM 焦点漂到别处，粘贴图片依然有效
document.addEventListener('paste', handlePaste, true);

/* ---------- 发送 ---------- */
function sendCurrent() {
    const value = input.value.trim();

    if (pendingImages.length) {
        // 最多 3 张一起发：一条消息带多张缩略图 + 一个说明
        const imgs = pendingImages.slice(0, MAX_PENDING_IMAGES);
        const ids = imgs.map(() => makeImageId());
        const caption = value.slice(0, 320);
        clearPendingImages();
        input.value = '';
        tabState = null;
        autoGrow();
        toggleEmojiPanel(false);
        if (caption && history[history.length - 1] !== caption) {
            history.push(caption);
            if (history.length > 50) history.shift();
        }
        post('image', {
            ids,
            thumbs: imgs.map((x) => x.thumb),
            fulls: imgs.map((x) => x.full || null),
            text: caption,
        });
        return;
    }

    if (!value) {
        post('close');
        return;
    }

    // 记录历史（跳过连续重复）
    if (history[history.length - 1] !== value) {
        history.push(value);
        if (history.length > 50) history.shift();
    }
    post('send', { message: value });
}

input.addEventListener('input', () => {
    tabState = null;
    resetHistoryBrowsing();
    // 同一帧内的多次 input（粘贴长文、输入法连续上屏）合并成一次渲染，
    // 否则一次粘贴会连做十几轮 innerHTML 重建 + 强制回流
    if (inputRaf) return;
    inputRaf = requestAnimationFrame(() => {
        inputRaf = 0;
        updateHint();
        updateHintVisibility();     // 有字就藏提示，删空再露出来
        autoGrow();                 // 多行自动增高
    });
});
let inputRaf = 0;

input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    // 历史翻页/补全会直接改 input.value（不触发 input 事件），
    // 这里排队同步一次，避免"有文字了提示还在"
    setTimeout(updateHintVisibility, 0);
    const inSuggestMode = historyIdx === null
        && getMatches().length > 0
        && input.value.toLowerCase().startsWith('/');

    if (e.key === 'Tab') {
        e.preventDefault();
        if (inSuggestMode || (tabState && tabState.matches.length)) {
            navigateSuggestions(1);
        }
    } else if (e.key === 'PageDown') {
        e.preventDefault();
        if (inSuggestMode) changeHintPage(1);
        else log.scrollTop += log.clientHeight * 0.8;
    } else if (e.key === 'PageUp') {
        e.preventDefault();
        if (inSuggestMode) changeHintPage(-1);
        else log.scrollTop -= log.clientHeight * 0.8;
    } else if (e.key === 'ArrowUp') {
        if (inSuggestMode) {
            e.preventDefault();
            navigateSuggestions(-1);
        } else if (caretOnFirstLine()) {
            // 光标在首行：翻历史（多行输入的通用约定）
            e.preventDefault();
            navigateHistory('up');
        }
        // 光标在中间行：不拦截，浏览器默认把光标移上一行
    } else if (e.key === 'ArrowDown') {
        if (inSuggestMode) {
            e.preventDefault();
            navigateSuggestions(1);
        } else if (caretOnLastLine()) {
            e.preventDefault();
            navigateHistory('down');
        }
        // 光标在中间行：不拦截，浏览器默认把光标移下一行
    } else if (e.key === 'Enter') {
        if (e.shiftKey) {
            // Shift+Enter：换行，走默认行为（textarea 插入 \n），随后自动增高
            e.stopPropagation();
            setTimeout(autoGrow, 0);
            return;
        }
        e.preventDefault();
        sendCurrent();
    }
});

// ESC 关闭（双保险 + 150ms 节流，防止 keydown/keyup 重复触发）
let lastCloseReq = 0;
function requestClose() {
    // 有未发送的图片时，ESC 先撤销图片，再按一次才关聊天框
    if (pendingImages.length) {
        clearPendingImages();
        refocusInput(0);
        return;
    }
    const now = Date.now();
    if (now - lastCloseReq < 150) return;
    lastCloseReq = now;
    toggleEmojiPanel(false);
    closeLightbox();
    releaseInputFocus();        // 先让输入框失焦，再让客户端释放 NUI 焦点
    post('close');
}

// 快速路径：ESC keydown 立即关闭（捕获阶段，按下瞬间就响应）
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        if (lightbox.classList.contains('show')) {
            closeLightbox();          // 灯箱开着：先关灯箱
            return;
        }
        requestClose();
    }
}, true);

// 兜底路径：中文输入法会消费 ESC 的 keydown，只能收到 keyup
input.addEventListener('keyup', (e) => {
    if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
    }
    updateHintVisibility();   // 输入法上屏后 value 才变，这里补一次
});

// 关闭前先主动让输入框失焦：CEF 在输入框仍持有焦点（尤其是输入法组合中）时，
// 会吞掉第一次 SetNuiFocus(false, false) 的释放请求 —— 这就是"要按两下 ESC"的根因。
function releaseInputFocus() {
    try {
        input.blur();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        const sel = window.getSelection && window.getSelection();
        if (sel) sel.removeAllRanges();
    } catch (_) {}
}

/* ---------- 焦点恢复（Alt+Tab 切后台再切回来无法输入的根因） ----------
   FiveM/CEF 在窗口失焦后会丢掉 DOM 焦点，甚至让 NUI 焦点失效：
   1) 窗口重新获得焦点 / 页面可见性恢复 → 把焦点抢回输入框
   2) 聊天框仍是打开状态但焦点在 body 上时，任何按键先拉回输入框
*/
function refocusInput(delay) {
    if (!isOpen) return;
    setTimeout(() => {
        if (!isOpen) return;
        try {
            input.focus({ preventScroll: true });
            const len = input.value.length;
            input.setSelectionRange(len, len);
        } catch (_) {}
    }, delay || 0);
}

window.addEventListener('focus', () => refocusInput(60));
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refocusInput(120);
});

document.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (document.activeElement === input) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    // 可打印字符或退格：把焦点夺回输入框，让本次按键生效
    if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter') {
        refocusInput(0);
    }
}, true);

/* ---------- 定时渐隐：只在关闭后需要，用一次性 timeout，不做常驻轮询 ---------- */
let fadeTimer = null;

function scheduleFade() {
    if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
    if (displayMode === 'always') return;   // 常显：永不自动隐藏
    if (isOpen || !log.children.length) return;

    const wait = Math.max(0, msgTime * 1000 - (Date.now() - lastActivity));
    fadeTimer = setTimeout(() => {
        fadeTimer = null;
        if (isOpen) return;
        log.classList.add('faded');
        // 淡出过渡（0.8s）结束后整块停渲染，来新消息时再恢复
        setTimeout(() => {
            if (!isOpen) {
                savedScrollTop = log.scrollTop;   // 记住阅读位置，下次打开还原
                log.classList.add('is-hidden');
            }
        }, 820);
    }, wait);
}

// 启动时套用已保存的显示模式（常显的用户不该看到消息淡出）
setTimeout(applyDisplayMode, 0);

/* ---------- 关闭后整块 display:none，CEF 完全停止渲染 ---------- */
let closeHider = null;

function scheduleHideWhenClosed() {
    if (closeHider) { clearTimeout(closeHider); closeHider = null; }
    // 等收起动画跑完再彻底隐藏，避免"啪一下消失"
    closeHider = setTimeout(() => {
        closeHider = null;
        if (!isOpen) document.body.classList.add('chat-closed');
    }, 420);
}

window.addEventListener('message', (e) => {
    const data = e.data || {};
    if (data.type === 'open') {
        if (data.messageTime) msgTime = data.messageTime;
        if (data.maxVisible) maxVisible = data.maxVisible;
        if (data.showTime !== undefined) showTime = !!data.showTime;
        // 多行输入上限
        if (data.multilineRows) multilineRows = Math.max(1, parseInt(data.multilineRows, 10) || 5);
        // 消息类型自动配色：config.lua 的 KindColors 下发覆盖默认表（非法值忽略）
        if (data.kindColors && typeof data.kindColors === 'object') {
            for (const k in data.kindColors) {
                kindColors[k.toLowerCase()] = safeColor(data.kindColors[k], kindColors[k.toLowerCase()] || '#ffffff');
            }
        }
        if (Array.isArray(data.commands) && data.commands.length) {
            data.commands.forEach((c, i) => suggestions.set(c.toLowerCase(), {
                name: c,
                help: (data.commandDescs || [])[i] || '',
                params: null,
            }));
        }
        // 图片压缩档位由客户端 config.lua 下发，前端不写死
        if (data.image) {
            imgEnabled = data.image.enabled !== false;
            if (data.image.preview) Object.assign(imgTier.preview, data.image.preview);
            if (data.image.full) Object.assign(imgTier.full, data.image.full);
        }
        // 循环使用提示（文案与间隔也由 config.lua 下发）
        if (data.hintEnabled === false) {
            hints = [];
        } else if (Array.isArray(data.hints) && data.hints.length) {
            hints = data.hints;
        }
        if (data.hintInterval) hintInterval = data.hintInterval;

        // 首次打开时套用 config 里的默认显示模式（之后以玩家自己的选择为准）
        if (data.displayMode && !displayModeInitialized) {
            displayModeInitialized = true;
            let stored = null;
            try { stored = window.localStorage.getItem('t3chatDisplayMode'); } catch (_) {}
            if (!stored) {
                displayMode = (data.displayMode === 'always') ? 'always' : 'auto';
                try { window.localStorage.setItem('t3chatDisplayMode', displayMode); } catch (_) {}
            }
            applyDisplayMode();
        }

        clearPendingImages();
        toggleEmojiPanel(false);
        if (closeHider) { clearTimeout(closeHider); closeHider = null; }
        document.body.classList.remove('chat-closed');
        document.body.classList.add('chat-open');
        isOpen = true;
        log.classList.remove('faded');
        // 打开时也要恢复被隐藏的消息列表（否则消息区是空的 display:none）
        if (log.classList.contains('is-hidden')) log.classList.remove('is-hidden');
        // 上翻状态：还原之前的阅读位置，绝不把玩家拉回底部
        if (userScrolledUp && savedScrollTop > 0) {
            log.scrollTop = savedScrollTop;
        } else {
            log.scrollTop = log.scrollHeight;
        }
        updateUnreadBadge();
        autoGrow();
        updateHint(true);
        restartHintRotation();
        setTimeout(() => input.focus(), 60);
    } else if (data.type === 'displayMode') {
        // 输入框打开时不切换（避免玩家在打字时误触）
        if (!isOpen) toggleDisplayMode();
    } else if (data.type === 'close') {
        document.body.classList.remove('chat-open');
        isOpen = false;
        // 关闭时收起浮标（消息区即将淡出，浮标不该单独留在屏幕上）；打开时按实际位置重新评估
        newMsgBadge.classList.remove('show');
        badgeState = 'hide';
        lastActivity = Date.now();  // 关闭时重新计时，保证完整停留时间
        input.value = '';
        autoGrow();
        tabState = null;
        resetHistoryBrowsing();
        clearPendingImages();
        toggleEmojiPanel(false);
        closeLightbox();
        setSuggestVisible(false);
        stopHintRotation();
        releaseInputFocus();
        scheduleFade();
        scheduleHideWhenClosed();
    } else if (data.type === 'refocus') {
        // 客户端检测到 NUI 焦点被动丢失后重设焦点，这里把光标放回输入框
        refocusInput(30);
    } else if (data.type === 'imageFull') {
        // 点击后按需拉回来的原图：缓存 + 若灯箱正开着这张就直接替换
        onFullImage(data.id, data.data);
    } else if (data.type === 'message') {
        addMessage(data.payload || {});
    } else if (data.type === 'addSuggestions') {
        (data.suggestions || []).forEach((s) => {
            if (s && s.name) {
                suggestions.set(String(s.name).toLowerCase(), {
                    name: String(s.name),
                    help: String(s.help || ''),
                    params: Array.isArray(s.params) ? s.params : null,
                });
            }
        });
        tabState = null;
        if (isOpen) updateHint(true);
    } else if (data.type === 'removeSuggestions') {
        (data.suggestions || []).forEach((s) => suggestions.delete(String(s).toLowerCase()));
        tabState = null;
        if (isOpen) updateHint(true);
    }
});

// NUI 加载完成：通知客户端拉取所有插件已注册的指令补全
post('loaded');

