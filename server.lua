--[[
    T3-Chat — 框架无关版
    ------------------------------------------------------------
    不依赖 es_extended，也不依赖 qbx_core / qb-core / ox_core。
    显示名优先取当前框架的角色名，取不到时回退玩家昵称。
    框架检测在运行时进行，资源启动顺序不影响使用。
    支持：Qbox(qbx_core) / QBCore(qb-core) / ESX(es_extended) / ox_core / 独立服
]]

Config = Config or {}

-- ============ 框架适配层 ============

local function isStarted(resource)
    return GetResourceState(resource) == 'started'
end

--- 安全调用其它资源的导出：资源不在或导出缺失时返回 nil，不抛错
local function callExport(resource, fn, ...)
    if not isStarted(resource) then return nil end
    local args = { ... }
    local ok, result = pcall(function()
        return exports[resource][fn](exports[resource], table.unpack(args))
    end)
    if ok then return result end
    return nil
end

local function trim(text)
    return (text:gsub('^%s+', ''):gsub('%s+$', ''))
end

local function getFramework()
    if isStarted('qbx_core') then return 'qbox' end
    if isStarted('qb-core') then return 'qbcore' end
    if isStarted('es_extended') then return 'esx' end
    if isStarted('ox_core') then return 'ox' end
    return 'standalone'
end

local function joinName(first, last)
    local name = trim(('%s %s'):format(first or '', last or ''))
    return name ~= '' and name or nil
end

--- 取角色名，取不到返回 nil
local function getCharacterName(src)
    local framework = getFramework()

    if framework == 'qbox' then
        local player = callExport('qbx_core', 'GetPlayer', src)
        local info = player and player.PlayerData and player.PlayerData.charinfo
        if info then return joinName(info.firstname, info.lastname) end

    elseif framework == 'qbcore' then
        local QBCore = callExport('qb-core', 'GetCoreObject')
        local player = QBCore and QBCore.Functions and QBCore.Functions.GetPlayer
            and QBCore.Functions.GetPlayer(src)
        local info = player and player.PlayerData and player.PlayerData.charinfo
        if info then return joinName(info.firstname, info.lastname) end

    elseif framework == 'esx' then
        local ESX = callExport('es_extended', 'getSharedObject')
        local xPlayer = ESX and ESX.GetPlayerFromId and ESX.GetPlayerFromId(src)
        if xPlayer and xPlayer.getName then
            local ok, name = pcall(xPlayer.getName, xPlayer)
            if ok and type(name) == 'string' and name:match('%S') then
                return trim(name)
            end
        end

    elseif framework == 'ox' then
        local player = callExport('ox_core', 'GetPlayer', src)
        if player and player.get then
            local ok, first, last = pcall(function()
                return player.get('firstName'), player.get('lastName')
            end)
            if ok then return joinName(first, last) end
        end
    end

    return nil
end

local function getPlayerName(src)
    return GetPlayerName(src) or ('ID ' .. src)
end

--- 显示名：角色名优先，取不到用玩家昵称
local function getDisplayName(src)
    return getCharacterName(src) or getPlayerName(src)
end

-- ============ 消息分发 ============

local function formatDistance(d)
    if d < 10 then return string.format('%.1fm', d) end
    return string.format('%dm', math.floor(d + 0.5))
end

local function isOnline(src)
    return src and src > 0 and GetPlayerName(src) ~= nil
end

--- 下发给单个玩家
local function sendTo(target, kind, src, text, extra)
    TriggerClientEvent('t3chat:message', target, {
        kind = kind,              -- say | shout | civ | me | do | gooc | raw
        name = getDisplayName(src),
        id   = src,
        text = text,
        extra = extra,
    })
end

--- 附近广播（普通说话 / 大喊 / Civ / Me / Do 共用，距离可不同）
local function broadcastNearby(src, text, kind, distance)
    local ped = GetPlayerPed(src)
    if ped == 0 then return end
    local coords = GetEntityCoords(ped)
    for _, target in ipairs(GetPlayers()) do
        local tid = tonumber(target)
        local targetPed = GetPlayerPed(tid)
        if targetPed ~= 0 then
            local dist = #(coords - GetEntityCoords(targetPed))
            if dist <= distance then
                TriggerClientEvent('t3chat:message', tid, {
                    kind = kind or 'say',
                    name = getDisplayName(src),
                    id   = src,
                    dist = formatDistance(dist),
                    text = text,
                })
            end
        end
    end
end

local function broadcastAll(kind, src, text, extra)
    for _, target in ipairs(GetPlayers()) do
        sendTo(tonumber(target), kind, src, text, extra)
    end
end

-- ============ 限流 ============

local lastMessageTime = {}

local function isRateLimited(src)
    if not Config.AntiSpamInterval or Config.AntiSpamInterval <= 0 then return false end
    local now = GetGameTimer()
    if lastMessageTime[src] and now - lastMessageTime[src] < Config.AntiSpamInterval then
        return true
    end
    lastMessageTime[src] = now
    return false
end

AddEventHandler('playerDropped', function()
    lastMessageTime[source] = nil
end)

-- ============ 各频道处理 ============

-- ===== 字符数限制（中文/英文/标点均算 1 个字符，UTF-8 安全截断）=====
Config.MaxTextChars = Config.MaxTextChars or 320

--- 按 UTF-8 字符数截断（Lua 的 string.sub 按字节切，会把中文剪出乱码）
local function utf8Cut(s, maxChars)
    if utf8 and utf8.len and utf8.offset then
        local len = utf8.len(s)
        if len and len > maxChars then
            local offset = utf8.offset(s, maxChars + 1)
            if offset then return s:sub(1, offset - 1) end
        end
        return s
    end
    -- 无 utf8 库的极端兜底：按字节粗剪（不会截半字符的字节序列太多，可接受）
    return s:sub(1, maxChars * 4)
end

local function sanitize(text)
    if type(text) ~= 'string' then return nil end
    text = trim(text)
    text = utf8Cut(text, Config.MaxTextChars)
    if text == '' then return nil end
    return text
end

local function handleSay(source, text)
    if not isOnline(source) or isRateLimited(source) then return end
    text = sanitize(text)
    if text then broadcastNearby(source, text, 'say', Config.SayDistance) end
end

local function handleShout(source, text)
    if not isOnline(source) or isRateLimited(source) then return end
    text = sanitize(text)
    if text then broadcastNearby(source, text, 'shout', Config.ShoutDistance) end
end

local function handleCiv(source, text)
    if not isOnline(source) or isRateLimited(source) then return end
    text = sanitize(text)
    if text then broadcastNearby(source, text, 'civ', Config.SayDistance) end
end

local function handleMe(source, text)
    if not isOnline(source) or isRateLimited(source) then return end
    text = sanitize(text)
    if text then broadcastNearby(source, text, 'me', Config.SayDistance) end
end

local function handleDo(source, text)
    if not isOnline(source) or isRateLimited(source) then return end
    text = sanitize(text)
    if text then broadcastNearby(source, text, 'do', Config.SayDistance) end
end

local function handleGooc(source, text)
    if not isOnline(source) or isRateLimited(source) then return end
    text = sanitize(text)
    if text then broadcastAll('gooc', source, text) end
end

-- 电台频道：全服可见，消息带 [Radio] 前缀
local function handleRadio(source, text)
    if not isOnline(source) or isRateLimited(source) then return end
    text = sanitize(text)
    if text then broadcastAll('radio', source, text) end
end

-- ============ 图片消息 ============
-- 双分辨率：
--   · 缩略图（thumb）随消息广播给附近玩家，便宜、够看清内容
--   · 原图（full）只上传到服务端缓存，谁点开谁单独拉取（按需，不占广播带宽）
-- 不走 NUI 文件服务器：FiveM 只服务 fxmanifest 启动时声明过的文件，
-- 运行时写入的图片无法通过 https://cfx-nui-<res>/ 访问，dataURL 内联最稳。

local lastImageTime = {}
local lastFullTime  = {}

local function broadcastImage(src, kind, imgs, text, distance)
    -- imgs = { { id = ..., thumb = ... }, ... }（≤3 张）
    if distance then
        local ped = GetPlayerPed(src)
        if ped == 0 then return end
        local coords = GetEntityCoords(ped)
        for _, target in ipairs(GetPlayers()) do
            local tid = tonumber(target)
            local targetPed = GetPlayerPed(tid)
            if targetPed ~= 0 then
                local dist = #(coords - GetEntityCoords(targetPed))
                if dist <= distance then
                    TriggerClientEvent('t3chat:message', tid, {
                        kind   = kind,
                        name   = getDisplayName(src),
                        id     = src,
                        dist   = formatDistance(dist),
                        text   = text,
                        imgs   = imgs,     -- 缩略图数组（每张含 id，用于按需拉原图）
                    })
                end
            end
        end
    else
        for _, target in ipairs(GetPlayers()) do
            TriggerClientEvent('t3chat:message', tonumber(target), {
                kind   = kind,
                name   = getDisplayName(src),
                id     = src,
                text   = text,
                imgs   = imgs,
            })
        end
    end
end

-- ===== 原图缓存（内存环形表，按时限 + 条数双清理）=====
local imageCache = {}   -- imgId → { data = string, at = timer }
local imageOrder = {}   -- 先进先出顺序

local function pruneImageCache()
    local cacheMs = (Config.Image and Config.Image.CacheMs) or 180000
    local maxCount = (Config.Image and Config.Image.CacheCount) or 12
    local now = GetGameTimer()

    while #imageOrder > 0 do
        local oldest = imageOrder[1]
        local entry = imageCache[oldest]
        if not entry or (now - entry.at) > cacheMs or #imageOrder > maxCount then
            table.remove(imageOrder, 1)
            imageCache[oldest] = nil
        else
            break
        end
    end
end

-- 纯内存缓存，玩家发图时写入；资源重启即清空（缩略图仍在聊天记录里）
--
-- ⚠ 网络事件有大小上限，单条塞几百 KB 会直接崩：
--   "Reliable network event size overflow: t3chat:imageHi"
-- 所以原图改成「分片上传」：客户端按 ChunkBytes 切片，服务端按 seq 顺序拼回。
local uploads = {}   -- src -> { id, total, parts, bytes }

local function finishUpload(src, buf)
    uploads[src] = nil
    local full = table.concat(buf.parts)
    if not full:match('^data:image/') then return end
    if #full > ((Config.Image.Full and Config.Image.Full.maxChars) or 700000) then return end

    pruneImageCache()
    if not imageCache[buf.id] then imageOrder[#imageOrder + 1] = buf.id end
    imageCache[buf.id] = { data = full, at = GetGameTimer() }
    pruneImageCache()
end

RegisterNetEvent('t3chat:imgUp', function(imgId, seq, total, part)
    local src = source
    if not isOnline(src) then return end
    local cfg = Config.Image
    if not cfg or not cfg.Enabled then return end

    if type(imgId) ~= 'string' or #imgId > 24 or not imgId:match('^[%w]+$') then return end
    if type(seq) ~= 'number' or type(total) ~= 'number' or type(part) ~= 'string' then return end

    seq, total = math.floor(seq), math.floor(total)
    if total < 1 or total > 64 or seq < 1 or seq > total then return end
    if #part > (cfg.ChunkBytes or 65536) + 64 then return end

    local buf = uploads[src]
    if not buf or buf.id ~= imgId or buf.total ~= total then
        buf = { id = imgId, total = total, parts = {}, bytes = 0 }
        uploads[src] = buf
    end

    if buf.parts[seq] then return end
    buf.parts[seq] = part
    buf.bytes = buf.bytes + #part

    -- 防超量：总量超过阈值就当异常丢弃
    if buf.bytes > ((cfg.Full and cfg.Full.maxChars) or 700000) + 2048 then
        uploads[src] = nil
        return
    end

    if seq == total then finishUpload(src, buf) end
end)

-- 点开图片：把原图切片发给请求者（同样不能一条塞完）
local function sendImageParts(target, imgId, data)
    local chunk = (Config.Image and Config.Image.ChunkBytes) or 65536
    local total = math.max(1, math.ceil(#data / chunk))
    for i = 1, total do
        TriggerClientEvent('t3chat:imgDown', target, imgId, i, total,
            data:sub((i - 1) * chunk + 1, i * chunk))
    end
end

RegisterNetEvent('t3chat:imageFull', function(imgId)
    local src = source
    if not isOnline(src) then return end
    if type(imgId) ~= 'string' or #imgId > 24 or not imgId:match('^[%w]+$') then return end

    local now = GetGameTimer()
    if lastFullTime[src] and now - lastFullTime[src] < ((Config.Image and Config.Image.FullCooldown) or 400) then
        return
    end
    lastFullTime[src] = now

    pruneImageCache()
    local entry = imageCache[imgId]
    if not entry then return end -- 过期或没上传成功：前端保留缩略图

    sendImageParts(src, imgId, entry.data)
end)

RegisterNetEvent('t3chat:image', function(imgs, caption)
    local src = source
    if not isOnline(src) then return end
    local cfg = Config.Image
    if not cfg or not cfg.Enabled then return end
    if type(imgs) ~= 'table' then return end

    -- 一条消息最多 3 张，逐张校验（服务端二次校验，防客户端伪造）
    local maxCount = cfg.MaxPerMessage or 3
    local clean = {}
    for i = 1, math.min(#imgs, maxCount) do
        local im = imgs[i]
        if type(im) == 'table' then
            local thumb = im.thumb
            local imgId = tostring(im.id or '')
            if type(thumb) == 'string' and thumb:match('^data:image/')
                and #thumb <= ((cfg.Preview and cfg.Preview.maxChars) or 100000)
                and #imgId <= 24 and imgId:match('^[%w]+$') then
                clean[#clean + 1] = { id = imgId, thumb = thumb }
            end
        end
    end
    if #clean == 0 then return end

    local now = GetGameTimer()
    if lastImageTime[src] and now - lastImageTime[src] < (cfg.Cooldown or 1200) then return end
    lastImageTime[src] = now

    caption = sanitize(caption) or ''

    -- 正文以 /gooc 开头 = 全服发图
    local ooc = cfg.AllowOoc and (caption:lower():match('^/gooc%s') or caption:lower() == '/gooc')
    if ooc then
        caption = caption:sub(6):gsub('^%s+', '')
        broadcastImage(src, 'oocimg', clean, caption, nil)
    else
        broadcastImage(src, 'image', clean, caption, cfg.Distance or Config.SayDistance)
    end
end)

AddEventHandler('playerDropped', function()
    lastImageTime[source] = nil
    lastFullTime[source] = nil
    uploads[source] = nil
end)

RegisterCommand(Config.Command.Say, function(source, args)
    if source == 0 then return end
    handleShout(source, table.concat(args, ' '))
end, false)

RegisterCommand(Config.Command.Civ, function(source, args)
    if source == 0 then return end
    handleCiv(source, table.concat(args, ' '))
end, false)

RegisterCommand(Config.Command.Me, function(source, args)
    if source == 0 then return end
    handleMe(source, table.concat(args, ' '))
end, false)

RegisterCommand(Config.Command.Do, function(source, args)
    if source == 0 then return end
    handleDo(source, table.concat(args, ' '))
end, false)

RegisterCommand(Config.Command.GOOC, function(source, args)
    if source == 0 then return end
    handleGooc(source, table.concat(args, ' '))
end, false)

RegisterNetEvent('t3chat:say', function(text) handleSay(source, text) end)
RegisterNetEvent('t3chat:shout', function(text) handleShout(source, text) end)
RegisterNetEvent('t3chat:civ', function(text) handleCiv(source, text) end)
RegisterNetEvent('t3chat:me', function(text) handleMe(source, text) end)
RegisterNetEvent('t3chat:do', function(text) handleDo(source, text) end)
RegisterNetEvent('t3chat:gooc', function(text) handleGooc(source, text) end)
RegisterNetEvent('t3chat:radio', function(text) handleRadio(source, text) end)

-- ============ 进出服提示 ============

local function broadcastSystem(text, kind)
    if not text or text == '' then return end
    for _, target in ipairs(GetPlayers()) do
        TriggerClientEvent('t3chat:message', tonumber(target), {
            kind = kind or 'join',
            text = text,
        })
    end
end

CreateThread(function()
    if not Config.JoinLeave or not Config.JoinLeave.Enabled then return end

    AddEventHandler('playerJoining', function(playerId)
        local src = tonumber(playerId) or source
        if not src then return end
        -- 稍等一下，让框架完成角色初始化，名字才准确
        Wait(1500)
        local name = getDisplayName(src)
        if name then
            broadcastSystem(Config.JoinLeave.JoinFormat:format(name), 'join')
        end
    end)

    AddEventHandler('playerDropped', function(reason)
        if not source or source == 0 then return end
        local name = getDisplayName(source)
        if not name then return end
        local text
        if reason and reason ~= '' then
            text = Config.JoinLeave.LeaveReasonFormat:format(name, reason)
        else
            text = Config.JoinLeave.LeaveFormat:format(name)
        end
        broadcastSystem(text, 'leave')
    end)
end)

-- ============ 兼容通道 ============
-- 接管其它插件常用的聊天事件，避免消息丢失

--- 其它资源在服务端触发 chatMessage（老式回显）
AddEventHandler('chatMessage', function(author, color, text)
    if type(text) ~= 'string' or text == '' then return end
    TriggerClientEvent('chatMessage', -1, author, color, text)
end)

--- 服务端注册的指令建议，转发给所有客户端
AddEventHandler('chat:addSuggestion', function(a, b, c)
    TriggerClientEvent('chat:addSuggestion', -1, a, b, c)
end)

AddEventHandler('chat:addSuggestions', function(list)
    TriggerClientEvent('chat:addSuggestions', -1, list)
end)

AddEventHandler('chat:removeSuggestion', function(a)
    TriggerClientEvent('chat:removeSuggestion', -1, a)
end)

-- ============ 指令补全同步 ============

RegisterServerEvent('t3chat:init')

local builtinCommands = {}
for _, cmd in pairs(Config.Command) do builtinCommands[cmd] = true end

local function refreshServerCommands(player)
    if not GetRegisteredCommands then return end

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
        if name and not builtinCommands[name] and not blocked(name)
            and IsPlayerAceAllowed(player, ('command.%s'):format(name)) then
            suggestions[#suggestions + 1] = { name = '/' .. name, help = '' }
        end
    end

    local maxSuggestions = Config.MaxSuggestions or 0
    if maxSuggestions > 0 and #suggestions > maxSuggestions then
        for i = #suggestions, maxSuggestions + 1, -1 do
            suggestions[i] = nil
        end
    end

    if #suggestions > 0 then
        TriggerClientEvent('chat:addSuggestions', player, suggestions)
    end
end

AddEventHandler('t3chat:init', function()
    refreshServerCommands(source)
end)

AddEventHandler('onServerResourceStart', function()
    Wait(500)
    for _, player in ipairs(GetPlayers()) do
        refreshServerCommands(player)
    end
end)

-- 未注册指令回退：玩家输入任何资源都没注册的 /指令 时，按普通发言显示
RegisterServerEvent('__cfx_internal:commandFallback')
AddEventHandler('__cfx_internal:commandFallback', function(command)
    if source > 0 and type(command) == 'string' and command ~= '' then
        handleSay(source, '/' .. command)
    end
end)

-- 延迟打印框架，避免在 qbx_core 之前启动时误报 standalone
CreateThread(function()
    Wait(6000)
    print(('[T3-Chat] 已就绪，当前框架: %s'):format(getFramework()))
end)
