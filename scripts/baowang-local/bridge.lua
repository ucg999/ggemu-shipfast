local m=manager.machine
local function bulk()
 local x=m.devices[':maincpu'].spaces.xdata
 local function check(a,n)
 local t=0x55
 for i=0,n-1 do t=t~x:read_u8(a+i) end
 return t
 end
 for _,a in ipairs({0x8200,0x8300}) do
 if check(a,3)~=x:read_u8(a+3) or check(a+64,2)~=x:read_u8(a+66) or x:read_u16(a+64)>8999 then return false end
 end
 for i=0,66 do if x:read_u8(0x8200+i)~=x:read_u8(0x8300+i) then return false end end
 for _,a in ipairs({0x8200,0x8300}) do
 local count=x:read_u16(a)+65536*x:read_u8(a+2)+999
 for i=0,2 do x:write_u8(a+i,(count>>(8*i))&255) end
 x:write_u8(a+3,check(a,3))
 x:write_u16(a+64,x:read_u16(a+64)+999)
 x:write_u8(a+66,check(a+64,2))
 end
 return true
end

local keys={}
for _,port in pairs(m.ioport.ports) do
 for _,v in pairs(port.fields) do keys[v.name]=v end
end
local out={}
for i=0,56 do out[i+1]=m.devices[':']:output(i<26 and 'digit'..i or 'led'..(i-26)) end
local frame,old,held,last=0,'',nil,''
local ticks=0
local x=m.devices[':maincpu'].spaces.xdata
local function counter(a) return x:read_u16(a)+65536*x:read_u8(a+2) end
local pay,lastMeter,stuck=0,'',0
local function meters(t)
 local cash=x:read_u16(0x8240)
 local ready=frame>200 and ticks==0
 for i=1,24 do if (i<17 or i>20) and t[i]~=0 and t[i]~=63 then ready=false end end
 local line=table.concat({cash,counter(0x8200),counter(0x8204),ready and 1 or 0,counter(0x8220)},',')
 if pay>0 then
 if line==lastMeter then stuck=stuck+1 else stuck=0 end
 if cash==0 or stuck>160 then
 m.video.throttled=true;pay=0;stuck=0
 end
 end
 if line~=lastMeter or frame%20==0 then
 local g=io.open('meter.txt','w')
 if g then g:write(line);g:close();lastMeter=line end
 end
end

emu.register_frame_done(function()
frame=frame+1
if ticks>0 then
 ticks=ticks-1
 if ticks==4 then held:clear_value() end
else
 local f=io.open('cmd.txt','r')
 if f then
 local line=f:read('*l');f:close()
 if line and line~=old then
 local id,k=line:match('^(%d+):(.+)$')
 if id then
 old=line
 if k=='Bulk' then
 if bulk() then held=keys['Coin 1'];held:set_value(1);ticks=12 else old=line..'!' end
 elseif k=='stop' then m:exit()
 elseif k=='mute' then m.sound.ui_mute=true
 elseif k=='sound' then m.sound.ui_mute=false
 elseif k=='Payout' then held=keys[k];held:set_value(1);ticks=10;pay=1;m.video.throttled=false
 elseif keys[k] then held=keys[k];held:set_value(1);ticks=10 end
 end
 end
 end
end
local t={}
for i,o in ipairs(out) do t[i]=o:get() or 0 end
meters(t)
local line=table.concat(t,',')
if line~=last or frame%20==0 then
local f=io.open('state.txt','w')
if f then f:write(line,';',old);f:close();last=line end
end
end,'bridge')
