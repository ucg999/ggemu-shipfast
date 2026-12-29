-- iqblocka only. SCORE is stored twice, little endian. WIN is unpaid.
local machine = manager.machine
local mem = machine.devices[':maincpu'].spaces.program
local function field(port, mask)
  for _, v in pairs(machine.ioport.ports[':' .. port].fields) do
    if v.mask == mask then return v end
  end
  error('Missing input ' .. port .. '/' .. mask)
end
local mode, coin = field('COINS', 128), field('COINS', 2)
local keys = {
  KeyZ = field('PLAYER1', 32), KeyX = field('PLAYER1', 64),
  KeyC = field('BUTTONS', 1), KeyV = field('PLAYER2', 32),
  KeyB = field('PLAYER2', 64), KeyM = field('BUTTONS', 8),
  ArrowDown = field('PLAYER1', 4), Digit2 = field('PLAYER2', 1)
}
local n, ack, last, changed = 0, 0, '', 0
local held, release, pending, collecting
local function pulse(key)
  held, release = key, n + 5
  key:set_value(1)
end
local function setScore(value)
  mem:write_u32(0xe57d, value)
  mem:write_u32(0xe581, value)
end

-- Keep the notifier alive for the lifetime of this machine.
iqFrames = emu.add_machine_frame_notifier(function()
  n = n + 1
  if n == 300 then pulse(mode) end
  if held and n >= release then held:set_value(0) held = nil end
  if n < 400 then return end

  local score, mirror = mem:read_u32(0xe57d), mem:read_u32(0xe581)
  local phase, bet, win = mem:read_u8(0xe591), mem:read_u8(0xe589), mem:read_u32(0xe0f8)
  -- Only shorten a confirmed native collection. WIN stays unchanged until
  -- the game finishes; 0xe2b5 counts down as the two SCORE copies go up.
  if collecting then
    if win ~= collecting.win or (phase ~= 7 and phase ~= 6) then
      collecting = nil
    elseif phase == 6 and mem:read_u8(0xe0ff) == 1 and score == mirror and score > collecting.before then
      local remaining = mem:read_u32(0xe2b5)
      local total = collecting.before + win
      -- Keep the final ticks for the original redraw, bookkeeping and reset.
      -- If the counters disagree, leave the entire transfer to the game.
      if remaining > 3 and score + remaining == total and total <= 999999 then
        mem:write_u32(0xe2b5, 3)
        setScore(total - 3)
        score, mirror = mem:read_u32(0xe57d), mem:read_u32(0xe581)
      end
      collecting = nil
    end
  end
  local idle = (phase == 0 or phase == 1 or phase == 7) and bet == 0 and win == 0
  if pending then
    -- The first coin also starts the game, so a sub-10 restore can be
    -- applied before the first redraw. Later coins redraw immediately.
    if score == pending.before + 10 and mirror == score then
      if score ~= pending.target then setScore(pending.target) end
      score, mirror = mem:read_u32(0xe57d), mem:read_u32(0xe581)
      ack, pending = pending.id, nil
    elseif n > pending.deadline then
      ack, pending = -pending.id, nil
    end
  end
  if not pending and not held and n % 2 == 0 then
    local file = io.open('/iqcmd', 'r')
    if file then
      local cmd = file:read('*l')
      file:close()
      os.remove('/iqcmd')
      local id, op, before, target = cmd:match('^(%d+) (%w+) (%d+) (%d+)$')
      id, before, target = tonumber(id), tonumber(before), tonumber(target)
      if id and id > math.abs(ack) then
        if score ~= mirror or score ~= before then
          ack = -id
        elseif op == 'credit' and idle and target > score and target <= 999999 then
          -- Stage the extra credits before the native +10 so the game's
          -- own redraw and both copies of SCORE agree even on repeat deposits.
          local base = math.max(target - 10, 0)
          if base ~= score then setScore(base) end
          pending = {id=id, before=base, target=target, deadline=n+90}
          pulse(coin)
        elseif op == 'clear' and idle and n - changed >= 5 then
          setScore(0)
          score, mirror = mem:read_u32(0xe57d), mem:read_u32(0xe581)
          ack = id
        elseif (op == 'KeyM' or op == 'Digit2') and (phase ~= target or n - changed < 6) then
          -- For bet/deal the fourth field is the phase the player saw. Never
          -- reinterpret a delayed press as the next action or the next hand.
          ack = -id
        elseif keys[op] then
          if op == 'ArrowDown' and phase == 7 and win > 4 and mem:read_u32(0xe2b5) == win then
            collecting = {before=score, win=win}
          end
          pulse(keys[op])
          ack = id
        else
          ack = -id
        end
      end
    end
  end
  local data = table.concat({score, mirror, phase, bet, win, ack}, ' ')
  if data ~= last then last, changed = data, n end
  if n == changed or n - changed == 6 or n % 12 == 0 then
    print('IQ ' .. n .. ' ' .. data .. ' ' .. (n - changed))
  end
end)
