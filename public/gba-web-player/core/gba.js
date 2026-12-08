class GameBoyAdvance {
	constructor({ registerInput = true, audioBufferSize } = {}) {
		this.LOG_ERROR = 1;
		this.LOG_WARN = 2;
		this.LOG_STUB = 4;
		this.LOG_INFO = 8;
		this.LOG_DEBUG = 16;

		this.SYS_ID = "com.endrift.gbajs";

		this.logLevel = this.LOG_ERROR | this.LOG_WARN;

		this.rom = null;

		this.cpu = new ARMCore();
		this.mmu = new GameBoyAdvanceMMU();
		this.irq = new GameBoyAdvanceInterruptHandler();
		this.io = new GameBoyAdvanceIO();
		this.audio = new GameBoyAdvanceAudio(audioBufferSize);
		this.video = new GameBoyAdvanceVideo();
		this.keypad = new GameBoyAdvanceKeypad();
		this.sio = new GameBoyAdvanceSIO();

		// TODO: simplify this graph
		this.cpu.mmu = this.mmu;
		this.cpu.irq = this.irq;

		this.mmu.cpu = this.cpu;
		this.mmu.core = this;

		this.irq.cpu = this.cpu;
		this.irq.io = this.io;
		this.irq.audio = this.audio;
		this.irq.video = this.video;
		this.irq.core = this;

		this.io.cpu = this.cpu;
		this.io.audio = this.audio;
		this.io.video = this.video;
		this.io.keypad = this.keypad;
		this.io.sio = this.sio;
		this.io.core = this;

		this.audio.cpu = this.cpu;
		this.audio.core = this;

		this.video.cpu = this.cpu;
		this.video.core = this;

		this.keypad.core = this;

		this.sio.core = this;

		if (registerInput) this.keypad.registerHandlers();
		this.doStep = this.waitFrame;
		this.paused = false;
		this.speedMultiplier = 1;

		this.seenFrame = false;
		this.seenSave = false;
		this.lastVblank = 0;

		this.queue = null;
		this.reportFPS = null;
		this.frameDuration = 1000 / 59.7275;
		this.frameDeadline = 0;

		var self = this;
		window.queueFrame = function (f) {
			var now = Date.now();
			if (!self.frameDeadline) {
				self.frameDeadline = now;
			}
			if (now - self.frameDeadline > self.frameDuration * 3) {
				self.frameDeadline = now - self.frameDuration * 2;
			}
			self.frameDeadline += self.frameDuration;
			self.queue = window.setTimeout(f, Math.max(0, self.frameDeadline - Date.now()));
		};

		window.URL = window.URL || window.webkitURL;

		this.video.vblankCallback = function () {
			self.seenFrame = true;
		};
	}
	setCanvas(canvas) {
		if (canvas.offsetWidth != 240 || canvas.offsetHeight != 160) {
			var self = this;
			this.indirectCanvas = document.createElement("canvas");
			this.indirectCanvas.setAttribute("height", "160");
			this.indirectCanvas.setAttribute("width", "240");
			this.targetCanvas = canvas;
			this.setCanvasDirect(this.indirectCanvas);
			var targetContext = canvas.getContext("2d");
			this.video.drawCallback = function () {
				targetContext.drawImage(
					self.indirectCanvas,
					0,
					0,
					canvas.width,
					canvas.height
				);
			};
		} else {
			this.setCanvasDirect(canvas);
			var self = this;
		}
	}
	setCanvasDirect(canvas) {
		this.context = canvas.getContext("2d");
		this.video.setBacking(this.context);
	}
	setBios(bios, real) {
		this.mmu.loadBios(bios, real);
	}
	setRom(rom) {
		this.reset();

		this.rom = this.mmu.loadRom(rom, true);
		if (!this.rom) {
			return false;
		}
		this.retrieveSavedata();
		return true;
	}
	hasRom() {
		return !!this.rom;
	}
	loadRomFromFile(romFile, callback) {
		var reader = new FileReader();
		var self = this;
		reader.onload = function (e) {
			var result = self.setRom(e.target.result);
			if (callback) {
				callback(result);
			}
		};
		reader.readAsArrayBuffer(romFile);
	}
	reset() {
		this.audio.pause(true);

		this.mmu.clear();
		this.io.clear();
		this.audio.clear();
		this.video.clear();
		this.sio.clear();

		this.mmu.mmap(this.mmu.REGION_IO, this.io);
		this.mmu.mmap(
			this.mmu.REGION_PALETTE_RAM,
			this.video.renderPath.palette
		);
		this.mmu.mmap(this.mmu.REGION_VRAM, this.video.renderPath.vram);
		this.mmu.mmap(this.mmu.REGION_OAM, this.video.renderPath.oam);

		this.cpu.resetCPU(0);
	}
	step() {
		var deadline = Date.now() + 1500;
		var instructions = 0;
		while (this.doStep()) {
			this.cpu.step();
			if ((++instructions & 4095) === 0 && Date.now() > deadline) {
				throw new Error("GBA frame execution timed out");
			}
		}
	}
	waitFrame() {
		var seen = this.seenFrame;
		this.seenFrame = false;
		return !seen;
	}
	pause() {
		this.paused = true;
		this.audio.pause(true);
		if (this.queue) {
			clearTimeout(this.queue);
			this.queue = null;
		}
		this.frameDeadline = 0;
	}
	advanceFrame() {
		this.step();
		if (this.seenSave) {
			if (!this.mmu.saveNeedsFlush()) {
				this.storeSavedata();
				this.seenSave = false;
			} else {
				this.mmu.flushSave();
			}
		} else if (this.mmu.saveNeedsFlush()) {
			this.seenSave = true;
			this.mmu.flushSave();
		}
	}
	runStable() {
		if (this.interval) {
			return; // Already running
		}
		var self = this;
		var timer = 0;
		var frames = 0;
		var runFunc;
		var start = Date.now();
		this.frameDeadline = start;
		this.paused = false;
		this.audio.pause(false);

		if (this.reportFPS) {
			runFunc = function () {
				try {
					timer += Date.now() - start;
					if (self.paused) {
						return;
					} else {
						queueFrame(runFunc);
					}
					start = Date.now();
					var frameCount = self.speedMultiplier || 1;
					for (var frameIndex = 0; frameIndex < frameCount; ++frameIndex) {
						self.advanceFrame();
					}
					++frames;
					if (frames == 60) {
						self.reportFPS((frames * 1000) / timer);
						frames = 0;
						timer = 0;
					}
				} catch (exception) {
					self.ERROR(exception);
					if (exception.stack) {
						self.logStackTrace(exception.stack.split("\n"));
					}
					throw exception;
				}
			};
		} else {
			runFunc = function () {
				try {
					if (self.paused) {
						return;
					} else {
						queueFrame(runFunc);
					}
					var frameCount = self.speedMultiplier || 1;
					for (var frameIndex = 0; frameIndex < frameCount; ++frameIndex) {
						self.advanceFrame();
					}
				} catch (exception) {
					self.ERROR(exception);
					if (exception.stack) {
						self.logStackTrace(exception.stack.split("\n"));
					}
					throw exception;
				}
			};
		}
		queueFrame(runFunc);
	}
	setSavedata(data) {
		this.mmu.loadSavedata(data);
	}
	loadSavedataFromFile(saveFile) {
		var reader = new FileReader();
		var self = this;
		reader.onload = function (e) {
			self.setSavedata(e.target.result);
		};
		reader.readAsArrayBuffer(saveFile);
	}
	decodeSavedata(string) {
		this.setSavedata(this.decodeBase64(string));
	}
	decodeBase64(string) {
		var binary = atob(string);
		var view = new Uint8Array(binary.length);
		for (var i = 0; i < binary.length; ++i) {
			view[i] = binary.charCodeAt(i);
		}
		return view.buffer;
	}
	encodeBase64(view) {
		var bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
		var chunks = [];
		var chunkSize = 0x8000;
		for (var offset = 0; offset < bytes.length; offset += chunkSize) {
			chunks.push(String.fromCharCode.apply(null, bytes.subarray(offset, offset + chunkSize)));
		}
		return btoa(chunks.join(""));
	}
	downloadSavedata() {
		// File downloads are disabled in the mini-tool container.
		return null;
	}
	storeSavedata() {
		var sram = this.mmu.save;
		try {
			var access = window.UcgMemberAccess;
			if (!access) return;
			var key = this.SYS_ID + "." + this.mmu.cart.code;
			var value = this.encodeBase64(sram.view);
			access.check(true).then(function (member) {
				if (member) window.localStorage[key] = value;
			}).catch(function () {});
		} catch (e) {
			this.WARN("Could not store savedata! " + e);
		}
	}
	retrieveSavedata() {
		try {
			var storage = window.localStorage;
			var data = storage[this.SYS_ID + "." + this.mmu.cart.code];
			if (data) {
				this.decodeSavedata(data);
				return true;
			}
		} catch (e) {
			this.WARN("Could not retrieve savedata! " + e);
		}
		return false;
	}
	freeze() {
		var cartridge = null;
		if (this.mmu.save && this.mmu.save.buffer) {
			var flags = {}, save = this.mmu.save;
			Object.keys(save).forEach(function(key){if(typeof save[key]==='number'||typeof save[key]==='boolean')flags[key]=save[key];});
			cartridge = {buffer:save.buffer.slice(0),flags:flags,bank:save.bank1 && save.bank===save.bank1 ? 1 : 0};
		}
		return this.cloneSnapshot({
			cartridge: cartridge,
			cpu: this.cpu.freeze(),
			mmu: this.mmu.freeze(),
			irq: this.irq.freeze(),
			io: this.io.freeze(),
			audio: this.audio.freeze(),
			video: this.video.freeze()
		});
	}
	cloneSnapshot(value) {
		if(value instanceof ArrayBuffer)return value.slice(0);
		if(ArrayBuffer.isView(value))return new value.constructor(value);
		if(Array.isArray(value))return value.map(item=>this.cloneSnapshot(item));
		if(value && typeof value==='object'){
			var result={};
			Object.keys(value).forEach(key=>{result[key]=this.cloneSnapshot(value[key]);});
			return result;
		}
		return value;
	}
	defrost(frost) {
		frost=this.cloneSnapshot(frost);
		if(frost.cartridge && this.mmu.save){
			var save=this.mmu.save,cart=frost.cartridge;
			if(!(cart.buffer instanceof ArrayBuffer)||cart.buffer.byteLength!==save.buffer.byteLength)throw new Error('卡带存档大小不匹配');
			new Uint8Array(save.buffer).set(new Uint8Array(cart.buffer));
			Object.keys(cart.flags||{}).forEach(function(key){if(key!=='buffer'&&(typeof save[key]==='number'||typeof save[key]==='boolean'))save[key]=cart.flags[key];});
			if(save.bank0)save.bank=cart.bank===1&&save.bank1?save.bank1:save.bank0;
		}
		this.cpu.defrost(frost.cpu);
		this.mmu.defrost(frost.mmu);
		this.audio.clear();
		this.video.defrost(frost.video);
		this.irq.defrost(frost.irq);
		this.io.defrost(frost.io);
		this.audio.defrost(frost.audio);
	}
	log(level, message) {}
	setLogger(logger) {
		this.log = logger;
	}
	logStackTrace(stack) {
		var overflow = stack.length - 32;
		this.ERROR("Stack trace follows:");
		if (overflow > 0) {
			this.log(-1, "> (Too many frames)");
		}
		for (var i = Math.max(overflow, 0); i < stack.length; ++i) {
			this.log(-1, "> " + stack[i]);
		}
	}
	ERROR(error) {
		if (this.logLevel & this.LOG_ERROR) {
			this.log(this.LOG_ERROR, error);
		}
	}
	WARN(warn) {
		if (this.logLevel & this.LOG_WARN) {
			this.log(this.LOG_WARN, warn);
		}
	}
	STUB(func) {
		if (this.logLevel & this.LOG_STUB) {
			this.log(this.LOG_STUB, func);
		}
	}
	INFO(info) {
		if (this.logLevel & this.LOG_INFO) {
			this.log(this.LOG_INFO, info);
		}
	}
	DEBUG(info) {
		if (this.logLevel & this.LOG_DEBUG) {
			this.log(this.LOG_DEBUG, info);
		}
	}
	ASSERT_UNREACHED(err) {
		throw new Error("Should be unreached: " + err);
	}
	ASSERT(test, err) {
		if (!test) {
			throw new Error("Assertion failed: " + err);
		}
	}
}
