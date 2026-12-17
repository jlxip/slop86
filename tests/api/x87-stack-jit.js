#!/usr/bin/env node

import assert from "node:assert/strict";
import path from "node:path";
import
{
    pathToFileURL as path_to_file_url,
    fileURLToPath
}
from "node:url";
import
{
    setTimeout as delay
}
from "node:timers/promises";
const root = process.env.X87_ROOT || fileURLToPath(new URL("../../", import.meta.url));
const
{
    V86
} = await import(path_to_file_url(path.join(root, "src/main.js")));
const vm = new V86(
{
    bios:
    {
        url: process.env.X87_BIOS || path.join(root, "bios/seabios.bin")
    },
    vga_bios:
    {
        url: process.env.X87_VGA_BIOS || path.join(root, "bios/vgabios.bin")
    },
    memory_size: 8 << 20,
    autostart: false,
    disable_speaker: true,
    log_level: 0,
    wasm_path: process.env.X87_WASM || path.join(root, "build/v86-debug.wasm")
});
await new Promise(r => vm.add_listener("emulator-ready", r));
const cpu = vm.v86.cpu;
const softfloat_flags = cpu.wm.exports.softfloat_exception_flags_ptr();
// These addresses belong to the emulator, before the guest RAM allocation.
const engine_bytes = () => new Uint8Array(cpu.wasm_memory.buffer);
let passed = 0,
    compilations = 0,
    fault;
try
{
    vm.run();
    const firmware_deadline = Date.now() + 30000;
    while(Date.now() < firmware_deadline && !vm.screen_adapter.get_text_screen().some(x => x.includes("No bootable device"))) await delay(10);
    await vm.stop();
    assert.ok(vm.screen_adapter.get_text_screen().some(x => x.includes("No bootable device")), "BIOS initializes PCI BARs before snapshot test");
    cpu.segment_offsets.fill(0);
    cpu.sreg.fill(16);
    cpu.sreg[1] = 8;
    cpu.segment_is_null.fill(0);
    cpu.segment_limits.fill(-1);
    cpu.protected_mode[0] = 1;
    cpu.cr[0] = 0x60000011;
    cpu.is_32[0] = cpu.stack_size_32[0] = 1;
    cpu.segment_access_bytes.fill(0x93);
    cpu.segment_access_bytes[1] = 0x9B;
    cpu.flags[0] = 2;
    cpu.flags_changed[0] = 0;
    cpu.reg32.fill(0);
    cpu.reg32[4] = 0x7000;
    cpu.io.port_write8(0x21, 255);
    cpu.io.port_write8(0xA1, 255);
    cpu.update_state_flags();
    vm.cpu_exception_hook = n =>
    {
        fault = {
            vector: n,
            eip: cpu.instruction_pointer[0] >>> 0,
            cr2: cpu.cr[2] >>> 0
        };
        cpu.in_hlt[0] = 1;
        return true;
    };
    const cases = [];
    const add = (name, bytes) =>
    {
        const entry = 0x10000 + cases.length * 32;
        cpu.write_blob(Uint8Array.from([...bytes, 0xF4]), entry);
        const c = {
            name,
            entry
        };
        cases.push(c);
        return c;
    };
    const imm = n => [n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255];
    const loads = Array.from(
    {
        length: 8
    }, (_, i) => add("fld-st" + i, [0xD9, 0xC0 + i]));
    const pop = add("fstp-m80", [0xDB, 0x3D, ...imm(0x3000)]);
    const m32 = add("fld-m32", [0xD9, 0x05, ...imm(0x3000)]);
    const mul32 = add("fmul-m32", [0xD8, 0x0D, ...imm(0x3000)]);
    const mul64 = add("fmul-m64", [0xDC, 0x0D, ...imm(0x3000)]);
    const mul_regs = [0xD8, 0xDC, 0xDE].flatMap(opcode => Array.from({length: 8}, (_, i) => add("fmul-reg-" + opcode + "-" + i, [opcode, 0xC8 + i])));
    const mul_fault = add("fmul-m32-cross-page", [0xD8, 0x0D, ...imm(0x2FFE)]);

    const add32 = add("fadd-m32", [0xD8, 0x05, ...imm(0x3000)]);
    const add64 = add("fadd-m64", [0xDC, 0x05, ...imm(0x3000)]);
    const add_regs = [0xD8, 0xDC, 0xDE].flatMap(opcode => Array.from({length: 8}, (_, i) => add("fadd-reg-" + opcode + "-" + i, [opcode, 0xC0 + i])));
    const add_fault = add("fadd-m32-cross-page", [0xD8, 0x05, ...imm(0x2FFE)]);
    const m64 = add("fld-m64", [0xDD, 0x05, ...imm(0x3000)]);
    const m80 = add("fld-m80", [0xDB, 0x2D, ...imm(0x3000)]);
    const mmx = add("mmx-emms-fld", [0x0F, 0x6E, 0xC0, 0x0F, 0x77, 0xD9, 0xC0]);
    const read_fault = add("fld-cross-page", [0xD9, 0x05, ...imm(0x2FFE)]);
    const write_fault = add("fstp-cross-page", [0xD9, 0x1D, ...imm(0x2FFE)]);
    let mul_helper_calls = 0;
    const original_mul_helper = cpu.jit_imports.fpu_fmul;
    cpu.jit_imports.fpu_fmul = (...args) => { mul_helper_calls++; return original_mul_helper(...args); };
    let add_helper_calls = 0;
    const original_add_helper = cpu.jit_imports.fpu_fadd;
    cpu.jit_imports.fpu_fadd = (...args) => { add_helper_calls++; return original_add_helper(...args); };
    const force = async c =>
    {
        cpu.set_jit_config(0, 0);
        await new Promise((resolve, reject) =>
        {
            const timeout = setTimeout(() => reject(Error("JIT did not compile " + c.name)), 3000);
            cpu.test_hook_did_finalize_wasm = () =>
            {
                clearTimeout(timeout);
                cpu.test_hook_did_finalize_wasm = null;
                compilations++;
                resolve();
            };
            cpu.jit_force_generate(c.entry);
        });
    };
    for(const c of cases) await force(c);
    const values = [
        [0n, 0],
        [0n, 0x8000],
        [0x8000000000000000n, 0x3FFF],
        [0x8000000000000000n, 0xFFFF],
        [0xC000000000000123n, 0x7FFF],
        [0x8000000000000001n, 0x7FFF],
        [1n, 0],
        [0x923456789ABCDEFn, 0x4000]
    ];
    const setup = (top, mask, seed = 0) =>
    {
        for(let i = 0; i < 32; i++) cpu.fpu_st[i] = (0xA5A50000 + i) | 0;
        const d = new DataView(cpu.fpu_st.buffer, cpu.fpu_st.byteOffset, 128);
        for(let i = 0; i < 8; i++)
        {
            const [mant, exp] = values[(i + seed) % 8];
            d.setBigUint64(i * 16, mant, true);
            d.setUint16(i * 16 + 8, exp, true);
        }
        cpu.fpu_stack_ptr[0] = top;
        cpu.fpu_stack_empty[0] = mask;
        cpu.fpu_status_word[0] = (0x4525 ^ (mask << 1)) & 65535;
        cpu.wm.exports.set_control_word(0x7F | ([0, 2, 3][seed % 3] << 8) | ((seed % 4) << 10));
        cpu.mem8.fill(0xCC, 0x2FF0, 0x3020);
        engine_bytes()[softfloat_flags] = 0x1F;
    };
    const capture = () => (
    {
        st: Array.from(cpu.fpu_st),
        top: cpu.fpu_stack_ptr[0],
        empty: cpu.fpu_stack_empty[0],
        status: cpu.fpu_status_word[0],
        softfloat_flags: engine_bytes()[softfloat_flags],
        dest: Array.from(cpu.mem8.subarray(0x2FF0, 0x3020)),
        fault
    });
    const run = (c, interpreter) =>
    {
        cpu.set_jit_config(0, +interpreter);
        cpu.instruction_pointer[0] = c.entry;
        cpu.previous_ip[0] = c.entry;
        cpu.in_hlt[0] = 0;
        cpu.flags[0] = 2;
        fault = undefined;
        cpu.main_loop();
        assert.equal(cpu.in_hlt[0], 1, c.name + " halts");
        return capture();
    };
    const pair = (c, top, mask, seed = 0, source) =>
    {
        setup(top, mask, seed);
        source?.();
        const expected = run(c, true);
        setup(top, mask, seed);
        source?.();
        const actual = run(c, false);
        assert.deepEqual(actual, expected, `${c.name} TOP=${top} empty=${mask} seed=${seed}`);
        passed++;
    };
    for(let mask = 0; mask < 256; mask++)
        for(let top = 0; top < 8; top++)
        {
            for(const c of loads) pair(c, top, mask, (top + mask) % 8);
            pair(pop, top, mask, top % 8);
        }
    console.log("PASS exhaustive stack masks, TOP, indices, special F80 values and padding:", passed);
    const f32 = [0, 0x80000000, 0x3F800000, 1, 0x7F800000, 0xFF800000, 0x7FC00001, 0x7F800001];
    for(let top = 0; top < 8; top++)
        for(const mask of [0, 1, 0x55, 0xAA, 0xFF])
            for(let i = 0; i < 8; i++)
            {
                pair(m32, top, mask, i, () => cpu.write32(0x3000, f32[i]));
                pair(m64, top, mask, i, () =>
                {
                    new DataView(cpu.mem8.buffer, cpu.mem8.byteOffset).setBigUint64(0x3000, [0n, 0x8000000000000000n, 0x3FF0000000000000n, 1n, 0x7FF0000000000000n, 0xFFF0000000000000n, 0x7FF8000000000001n, 0x7FF0000000000001n][i], true);
                });
                pair(m80, top, mask, i, () =>
                {
                    const d = new DataView(cpu.mem8.buffer, cpu.mem8.byteOffset);
                    d.setBigUint64(0x3000, values[i][0], true);
                    d.setUint16(0x3008, values[i][1], true);
                });
                pair(mmx, top, mask, i);
            }
    console.log("PASS memory loads, rounding modes and MMX/EMMS interaction:", passed);
    for(let exponent = 1; exponent < 255; exponent++)
        for(const sign of [0, 0x80000000])
            for(const fraction of [0, 1, 0x123456, 0x400000, 0x7FFFFE, 0x7FFFFF])
            {
                const bits = (sign | exponent << 23 | fraction) | 0;
                const seed = exponent + fraction;
                pair(m32, exponent & 7, exponent & 1 ? 0xFF : 0x55, seed, () => cpu.write32(0x3000, bits));
                // The normal fast path must retain all scratch bytes written by
                // the reference helper, including any ABI padding behaviour.
                setup(3, 0xFF, seed);
                engine_bytes().fill(0xA5, 1136, 1152);
                cpu.wm.exports.f32_to_f80_jit(1136, bits);
                const expected_scratch = Array.from(engine_bytes().subarray(1136, 1152));
                setup(3, 0xFF, seed);
                engine_bytes().fill(0xA5, 1136, 1152);
                cpu.write32(0x3000, bits);
                run(m32, false);
                assert.deepEqual(Array.from(engine_bytes().subarray(1136, 1152)), expected_scratch, "normal f32 scratch preserves helper ABI");
            }
    console.log("PASS all normal f32 exponents, signs, fraction boundaries, flags and scratch:", passed);
    const significands = [0x8000000000000000n, 0x8000010000000000n, 0xBFFFFF0000000000n, 0xFFFFFF0000000000n, 0x8000000000000001n, 0xFFFFFFFFFFFFFFFFn];
    const mul_bits = [0, 0x80000000, 1, 0x007FFFFF, 0x00800000, 0x3F000001, 0x3F800000, 0x3FFFFFFF, 0x7F7FFFFF, 0xFF7FFFFF, 0x7F800000, 0x7FC00001, 0x7F800001];
    for(let mode = 0; mode < 12; mode++)
        for(const exp of [0, 1, 2, 0x3F00, 0x3FFF, 0x4000, 0x7FFD, 0x7FFE, 0x7FFF])
            for(const mantissa of significands)
                for(const bits of mul_bits)
                    for(const sign of [0, 0x8000])
                        pair(mul32, 3, 0xF7, mode, () =>
                        {
                            const d = new DataView(cpu.fpu_st.buffer, cpu.fpu_st.byteOffset, 128);
                            d.setBigUint64(3 * 16, mantissa, true);
                            d.setUint16(3 * 16 + 8, sign | exp, true);
                            cpu.write32(0x3000, bits);
                        });
    let random_state = 0xF001CAFE;
    const random_word = () => random_state = Math.imul(random_state, 1664525) + 1013904223 | 0;
    for(let i = 0; i < 4096; i++)
    {
        const mantissa = BigInt(random_word() >>> 0) << 32n | BigInt(random_word() >>> 0) | 0x8000000000000000n;
        const exponent = (random_word() >>> 0) % 0x7FFE + 1 | (i & 1 ? 0x8000 : 0);
        const bits = ((random_word() >>> 0) % 254 + 1) << 23 | random_word() & 0x807FFFFF;
        pair(mul32, i & 7, 0, i % 12, () =>
        {
            const d = new DataView(cpu.fpu_st.buffer, cpu.fpu_st.byteOffset, 128);
            d.setBigUint64((i & 7) * 16, mantissa, true);
            d.setUint16((i & 7) * 16 + 8, exponent, true);
            cpu.write32(0x3000, bits);
        });
    }
    console.log("PASS FMUL m32 products, signs, normalization, precision and fallback:", passed);
    for(let top = 0; top < 8; top++)
        for(let mask = 0; mask < 256; mask++)
            for(const c of mul_regs) pair(c, top, mask, (top + mask) % 12);
    for(let mode = 0; mode < 12; mode++)
        for(const distance of [0, 1, 2, 7, 23, 24, 31, 32, 40, 52, 53, 62, 63, 64, 65, 66, 100, 126, 127, 128, 129, 255])
            for(const mantissa of significands)
                for(const direction of [-1, 1])
                    for(const sign of [0, 0x8000])
                        for(const bits of [0x3F800000, 0x3FFFFFFF, 0xBF800000, 0xBFFFFFFF])
                            pair(mul32, 5, 0xDF, mode, () =>
                            {
                                const d = new DataView(cpu.fpu_st.buffer, cpu.fpu_st.byteOffset, 128);
                                d.setBigUint64(5 * 16, mantissa, true);
                                d.setUint16(5 * 16 + 8, sign | 0x3FFF + direction * distance, true);
                                cpu.write32(0x3000, bits);
                            });
    for(let i = 0; i < 2048; i++)
    {
        const bits = BigInt(random_word() >>> 0) << 32n | BigInt(random_word() >>> 0);
        pair(mul64, i & 7, i & 255, i % 12, () => new DataView(cpu.mem8.buffer, cpu.mem8.byteOffset).setBigUint64(0x3000, bits, true));
    }
    console.log("PASS FMUL register destinations/pop, exponent bounds and m64 fallback:", passed);
    for(const exponent of [0x3E00, 0x3E01, 0x3E02, 0x41FC, 0x41FD, 0x41FE])
        for(const mantissa of significands)
            for(const sign of [0, 0x8000])
                for(const bits of [0x00800000, 0x3F800000, 0x3FC00000, 0x7F7FFFFF])
                    pair(mul32, 3, 0xF7, 4, () =>
                    {
                        const d = new DataView(cpu.fpu_st.buffer, cpu.fpu_st.byteOffset, 128);
                        d.setBigUint64(3 * 16, mantissa, true);
                        d.setUint16(3 * 16 + 8, sign | exponent, true);
                        cpu.write32(0x3000, bits);
                    });
    // Prove the intended exact branch runs; PC24 uses the unchanged fallback.
    for(const mode of [4, 0])
    {
        setup(3, 0xF7, mode);
        const d = new DataView(cpu.fpu_st.buffer, cpu.fpu_st.byteOffset, 128);
        d.setBigUint64(3 * 16, 0xC000000000000000n, true);
        d.setUint16(3 * 16 + 8, 0x3FFF, true);
        cpu.write32(0x3000, 0x3FC00000);
        const before = mul_helper_calls;
        run(mul32, false);
        assert.equal(mul_helper_calls - before, mode === 4 ? 0 : 1, "exact PC53 branch bypasses helper; PC24 falls back");
    }
    console.log("PASS exact 24x24 coverage and guard boundaries:", passed);
    for(let mode = 0; mode < 12; mode++)
        for(const exp of [0, 1, 2, 0x3F00, 0x3FFF, 0x4000, 0x7FFD, 0x7FFE, 0x7FFF])
            for(const mantissa of significands)
                for(const bits of mul_bits)
                    for(const sign of [0, 0x8000])
                        pair(add32, 3, 0xF7, mode, () =>
                        {
                            const d = new DataView(cpu.fpu_st.buffer, cpu.fpu_st.byteOffset, 128);
                            d.setBigUint64(3 * 16, mantissa, true);
                            d.setUint16(3 * 16 + 8, sign | exp, true);
                            cpu.write32(0x3000, bits);
                        });
    for(let i = 0; i < 4096; i++)
    {
        const mantissa = BigInt(random_word() >>> 0) << 32n | BigInt(random_word() >>> 0) | 0x8000000000000000n;
        const exponent = (random_word() >>> 0) % 0x7FFE + 1 | (i & 1 ? 0x8000 : 0);
        const bits = ((random_word() >>> 0) % 254 + 1) << 23 | random_word() & 0x807FFFFF;
        pair(add32, i & 7, 0, i % 12, () =>
        {
            const d = new DataView(cpu.fpu_st.buffer, cpu.fpu_st.byteOffset, 128);
            d.setBigUint64((i & 7) * 16, mantissa, true);
            d.setUint16((i & 7) * 16 + 8, exponent, true);
            cpu.write32(0x3000, bits);
        });
    }
    console.log("PASS FADD m32 products, signs, normalization, precision and fallback:", passed);
    for(let top = 0; top < 8; top++)
        for(let mask = 0; mask < 256; mask++)
            for(const c of add_regs) pair(c, top, mask, (top + mask) % 12);
    for(let mode = 0; mode < 12; mode++)
        for(const distance of [0, 1, 2, 7, 23, 24, 31, 32, 40, 52, 53, 62, 63, 64, 65, 66, 100, 126, 127, 128, 129, 255])
            for(const mantissa of significands)
                for(const direction of [-1, 1])
                    for(const sign of [0, 0x8000])
                        for(const bits of [0x3F800000, 0x3FFFFFFF, 0xBF800000, 0xBFFFFFFF])
                            pair(add32, 5, 0xDF, mode, () =>
                            {
                                const d = new DataView(cpu.fpu_st.buffer, cpu.fpu_st.byteOffset, 128);
                                d.setBigUint64(5 * 16, mantissa, true);
                                d.setUint16(5 * 16 + 8, sign | 0x3FFF + direction * distance, true);
                                cpu.write32(0x3000, bits);
                            });
    for(let i = 0; i < 2048; i++)
    {
        const bits = BigInt(random_word() >>> 0) << 32n | BigInt(random_word() >>> 0);
        pair(add64, i & 7, i & 255, i % 12, () => new DataView(cpu.mem8.buffer, cpu.mem8.byteOffset).setBigUint64(0x3000, bits, true));
    }
    console.log("PASS FADD register destinations/pop, exponent bounds and m64 fallback:", passed);
    for(const exponent of [0x3E00, 0x3E01, 0x3E02, 0x41FC, 0x41FD, 0x41FE])
        for(const mantissa of significands)
            for(const sign of [0, 0x8000])
                for(const bits of [0x00800000, 0x3F800000, 0x3FC00000, 0x7F7FFFFF])
                    pair(add32, 3, 0xF7, 4, () =>
                    {
                        const d = new DataView(cpu.fpu_st.buffer, cpu.fpu_st.byteOffset, 128);
                        d.setBigUint64(3 * 16, mantissa, true);
                        d.setUint16(3 * 16 + 8, sign | exponent, true);
                        cpu.write32(0x3000, bits);
                    });
    // All guarded values have <=53 significant bits; compare residual flags too.
    const add_significands = [0x8000000000000000n, 0x8000000000000800n, 0xFFFFFFFFFFFFF800n, 0xC000000000000800n];
    const set_f80 = (index, mantissa, exponent) =>
    {
        const d = new DataView(cpu.fpu_st.buffer, cpu.fpu_st.byteOffset, 128);
        d.setBigUint64(index * 16, mantissa, true);
        d.setUint16(index * 16 + 8, exponent, true);
    };
    for(const mode of [4, 0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11])
        for(const exp of [0x3E00, 0x3E01, 0x3FFF, 0x41FD, 0x41FE])
            for(const distance of [0, 1, 2, 52, 53, 54, 100, 511, 1020])
                for(const a of add_significands)
                    for(const b of add_significands)
                        for(const sign of [0, 0x8000])
                            pair(add_regs[1], 3, 0xE7, mode, () =>
                            {
                                set_f80(3, a, exp);
                                set_f80(4, b, sign | Math.max(1, exp - distance));
                                engine_bytes()[softfloat_flags] = distance & 31;
                            });
    for(let i = 0; i < 8192; i++)
    {
        const a = (BigInt(random_word() >>> 0) << 32n | BigInt(random_word() >>> 0) | 0x8000000000000000n) & ~2047n;
        const b = (BigInt(random_word() >>> 0) << 32n | BigInt(random_word() >>> 0) | 0x8000000000000000n) & ~2047n;
        const ea = 0x3E01 + (random_word() >>> 0) % 1021;
        const eb = 0x3E01 + (random_word() >>> 0) % 1021;
        const top = i & 7, reg = (i >>> 3) & 7;
        pair(add_regs[(i % 3) * 8 + reg], top, 0, 4, () =>
        {
            set_f80(top, a, ea | (i & 1 ? 0x8000 : 0));
            set_f80((top + reg) & 7, b, eb | (i & 2 ? 0x8000 : 0));
            engine_bytes()[softfloat_flags] = i & 31;
        });
    }
    for(const mode of [4, 0])
    {
        setup(3, 0xF7, mode);
        set_f80(3, 0xC000000000000800n, 0x3FFF);
        cpu.write32(0x3000, 0x3FC00000);
        const before = add_helper_calls;
        run(add32, false);
        assert.equal(add_helper_calls - before, mode === 4 ? 0 : 1, "native PC53 FADD bypasses helper; PC24 falls back");
    }
    console.log("PASS native53 FADD, FastTwoSum residual flags, cancellation, ties and guards:", passed);
    // Recompile under paging; each operand crosses into an absent page.
    cpu.write32(0x4000, 0x5003);
    for(let i = 0; i < 1024; i++) cpu.write32(0x5000 + i * 4, (i << 12) | 3);
    cpu.write32(0x5000 + 3 * 4, 0);
    cpu.cr[3] = 0x4000;
    cpu.cr[0] |= 0x80010000;
    cpu.full_clear_tlb();
    cpu.update_state_flags();
    for(const c of [read_fault, write_fault, mul_fault, add_fault])
    {
        cpu.jit_clear_cache();
        await force(c);
        for(let top = 0; top < 8; top++)
            for(const mask of [0, 0xFF])
            {
                pair(c, top, mask, top);
                assert.equal(fault?.vector, 14, c.name + " page fault");
            }
    }
    cpu.cr[0] = 0x60000011;
    cpu.full_clear_tlb();
    cpu.update_state_flags();
    console.log("PASS crossing-page read/write faults preserve FPU state/order:", passed);
    for(const bit of [4, 8])
    {
        cpu.cr[0] = 0x60000011 | bit;
        cpu.full_clear_tlb();
        cpu.update_state_flags();
        cpu.jit_clear_cache();
        await force(m32);
        pair(m32, 3, 0x55, 3, () => cpu.write32(0x3000, 0x3F800000));
        assert.equal(fault?.vector, 7, "CR0.EM/TS raises #NM before stack changes");
    }
    cpu.cr[0] = 0x60000011;
    cpu.full_clear_tlb();
    cpu.update_state_flags();
    setup(7, 0x5A, 5);
    const expected = capture();
    const saved = await vm.save_state();
    cpu.fpu_st.fill(0);
    cpu.fpu_stack_ptr[0] = 0;
    cpu.fpu_stack_empty[0] = 0;
    cpu.fpu_status_word[0] = 0;
    await vm.restore_state(saved);
    assert.deepEqual(capture(), expected, "FPU snapshot round trip preserves complete register storage/tags/TOP/status");
    console.log(`PASS ${passed} interpreter/JIT comparisons, ${compilations} forced JIT compilations, and snapshot round trip`);
}
finally
{
    await vm.destroy();
}
