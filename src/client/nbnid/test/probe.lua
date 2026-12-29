-- Watches .nbnid from outside: prints each change of the ULA screen as text, the program's variables by
-- their names in the map, and the machine's state. mame.mjs reads the "nbnid:" lines.
-- NBNID_MAP is the map file. NBNID_BREAK is where to press BREAK: make, connect or qr.
local pinesy = ...
local machine = manager.machine
local memory = machine.devices[":maincpu"].spaces["program"]
local regs = machine.devices[":regs_map"].spaces["program"]
local bank5 = machine.memory.shares[":bram_bank5"]
local ram = emu.item(machine.devices[":ram"].items["0/m_pointer"])
local break_at = os.getenv("NBNID_BREAK") or ""

local at = {}
for line in io.lines(os.getenv("NBNID_MAP")) do
  local name, address = line:match("^_([%w_]+)%s+= %$(%x+) ; addr")
  if name then at[name] = tonumber(address, 16) end
end

local function say(what, text)
  print(string.format("nbnid: %.2f %s %s", machine.time:as_double(), what, text))
end

local function hex(from, length)
  local out = {}
  for i = 0, length - 1 do out[#out + 1] = string.format("%02x", memory:read_u8(from + i)) end
  return table.concat(out)
end

-- ROM 3, the 48K BASIC ROM, has the font at $3D00. NextZXOS loads it from the SD card at boot
local glyphs = {}
local function glyphs_read()
  for c = 32, 127 do
    local shape = {}
    for line = 0, 7 do shape[#shape + 1] = string.char(ram:read(0xC000 + 0x3D00 + (c - 32) * 8 + line)) end
    glyphs[table.concat(shape)] = string.char(c)
  end
end

local function screen_text()
  local rows = {}
  for row = 0, 23 do
    local text = {}
    for column = 0, 31 do
      local shape = {}
      for line = 0, 7 do
        shape[#shape + 1] = string.char(bank5:read_u8(((row & 0x18) << 8) | ((row & 7) << 5) | (line << 8) | column))
      end
      text[#text + 1] = glyphs[table.concat(shape)] or "#"
    end
    local line = table.concat(text):gsub("%s+$", "")
    if line:find("%w") and not line:find("##") then rows[#rows + 1] = line end
  end
  return table.concat(rows, "|")
end

local function state()
  local out = {}
  for _, r in ipairs({ 0x07, 0x15, 0x26, 0x27, 0x43, 0x68, 0x69, 0x6B, 0x50, 0x51, 0x52, 0x53, 0x54, 0x55, 0x56, 0x57 }) do
    -- The speed's high bits follow the ROM and the SD card
    out[#out + 1] = string.format("%02x=%02x", r, regs:read_u8(r) & (r == 7 and 3 or 0xFF))
  end
  return table.concat(out, " ")
end

local function save(name, data)
  local file = io.open(name, "wb")
  file:write(data)
  file:close()
end

local function screen()
  return pinesy.ram_read(0x40000 + 10 * 0x2000, 6912)
end

local shown = ""
local frame = 0
local steps_seen, step_start = 0, nil
local open_seen, broken, qr_time = false, false, nil
local before_seen = false
local connecting
local layers_seen = ""

local function break_now(where)
  if break_at == where and not broken then
    broken = true
    say("break", where)
    pinesy.type("{BREAK}")
  end
end

-- NextZXOS reads the text of a dot command's error once, and BASIC cannot get at it
local message
local taps
local function taps_set()
  taps = {}
  for name, address in pairs(at) do
    if name:find("^err_") then
      taps[#taps + 1] = memory:install_read_tap(address, address, name, function(_, data)
        message = name
      end)
    end
  end
end

local function watch()
  frame = frame + 1
  local now = machine.time:as_double()
  if now < 7.5 then return end
  if not next(glyphs) then glyphs_read() end

  local layers = {}
  for _, r in ipairs({ 0x15, 0x43, 0x68, 0x69, 0x6B }) do layers[#layers + 1] = string.format("%02x", regs:read_u8(r)) end
  layers = table.concat(layers, " ")
  if layers ~= layers_seen then
    layers_seen = layers
    say("layers", layers)
  end

  if frame % 5 == 0 then
    local text = screen_text()
    if text ~= shown then
      shown = text
      say("screen", text)
      if text:find("BEFORE$") then
        if not taps then taps_set() end
        if not before_seen then
          before_seen = true
          save("before.bin", screen())
          say("before", state())
        else
          save("restored.bin", screen())
        end
      elseif text:find("AFTER$") or text:find("TRAPPED$") then
        save("after.bin", screen())
        say("after", state())
        if message then say("message", message) end
      end
    end
  end

  local dot = shown:find("BREAK Cancel", 1, true)
  if not dot then
    step_start, steps_seen, qr_time = nil, 0, nil
    return
  end
  if shown:find("Making key", 1, true) then
    local steps = memory:read_u8(at.steps) | (memory:read_u8(at.steps + 1) << 8)
    if steps ~= steps_seen and steps <= 560 then
      if steps == 1 then step_start = now end
      if step_start and steps % 70 == 0 then say("steps", string.format("%d after %.2f", steps, now - step_start)) end
      if steps == 281 then say("public", hex(at.next_public, 32)) end
      if steps == 100 then break_now("make") end
      steps_seen = steps
    end
  end
  if shown:find("Connecting", 1, true) then
    connecting = connecting or now
    if now - connecting > 1 then break_now("connect") end
  end
  if shown:find("QR.XAL.IO/", 1, true) then
    qr_time = qr_time or now
    if now - qr_time > 1 and not open_seen then
      open_seen = true
      save("qr.bin", screen())
      say("qr", state())
      break_now("qr")
    end
  end
end

-- An error in a notifier is silent
nbnid_probe = emu.add_machine_frame_notifier(function()
  local ok, problem = pcall(watch)
  if not ok then
    print("nbnid: 0 error " .. tostring(problem))
    nbnid_probe:unsubscribe()
  end
end)
print("nbnid: 0 probe loaded")
