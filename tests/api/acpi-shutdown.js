#!/usr/bin/env node
import assert from "node:assert/strict";

const release = +process.env.TEST_RELEASE_BUILD;
const { V86 } = await import(release ? "../../build/libv86.mjs" : "../../src/main.js");
const emulator = new V86({
    wasm_path: new URL(release ? "../../build/v86.wasm" : "../../build/v86-debug.wasm", import.meta.url).pathname,
    memory_size: 8 << 20,
    acpi: true,
    autostart: false,
    disable_speaker: true,
    log_level: 0,
});
await new Promise(resolve => emulator.add_listener("emulator-ready", resolve));
try
{
    const core = emulator.v86;
    const pending = [];
    core.yield = (delay, tick) => pending.push({ delay, tick });
    core.run();
    const cpu = core.cpu;
    assert.ok(cpu.devices.acpi);
    cpu.io.port_write16(0xB004, 0x0001);
    assert.equal(core.stopping, false, "enabling SCI does not power off");
    cpu.io.port_write16(0xB004, 0x2401);
    assert.equal(core.stopping, false, "a different sleep type does not power off");
    cpu.io.port_write16(0xB004, 0x2001);
    assert.equal(core.stopping, true, "SeaBIOS S5 requests shutdown");
    core.yield_callback(pending.at(-1).tick);
    assert.equal(emulator.is_running(), false, "the public emulator receives the shutdown event");
    assert.equal(cpu.devices.acpi.status, 0x2001);
    console.log("PASS ACPI S5 shutdown (" + (release ? "release" : "debug") + ")");
}
finally
{
    emulator.v86.running = emulator.v86.stopping = false;
    await emulator.destroy();
}
