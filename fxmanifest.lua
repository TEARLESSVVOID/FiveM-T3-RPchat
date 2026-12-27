fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'T3-Chat'
author 'TEARLESSVVOID'
description 'Lightweight standalone RP chat box for FiveM (press T to open, framework agnostic)'
version '1.9.2'

ui_page 'html/index.html'

files {
    'html/index.html',
    'html/style.css',
    'html/script.js',
    'html/fonts/*.woff2',
}

client_scripts {
    'config.lua',
    'client.lua',
}

server_scripts {
    'config.lua',
    'server.lua',
}

-- Framework agnostic: works on ESX, QBCore, Qbox, ox_core or standalone
-- Display names are resolved from the framework when available, otherwise the player nickname is used
