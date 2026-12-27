Config = {}

-- 命令（聊天框内输入）
Config.Command = {
    Say   = 'say',   -- /say 消息 → 大喊（更远距离可见，以角色名发送）
    Civ   = 'civ',   -- /civ 消息 → 平民聊天（附近可见）
    Me    = 'me',    -- /me 动作  → 表演动作（附近可见，斜体）
    Do    = 'do',    -- /do 描述  → 描述场景/环境（附近可见）
    GOOC  = 'gooc',  -- /gooc 消息 → 全服 OOC
    Radio = 'radio', -- /radio 消息 → 电台频道（全服可见，消息前缀 [Radio]）
}

-- 命令提示的说明文字（聊天框内输入 / 时显示在输入框下方，与命令一一对应）
Config.CommandDesc = {
    Say   = '大喊（远距离可见）',
    Civ   = '普通聊天（附近玩家可见）',
    Me    = '表演动作（附近玩家可见）',
    Do    = '描述场景（附近玩家可见）',
    GOOC  = '全球 OOC（全服可见）',
    Radio = '电台频道（全服可见，前缀 [Radio]）',
}

-- ===== 多行输入 =====
-- 输入框是 textarea：Shift+Enter 换行，Enter 发送；自动增高，最多 MaxRows 行后内部滚动
Config.MultilineRows = 5

Config.Keybind = 't'              -- 打开聊天框的默认按键（玩家可在 GTA 设置-按键绑定 中修改）

-- 消息显示模式切换键（聊天框关闭时按）：常显 <-> 仅消息（超时隐藏）
Config.DisplayModeKey = 'L'
Config.DisplayModeDefault = 'auto'   -- 首次进入的默认模式：'auto' = 仅消息，'always' = 常显
Config.SayDistance = 20.0         -- 附近消息可见距离（米）
Config.ShoutDistance = 40.0       -- /say 大喊可见距离（米）
Config.MessageTime = 4            -- 消息停留秒数（接收/发送后达到该时长整组隐藏）
Config.MaxVisibleMessages = 10    -- 屏幕上最多显示条数，超出自动裁掉
Config.AntiSpamInterval = 300     -- 发言间隔（毫秒），0 = 不限制
Config.ShowTimestamps = true      -- 消息前显示 [时:分] 时间戳

-- ===== 消息类型自动配色 =====
-- 每种消息的正文按类型自动着色（名字保持白色粗体，识别度不变），不用手动输 ^N 色码
-- 想换颜色直接改十六进制值；不合法的值自动回退白色
Config.KindColors = {
    Say   = '#ffffff',  -- 普通说话
    Shout = '#ffb74d',  -- 大喊（橙）
    Civ   = '#b0c4de',  -- 轻声（灰蓝）
    Me    = '#c8a2da',  -- /me 动作（紫）
    Do    = '#e1bee7',  -- /do 描述（淡紫）
    GOOC  = '#a7c5e8',  -- 全服 OOC（浅钢蓝）
    Radio = '#66bb6a',  -- 电台频道（电台绿）
    Image = '#ce93d8',  -- [图片] 标签（紫）
}

-- ===== 指令补全限制 =====
-- 服务器资源多，注册指令动辄几百条；补全列表只保留有用的，且每页 7 条分页，
-- 避免输入 / 时把聊天框整个顶上去。
Config.MaxSuggestions = 120       -- 补全候选总数上限（超出部分丢弃），0 = 不限制
Config.SuggestionBlacklist = {    -- 不参与补全的指令名（子串匹配，小写）
    'vmenu',
    't3chat',
    't3med',
    'txadmin',
    'ox_',
    'runcode',
    'sv_',
    'setr',
    'restart',
}

-- ===== 图片消息 =====
-- 双分辨率方案：聊天框里显示小缩略图（省带宽、不糊屏），点开看原画质大图。
-- 大图不随消息广播，只存在服务端缓存里，谁点谁取（按需拉取）。
Config.Image = {
    Enabled  = true,
    MaxPerMessage = 3,  -- 一条消息最多几张图（粘贴/逐张添加，超过忽略）
    Distance = 20.0,    -- 缩略图广播距离（米），与普通聊天一致
    Cooldown = 1200,    -- 发图间隔（毫秒）
    AllowOoc = true,    -- 正文以 /gooc 开头时全服发图

    -- 缩略图：消息里直接显示的那张（base64 字符数上限，越大越清晰也越占带宽）
    Preview = {
        maxEdge  = 640,    -- 最长边像素
        quality  = 0.62,   -- 起始 JPEG 质量
        maxChars = 60000,  -- base64 字符上限（约 45KB，必须低于网络事件上限）
    },

    -- 原图：点击放大时才拉取，只在服务端缓存里，不进消息广播
    Full = {
        maxEdge  = 1920,   -- 最长边像素
        quality  = 0.90,   -- 起始 JPEG 质量
        maxChars = 700000, -- base64 字符上限（超了自动降质）
    },

    -- 分片大小：单条网络事件超过上限会直接崩（Reliable network event size overflow），
    -- 所以大图按 64KB 切片，分多条事件传输，服务端/客户端各自拼接
    ChunkBytes = 65536,

    -- 服务端缓存：谁点谁取，超过时限或条数自动清理
    CacheMs    = 180000, -- 原图保留时长（毫秒）
    CacheCount = 12,     -- 最多缓存多少张原图
    FullCooldown = 400,  -- 同一玩家拉取原图的间隔（毫秒）
}



-- ===== 空输入框的循环使用提示 =====
-- 输入框为空时，每 Interval 毫秒向上滚动切换一条，滚出/滚入都被输入框裁切，不会溢出。
-- 一旦开始打字、或已粘贴待发送图片，提示自动隐藏。
Config.Hint = {
    Enabled  = true,
    Interval = 3000,   -- 切换间隔（毫秒）
    Tips = {
        '按 T 打开聊天框，Esc 关闭',
        '直接打字 = 附近玩家可见的普通聊天',
        '/me 动作描述，例：/me 抬手打了个招呼',
        '/do 场景描述，例：/do 地上留着一串脚印',
        '/say 大喊（更远可见），/gooc 全服公告',
        '输入 / 查看全部指令，Tab 补全，↑↓ 翻历史',
        'Ctrl+V 可以直接粘贴图片',
        '有图片时还能继续打字，Enter 一起发出',
        '右侧笑脸按钮可以选表情',
    },
}

-- 进出服务器提示（系统消息，全服可见）
Config.JoinLeave = {
    Enabled           = true,
    JoinFormat        = '%s 加入了服务器',
    LeaveFormat       = '%s 离开了服务器',
    LeaveReasonFormat = '%s 离开了服务器（%s）',  -- 有退出原因时用这条
}
