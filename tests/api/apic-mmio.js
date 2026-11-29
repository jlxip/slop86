#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {setTimeout as pause} from "node:timers/promises";
import {fileURLToPath} from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const release = +process.env.TEST_RELEASE_BUILD;
const {V86} = await import(new URL(release ? "build/libv86.mjs" : "src/main.js", "file://" + root));
const output = path.join(root, "build/apic-mmio-tests");
fs.mkdirSync(output, {recursive:true});
let passed = 0;
for(const test of [1, 2, 3, 4, 5, 6]) for(const interpreter of test === 4 ? [true] : [true, false])
{
    const binary = path.join(output, `${test}.bin`);
    const assembled = spawnSync("nasm", ["-f", "bin", `-DCASE=${test}`, path.join(root, "tests/api/apic-mmio.asm"), "-o", binary], {encoding:"utf8"});
    assert.equal(assembled.status, 0, assembled.stderr);
    const code = fs.readFileSync(binary);
    const [entry, release_priority, low, high, finished] = Array.from({length:5}, (_, i) => code.readUInt32LE(i*4));
    const emulator = new V86({memory_size:8<<20,autostart:false,disable_speaker:true,log_level:0,acpi:true,
        wasm_path:process.env.APIC_WASM || path.join(root, release ? "build/v86.wasm" : "build/v86-debug.wasm")});
    try
    {
        await new Promise(resolve => emulator.add_listener("emulator-ready", resolve));
        const cpu = emulator.v86.cpu;
        assert.equal(cpu.apic_enabled[0], 1, "ACPI starts with its local APIC enabled");
        cpu.reg32[1] = 0x1B;
        cpu.wm.exports.instr_0F32();
        assert.equal(cpu.reg32[0] & 0x800, 0x800, "IA32_APIC_BASE reports the enabled APIC");
        cpu.write_blob(code, 0x1000);
        cpu.segment_offsets.fill(0);
        cpu.sreg.fill(16);
        cpu.sreg[1] = 8;
        cpu.segment_is_null.fill(0);
        cpu.segment_limits.fill(-1);
        cpu.flags[0] = 2;
        cpu.flags_changed[0] = 0;
        cpu.reg32.fill(0);
        cpu.reg32[4] = 0xF000;
        cpu.instruction_pointer[0] = entry;
        cpu.in_hlt[0] = 0;
        cpu.protected_mode[0] = 1;
        cpu.cr[0] |= 1;
        cpu.is_32[0] = cpu.stack_size_32[0] = 1;
        cpu.gdtr_offset[0] = 0x7000;
        cpu.gdtr_size[0] = 23;
        cpu.write32(0x7008, 0xFFFF);
        cpu.write32(0x700C, 0xCF9B00);
        cpu.write32(0x7010, 0xFFFF);
        cpu.write32(0x7014, 0xCF9300);
        cpu.segment_access_bytes.fill(0x93);
        cpu.segment_access_bytes[1] = 0x9B;
        cpu.idtr_offset[0] = 0x8000;
        cpu.idtr_size[0] = 0x7FF;
        for(const [vector, addr] of [[test === 5 ? 0x3D : 0x51,low], [0x61,high]])
        {
            cpu.write32(0x8000+vector*8, (addr&0xFFFF)|8<<16);
            cpu.write32(0x8004+vector*8, (addr&0xFFFF0000)|0x8E00);
        }
        cpu.io.port_write8(0x21, 255);
        cpu.io.port_write8(0xA1, 255);
        cpu.update_state_flags();
        cpu.set_jit_config(0, +interpreter);
        if(!interpreter && !release)
        {
            for(const addr of [entry, release_priority, low, high]) await new Promise((resolve,reject) => {
                const timer = setTimeout(() => reject(Error("JIT compilation timed out")), 2000);
                cpu.test_hook_did_finalize_wasm = () => {clearTimeout(timer);cpu.test_hook_did_finalize_wasm=null;resolve();};
                cpu.jit_force_generate(addr);
            });
        }
        cpu.write32(0xFEE000F0, 0x1FF);
        if(test === 4)
        {
            // Exercise controller priorities outside an executing CPU block.
            // 0x52 must wait behind ISR 0x51; only a higher class may nest.
            cpu.write32(0x8000+0x52*8, (high&0xFFFF)|8<<16);
            cpu.write32(0x8004+0x52*8, (high&0xFFFF0000)|0x8E00);
            cpu.write32(0xFEE00300, 0x40051);
            cpu.flags[0] = 0x202;
            cpu.wm.exports.handle_irqs();
            assert.equal(cpu.instruction_pointer[0], low);
            cpu.write32(0xFEE00300, 0x40052);
            cpu.flags[0] = 0x202;
            cpu.wm.exports.handle_irqs();
            assert.equal(cpu.instruction_pointer[0], low, "same-class interrupt stays pending");
            const apic = new Uint32Array(cpu.wasm_memory.buffer, cpu.get_apic_addr(), 46);
            assert.equal(apic[18], 1<<18, "0x52 remains in IRR");
            assert.equal(apic[26], 1<<17, "only 0x51 is in service");
            cpu.write32(0xFEE00300, 0x40061);
            cpu.wm.exports.handle_irqs();
            assert.equal(cpu.instruction_pointer[0], high, "a higher priority class preempts");
            cpu.write32(0xFEE000B0, 0);
            cpu.flags[0] = 0x202;
            cpu.wm.exports.handle_irqs();
            assert.equal(apic[18], 1<<18, "EOI of 0x61 still leaves 0x52 blocked by 0x51");
            cpu.write32(0xFEE000B0, 0);
            cpu.wm.exports.handle_irqs();
            assert.equal(apic[18], 0, "0x52 is accepted after EOI of 0x51");
            assert.equal(apic[26], 1<<18);
            cpu.write32(0xFEE000B0, 0);
            assert.deepEqual(Array.from(apic.slice(16,32)), Array(16).fill(0));
            passed++;
            console.log("PASS APIC priority classes and EOI ordering");
            continue;
        }
        if(test === 2)
        {
            cpu.write32(0xFEC00000, 0x12);
            cpu.write32(0xFEC00010, 0x18051);
            cpu.io.register_write(0x2000, {}, () => cpu.device_lower_irq(1));
            cpu.device_raise_irq(1);
        }
        else
        {
            cpu.write32(0xFEE00080, test === 5 ? 0x41 : 0xFF);
            cpu.write32(0xFEE00300, test === 5 ? 0x4003D : 0x40051);
            if(test === 3)
            {
                cpu.write32(0xFEE00300, 0x40061);
                cpu.write32(0xFEE00080, 0);
            }
        }
        cpu.flags[0] = 0x202;
        let fault;
        emulator.cpu_exception_hook = n => {
            if(n === 13 || n === 14)
            {
                fault = {vector:n, eip:cpu.instruction_pointer[0]>>>0};
                emulator.stop();
                return true;
            }
            return false;
        };
        emulator.run();
        for(let i=0;i<100 && !fault && cpu.instruction_pointer[0] !== finished;i++) await pause(10);
        await emulator.stop();
        const label = `APIC MMIO case ${test}, ${interpreter ? "interpreter" : "JIT"}`;
        assert.equal(fault, undefined, label+": no CPU exception");
        assert.equal(cpu.instruction_pointer[0], finished, label+": program must finish");
        assert.equal(cpu.reg32[4], 0xF000, label+": stack preserved");
        assert.equal(cpu.read32s(0x9000), 1, label+": pending interrupt serviced exactly once");
        assert.equal(cpu.read32s(0x9010), 0x12345678, label+": function returned to its caller");
        assert.equal(cpu.read32s(0x9014), +(test === 3), label+": high-priority handler returned");
        if(test === 5) assert.equal(cpu.read32s(0x9018), 0, label+": pending IPI was delivered before the next instruction");
        if(test === 6) assert.equal(cpu.read32s(0x9018), 0x61626364, label+": protected MMIO must not corrupt the following call target");
        assert.ok(cpu.read32s(0x9004) >= entry && cpu.read32s(0x9004) < 0x1000 + code.length, label+": saved EIP belongs to interrupted code");
        const apic = new Uint32Array(cpu.wasm_memory.buffer, cpu.get_apic_addr(), 46);
        assert.deepEqual(Array.from(apic.slice(16,32)), Array(16).fill(0), label+": IRR/ISR drained");
        passed++;
        console.log("PASS "+label);
    }
    finally {await emulator.destroy();}
}
console.log(`${passed} APIC MMIO tests passed`);
