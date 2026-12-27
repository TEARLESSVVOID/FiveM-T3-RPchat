local isOpen = false
local lastFocusFix = 0
local stateEpoch = 0      -- 每次开关聊天框 +1；焦点守护用纪元判断，避免关框瞬间被重新聚焦
local closedAt = 0

--- 打开聊天框（NUI 播放显示动画）
local function openChat()
    if isOpen then return end
    isOpen = true
    stateEpoch = stateEpoch + 1
    closedAt = 0
    SetNuiFocus(true, true)
    SetNuiFocusKeepInput(false)  -- 打字时不要把输入透给游戏
    SendNUIMessage({
        type = 'open',
        messageTime = Config.MessageTime,
        maxVisible = Config.MaxVisibleMessages,
        showTime = Config.ShowTimestamps,
        commands = {
            '/' .. Config.Command.Say,
            '/' .. Config.Command.Civ,
            '/' .. Config.Command.Me,
            '/' .. Config.Command.Do,
            '/' .. Config.Command.GOOC,
            '/' .. Config.Command.Radio,
        },
        commandDescs = {
            Config.CommandDesc.Say,
            Config.CommandDesc.Civ,
            Config.CommandDesc.Me,
            Config.CommandDesc.Do,
            Config.CommandDesc.GOOC,
            Config.CommandDesc.Radio,
        },
        -- 图片压缩档位下发（缩略图 / 原图），前端不写死
        image = Config.Image and {
            enabled = Config.Image.Enabled ~= false,
            preview = Config.Image.Preview,
            full    = Config.Image.Full,
        } or nil,
        -- 消息显示模式（常显 / 仅消息）
        displayMode = Config.DisplayModeDefault or 'auto',
        -- 消息类型自动配色（正文按 kind 着色，前端有默认值，这里下发 config 覆盖）
        kindColors = Config.KindColors or nil,
        -- 多行输入上限（Shift+Enter 换行，超过该行数内部滚动）
        multilineRows = Config.MultilineRows or 5,
        -- 空输入框的循环使用提示
        hints = Config.Hint and Config.Hint.Tips or nil,
        hintInterval = Config.Hint and Config.Hint.Interval or nil,
        hintEnabled = not (Config.Hint and Config.Hint.Enabled == false),
    })
end

--- 释放 NUI 焦点：CEF 在输入框仍持有焦点（尤其输入法组合状态）时会吞掉第一次
--- SetNuiFocus(false, false)，表现就是"关了聊天框但鼠标还被抓着"。
--- 这里连做 4 轮（0/80/200/400ms），只要期间没重新打开就一直补。
local RELEASE_STEPS = { 0, 80, 200, 400 }
local function releaseNuiFocus(epoch)
    for i = 1, #RELEASE_STEPS do
        local delay = RELEASE_STEPS[i]
        if delay == 0 then
            SetNuiFocus(false, false)
            SetNuiFocusKeepInput(false)
        elseif type(SetTimeout) == 'function' then
            SetTimeout(delay, function()
                -- 只在这期间没重新打开、且纪元没变时补
                if not isOpen and stateEpoch == epoch then
                    SetNuiFocus(false, false)
                    SetNuiFocusKeepInput(false)
                end
            end)
        end
    end
end

local function closeChat()
    if not isOpen then return end
    isOpen = false
    stateEpoch = stateEpoch + 1
    closedAt = GetGameTimer()
    -- 先通知 NUI 收起并让输入框失焦，再释放焦点（顺序反了 CEF 更容易吞掉释放）
    SendNUIMessage({ type = 'close' })
    releaseNuiFocus(stateEpoch)
end

-- T 键打开（可在 GTA 设置-按键绑定 中修改）
RegisterCommand('t3chat:open', function()
    openChat()
end, false)
RegisterKeyMapping('t3chat:open', '打开聊天框', 'keyboard', Config.Keybind)

-- L 键切换消息显示模式（常显 / 仅消息后隐藏）
RegisterCommand('t3chat:displaymode', function()
    SendNUIMessage({ type = 'displayMode' })
end, false)
RegisterKeyMapping('t3chat:displaymode', 'T3-Chat · 消息显示模式（常显/仅消息）', 'keyboard', Config.DisplayModeKey or 'L')

RegisterNUICallback('close', function(_, cb)
    closeChat()
    cb('ok')
end)

RegisterNUICallback('send', function(data, cb)
    local msg = tostring(data.message or '')
    if msg ~= '' then
        if msg:sub(1, 1) == '/' then
            local lower = msg:lower()
            local say, civ, me, do_, gooc, radio = Config.Command.Say, Config.Command.Civ, Config.Command.Me, Config.Command.Do, Config.Command.GOOC, Config.Command.Radio
            if lower:match('^/' .. say .. '%s') or lower == '/' .. say then
                TriggerServerEvent('t3chat:shout', msg:sub(#say + 3))
            elseif lower:match('^/' .. civ .. '%s') or lower == '/' .. civ then
                TriggerServerEvent('t3chat:civ', msg:sub(#civ + 3))
            elseif lower:match('^/' .. me .. '%s') or lower == '/' .. me then
                TriggerServerEvent('t3chat:me', msg:sub(#me + 3))
            elseif lower:match('^/' .. do_ .. '%s') or lower == '/' .. do_ then
                TriggerServerEvent('t3chat:do', msg:sub(#do_ + 3))
            elseif lower:match('^/' .. gooc .. '%s') or lower == '/' .. gooc then
                TriggerServerEvent('t3chat:gooc', msg:sub(#gooc + 3))
            elseif lower:match('^/' .. radio .. '%s') or lower == '/' .. radio then
                TriggerServerEvent('t3chat:radio', msg:sub(#radio + 3))
            else
                -- 其它资源的客户端命令
                ExecuteCommand(msg:sub(2))
            end
        else
            -- 长度已由前端 maxlength=320 限制（字符数，中英文标点均算 1 个），
            -- 这里不做字节截断以免剪坏 UTF-8，最终由服务端按字符数把关
            TriggerServerEvent('t3chat:say', msg)
        end
    end
    closeChat()
    cb('ok')
end)

RegisterNetEvent('t3chat:message', function(payload)
    SendNUIMessage({ type = 'message', payload = payload })
end)

-- ===== 图片消息 =====
-- NUI 端出两档：thumb（消息里直接显示）+ full（点开放大时才拉取）。
-- 这里只做协议校验与转发：缩略图广播给附近玩家，原图只上传到服务端缓存。
local lastImageAt = 0
local lastFullReq = 0

RegisterNUICallback('image', function(data, cb)
    cb('ok')
    local cfg = Config.Image
    if not cfg or not cfg.Enabled then return end

    local thumbs = data and data.thumbs
    local ids = data and data.ids
    if type(thumbs) ~= 'table' or type(ids) ~= 'table' then return end

    -- 一条消息最多 3 张：逐张校验（前缀 / 大小 / id 合法性），不合格的丢弃
    local maxCount = cfg.MaxPerMessage or 3
    local imgs = {}
    for i = 1, math.min(#thumbs, maxCount) do
        local thumb = thumbs[i]
        local imgId = tostring(ids[i] or '')
        if type(thumb) == 'string' and thumb:match('^data:image/')
            and #thumb <= ((cfg.Preview and cfg.Preview.maxChars) or 100000)
            and #imgId <= 24 and imgId:match('^[%w]+$') then
            imgs[#imgs + 1] = { id = imgId, thumb = thumb }
        end
    end
    if #imgs == 0 then return end

    local now = GetGameTimer()
    if now - lastImageAt < (cfg.Cooldown or 1200) then return end
    lastImageAt = now

    local text = type(data.text) == 'string' and data.text or ''

    TriggerServerEvent('t3chat:image', imgs, text)

    -- 原图逐张顺序分片上传（不能塞进一条网络事件，会 Reliable network event size overflow）
    local fulls = data.fulls
    if type(fulls) == 'table' then
        local chunk = cfg.ChunkBytes or 65536
        CreateThread(function()
            for i = 1, #imgs do
                local full = fulls[i]
                if type(full) == 'string' and full:match('^data:image/')
                    and #full <= ((cfg.Full and cfg.Full.maxChars) or 700000) then
                    local total = math.max(1, math.ceil(#full / chunk))
                    for p = 1, total do
                        TriggerServerEvent('t3chat:imgUp', imgs[i].id, p, total,
                            full:sub((p - 1) * chunk + 1, p * chunk))
                        if p % 6 == 0 and p < total then Wait(0) end
                    end
                end
            end
        end)
    end

    closeChat()
end)

-- 点开图片 → 向服务端要原图
RegisterNUICallback('imageFull', function(data, cb)
    cb('ok')
    local cfg = Config.Image
    if not cfg or not cfg.Enabled then return end
    local imgId = tostring(data and data.id or '')
    if not imgId:match('^[%w]+$') then return end

    local now = GetGameTimer()
    if now - lastFullReq < (cfg.FullCooldown or 400) then return end
    lastFullReq = now

    TriggerServerEvent('t3chat:imageFull', imgId)
end)

-- 接收原图分片 → 拼回完整 dataURL → 交给 NUI 显示
local downBuf = {}
RegisterNetEvent('t3chat:imgDown', function(imgId, seq, total, part)
    if type(imgId) ~= 'string' or type(seq) ~= 'number'
        or type(total) ~= 'number' or type(part) ~= 'string' then
        return
    end

    local buf = downBuf[imgId]
    if not buf or buf.total ~= total then
        buf = { total = total, parts = {}, got = 0 }
        downBuf[imgId] = buf
    end

    if buf.parts[seq] then return end
    buf.parts[seq] = part
    buf.got = buf.got + 1

    if buf.got >= buf.total then
        downBuf[imgId] = nil
        local full = table.concat(buf.parts)
        if full:match('^data:image/') then
            SendNUIMessage({ type = 'imageFull', id = imgId, data = full })
        end
    end
end)

-- ===== NUI 焦点守护 =====
-- Alt+Tab 切后台再切回：FiveM 会悄悄丢掉 NUI 焦点（画面还停在聊天框，
-- 但按键全进游戏，输入框收不到字符）。这里检测到焦点丢失就重新聚焦，
-- 并让 NUI 把 DOM 焦点也放回输入框。
CreateThread(function()
    while true do
        if not isOpen then
            Wait(200)
            -- 关框后的 1 秒里顺手兜一下：万一有别的资源又把焦点抢回去，
            -- 玩家就会"聊天框关了但鼠标还被抓住"，这里强制释放
            if closedAt > 0 and GetGameTimer() - closedAt < 1000 and IsNuiFocused() then
                SetNuiFocus(false, false)
                SetNuiFocusKeepInput(false)
            end
        else
            local epoch = stateEpoch
            Wait(250)
            -- 纪元变了（已经关掉/重开）就放弃这一轮，绝不能在关框后再抢焦点
            if isOpen and epoch == stateEpoch and not IsNuiFocused() and not IsPauseMenuActive() then
                local now = GetGameTimer()
                if now - lastFocusFix > 300 then
                    lastFocusFix = now
                    SetNuiFocus(true, true)
                    SetNuiFocusKeepInput(false)
                    SendNUIMessage({ type = 'refocus' })
                end
            end
        end
    end
end)

-- 兼容其它资源通过 chat:addMessage 发送的消息
-- args 约定：args[1] 为作者名，args[2..] 为正文
RegisterNetEvent('chat:addMessage', function(msg)
    local name, text
    if type(msg) == 'table' and msg.args and #msg.args >= 2 then
        name = tostring(msg.args[1])
        text = table.concat(msg.args, ' ', 2)
    elseif type(msg) == 'table' and msg.args and #msg.args == 1 then
        text = tostring(msg.args[1])
    elseif type(msg) == 'string' then
        text = msg
    end
    if text and text ~= '' then
        text = text:gsub('%^%d', '')  -- 去除 FiveM 颜色代码（^1-^9）
        SendNUIMessage({
            type = 'message',
            payload = { kind = 'raw', name = name, text = text },
        })
    end
end)

-- 兼容经典 chatMessage 事件（其它插件指令反馈、系统提示的通用回显通道）
RegisterNetEvent('chatMessage', function(author, color, text)
    local msg = tostring(text or '')
    if msg == '' then return end
    msg = msg:gsub('%^%d', '')  -- 去除 FiveM 颜色代码（如进服提示的 ^2）
    local name = tostring(author or '')
    local colorCss
    if type(color) == 'table' and tonumber(color[1]) and tonumber(color[2]) and tonumber(color[3]) then
        colorCss = ('rgb(%d,%d,%d)'):format(math.floor(color[1]), math.floor(color[2]), math.floor(color[3]))
    end
    SendNUIMessage({
        type = 'message',
        payload = {
            kind  = 'raw',
            name  = name ~= '' and name or nil,
            text  = msg,
            color = colorCss,
        },
    })
end)

-- 兼容其它插件的指令补全建议（注册指令后自动出现在 / 提示列表）
-- 支持两种常见调用形式：
--   触发事件('chat:addSuggestion', '/指令', '说明', { { name='参数', help='说明' } })
--   触发事件('chat:addSuggestion', { name='/指令', help='说明', params={...} })
local function normalizeSuggestion(a, b, c)
    if type(a) == 'table' and a.name then
        return {
            name   = tostring(a.name),
            help   = tostring(a.help or ''),
            params = type(a.params) == 'table' and a.params or nil,
        }
    elseif type(a) == 'string' then
        return {
            name   = a,
            help   = tostring(b or ''),
            params = type(c) == 'table' and c or nil,
        }
    end
end

local function pushAddSuggestions(list)
    if #list > 0 then
        SendNUIMessage({ type = 'addSuggestions', suggestions = list })
    end
end

local function pushRemoveSuggestions(names)
    if #names > 0 then
        SendNUIMessage({ type = 'removeSuggestions', suggestions = names })
    end
end

-- 同时接住本地触发（TriggerEvent）与服务器触发（TriggerClientEvent）
RegisterNetEvent('chat:addSuggestion')
RegisterNetEvent('chat:addSuggestions')
RegisterNetEvent('chat:removeSuggestion')
RegisterNetEvent('chat:removeSuggestions')

AddEventHandler('chat:addSuggestion', function(a, b, c)
    local s = normalizeSuggestion(a, b, c)
    if s then pushAddSuggestions({ s }) end
end)

AddEventHandler('chat:addSuggestions', function(list)
    if type(list) ~= 'table' then return end
    local out = {}
    for _, s in ipairs(list) do
        local n = normalizeSuggestion(s)
        if n then out[#out + 1] = n end
    end
    pushAddSuggestions(out)
end)

AddEventHandler('chat:removeSuggestion', function(a)
    local name = type(a) == 'table' and a.name or a
    if type(name) == 'string' and name ~= '' then
        pushRemoveSuggestions({ name })
    end
end)

AddEventHandler('chat:removeSuggestions', function(list)
    if type(list) ~= 'table' then return end
    local out = {}
    for _, s in ipairs(list) do
        local name = type(s) == 'table' and s.name or s
        if type(name) == 'string' and name ~= '' then out[#out + 1] = name end
    end
    pushRemoveSuggestions(out)
end)

-- ===== 指令补全主动同步 =====
-- 被动监听 chat:addSuggestion 只能收到"本资源启动之后"的推送；这里改为主动枚举
-- GetRegisteredCommands()（含 ACE 权限过滤），保证任何插件 RegisterCommand 注册的
-- 指令都会出现在 / 补全列表里。
local function refreshClientCommands()
    if not GetRegisteredCommands then return end
    local builtinCommands = {}
    for _, cmd in pairs(Config.Command) do builtinCommands[cmd] = true end

    -- 黑名单：子串匹配，滤掉 vMenu / 内部调试 / 系统指令（这些占了补全列表的大半）
    local blacklist = Config.SuggestionBlacklist or {}
    local function blocked(name)
        local lower = name:lower()
        for _, pat in ipairs(blacklist) do
            if lower:find(pat, 1, true) then return true end
        end
        return false
    end

    local suggestions = {}
    for _, command in ipairs(GetRegisteredCommands()) do
        local name = command.name
        if name and name ~= 't3chat:open' and not builtinCommands[name] and not blocked(name)
            and IsAceAllowed(('command.%s'):format(name)) then
            suggestions[#suggestions + 1] = { name = '/' .. name, help = '' }
        end
    end

    -- 总量上限：超出直接丢弃（NUI 侧还有 7 条/页的硬性分页，双保险）
    local maxSuggestions = Config.MaxSuggestions or 0
    if maxSuggestions > 0 and #suggestions > maxSuggestions then
        for i = #suggestions, maxSuggestions + 1, -1 do
            suggestions[i] = nil
        end
    end

    if #suggestions > 0 then
        TriggerEvent('chat:addSuggestions', suggestions)
    end
end

-- NUI 页面加载完成后：请求服务器推送已注册指令 + 本地刷新一遍
RegisterNUICallback('loaded', function(_, cb)
    TriggerServerEvent('t3chat:init')
    refreshClientCommands()
    cb('ok')
end)

-- 任意客户端资源启动/停止后刷新补全列表（新注册的指令自动出现/消失）
AddEventHandler('onClientResourceStart', function()
    Wait(500)
    refreshClientCommands()
end)

AddEventHandler('onClientResourceStop', function()
    Wait(500)
    refreshClientCommands()
end)
