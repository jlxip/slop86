#!/usr/bin/env node
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { V86 } from "../../src/main.js";

const vm = new V86({
    memory_size: 8 << 20, autostart: false, disable_speaker: true, log_level: 0,
    wasm_path: process.env.JIT_WASM || fileURLToPath(new URL("../../build/v86-debug.wasm", import.meta.url)),
});
try
{
    await new Promise(resolve => vm.add_listener("emulator-ready", resolve));
    const cpu = vm.v86.cpu;
    cpu.segment_offsets.fill(0);
    cpu.segment_limits.fill(-1);
    cpu.segment_is_null.fill(0);
    cpu.segment_access_bytes.fill(0x93);
    cpu.segment_access_bytes[1] = 0x9B;
    cpu.sreg.fill(16);
    cpu.sreg[1] = 8;
    cpu.flags[0] = 2;
    cpu.flags_changed[0] = 0;
    cpu.protected_mode[0] = 1;
    cpu.cr[0] |= 1;
    cpu.is_32[0] = cpu.stack_size_32[0] = 1;
    cpu.update_state_flags();
    const compile = addr => new Promise((resolve, reject) => {
        const original = cpu.codegen_finalize;
        const timer = setTimeout(() => reject(Error("JIT compilation timed out")), 3000);
        cpu.codegen_finalize = function(index, start, flags, ptr, len)
        {
            cpu.codegen_finalize = original;
            cpu.test_hook_did_finalize_wasm = () => {
                clearTimeout(timer);
                cpu.test_hook_did_finalize_wasm = null;
                resolve(target => cpu.wm.exports.jit_find_cache_entry_in_page(target, index, flags));
            };
            return original.call(cpu, index, start, flags, ptr, len);
        };
        cpu.jit_force_generate(addr);
    });
    function run(addr, expected)
    {
        cpu.reg32[0] = 0;
        cpu.in_hlt[0] = 0;
        cpu.instruction_pointer[0] = addr;
        cpu.main_loop();
        assert.equal(cpu.in_hlt[0], 1);
        assert.equal(cpu.reg32[0], expected);
    }
    // A first compilation may still follow an observed cross-page target.
    const c = 0x12000, d = 0x13000;
    cpu.write_blob([0xE9, 0xFB, 0x0F, 0, 0], c); // jmp d
    cpu.write_blob([0x40, 0xF4], d);
    run(d, 1);
    const in_c = await compile(c);
    assert.ok(in_c(d) >= 0);
    run(c, 1);

    const a = 0x10000, b = 0x11000;
    cpu.write_blob([0x40, 0xF4], a); // inc eax; hlt
    cpu.write_blob([0xE9, 0xFB, 0x0F, 0, 0], a + 16); // jmp b + 16
    cpu.write_blob([0x40, 0x40, 0xF4], b);
    cpu.write_blob([0x40, 0x40, 0x40, 0xF4], b + 16);
    await compile(a);
    const in_b = await compile(b);
    run(b, 2);
    assert.ok(in_b(b) >= 0);
    // Discover a new entry without making B hot enough to recompile.
    run(b + 16, 3);
    assert.equal(in_b(b + 16), -1);
    const in_a = await compile(a + 16);
    run(a + 16, 3);
    assert.ok(in_a(a + 16) >= 0);
    assert.ok(in_b(b) >= 0, "Recompiling A must preserve B's installed entries");
    const updated = await compile(b + 16);
    run(a + 16, 3);
    assert.ok(updated(b + 16) >= 0);
    cpu.write_blob([0x48, 0xF4], b + 16); // dec eax; hlt
    run(a + 16, -1);
    run(a, 1);
    console.log("JIT recompilation, cross-page dispatch and invalidation passed");
}
finally
{
    await vm.destroy();
}
