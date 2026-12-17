#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import { setImmediate as defer } from "node:timers";
import { fileURLToPath } from "node:url";
const root = new URL("../../", import.meta.url);
const release = +process.env.TEST_RELEASE_BUILD;
const { V86 } = await import(new URL(release ? "build/libv86.mjs" : "src/main.js", root));
const wasm = fs.readFileSync(process.env.TIMER_QUANTUM_WASM || fileURLToPath(new URL(release ? "build/v86.wasm" : "build/v86-debug.wasm", root)));

for(const interpreted of [true, false])
{
    let cpu, origin = 0, observing = false, irq = 0;
    const polls = [];
    // Model a slow instruction path without wall-clock timing or deliberate host stalls.
    // The device still sees real elapsed model time, independently of guest PIT ticks.
    const now = () => cpu ? ((cpu.instruction_counter[0] - origin) >>> 0) * 0.00004 : 0;
    const emulator = new V86({ memory_size: 8 << 20, autostart: false, disable_speaker: true,
        log_level: 0, wasm_fn: async imports => {
            imports.env.microtick = now;
            imports.env.run_hardware_timers = (_acpi, time) => {
                if(!observing) return 100;
                polls.push(time);
                return cpu.devices.pit.timer(time, false);
            };
            return (await WebAssembly.instantiate(wasm, imports)).instance.exports;
        } });
    try
    {
        await new Promise(resolve => emulator.add_listener("emulator-ready", resolve));
        cpu = emulator.v86.cpu;
        cpu.write_blob(new Uint8Array([0x90, 0xEB, 0xFD]), 0x1000); // NOP; JMP back
        cpu.segment_offsets.fill(0); cpu.sreg.fill(0); cpu.segment_is_null.fill(0);
        cpu.segment_limits.fill(0xFFFF); cpu.reg32.fill(0); cpu.reg32[4] = 0xF000;
        cpu.flags[0] = 2; cpu.flags_changed[0] = 0;
        cpu.instruction_pointer[0] = 0x1000; cpu.in_hlt[0] = 0;
        cpu.update_state_flags(); cpu.set_jit_config(0, +interpreted);
        if(!interpreted)
        {
            let compiled = false;
            cpu.test_hook_did_finalize_wasm = () => { compiled = true; };
            for(let i = 0; i < 100 && !compiled; i++)
            {
                cpu.main_loop();
                await new Promise(resolve => defer(resolve));
            }
            assert.ok(compiled, "Busy loop must exercise installed JIT code");
            cpu.test_hook_did_finalize_wasm = null;
        }
        const raise = cpu.device_raise_irq;
        cpu.device_raise_irq = function(line) { if(line === 0) irq++; return raise.call(this, line); };
        const pit = cpu.devices.pit;
        pit.counter_enabled[0] = 1; pit.counter_mode[0] = 2;
        pit.counter_reload[0] = pit.counter_start_value[0] = 1197;
        pit.counter_start_time[0] = 0;
        origin = cpu.instruction_counter[0]; observing = true;
        polls.push(0);
        while(now() < 24) cpu.main_loop();
        const gaps = polls.slice(1).map((time, i) => time - polls[i]);
        const period = 1197 / 1193.1816666;
        assert.ok(Math.max(...gaps) < period,
            `${interpreted ? "Interpreter" : "JIT"} deferred the 1 kHz PIT for ${Math.max(...gaps)} ms`);
        assert.ok(irq >= Math.floor(now() / period) - 1,
            `Busy execution lost PIT periods: ${irq} edges in ${now()} ms`);
        assert.equal(cpu.flags[0] & 0x200, 0, "Polling must not bypass guest IF");
        console.log(`${interpreted ? "Interpreter" : "JIT"}: ${irq} PIT edges in ${now().toFixed(3)} model ms`);
    }
    finally { await emulator.destroy(); }
}
console.log("Busy guest keeps the 1 kHz PIT serviced in interpreter and JIT modes");
